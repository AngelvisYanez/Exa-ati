import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantAccess } from '@/services/sri-api/assistant-access';
import { compararMeses, getAssistantHome, hoyEcuador, mejoresClientes, rangosComparacion } from '@/services/sri-api/assistant-insights';
import { illustrateResult } from '@/services/sri-api/assistant-results';

const state = vi.hoisted(() => ({ run: undefined as undefined | ((sql: string, params: unknown[]) => Promise<unknown[]>), fail: '' }));
vi.mock('@/services/sri-api/db', () => {
  const queryAll = async (sql: string, params: unknown[] = []) => {
    if (state.fail && sql.includes(state.fail)) throw new Error('fallo simulado');
    return state.run!(sql, params);
  };
  return { db: { queryAll, queryOne: async (sql: string, params: unknown[] = []) => (await queryAll(sql, params))[0] ?? null } };
});
vi.mock('@/services/sri-api/catalogo-productos', () => ({ catalogoDisponible: async () => true }));

const RUC = '1790000000001';
const hoy = '2026-12-27';
const request = new Request('http://localhost/api/chat/resumen', { headers: { 'x-selected-ruc': RUC } });
const access = (...modules: string[]): AssistantAccess => ({ userId: 'u', email: 'a@example.test', tenantId: 't1', company: 'Prueba', modules: new Set(modules), sessionVersion: 'v1' });
const issuer = { id: 'e1', ruc: RUC };
let pg: PGlite;

/** Ejecuta el SQL real en Postgres embebido, sin tocar ninguna base configurada. */
beforeAll(async () => {
  pg = new PGlite();
  state.run = async (sql, params) => (await pg.query(sql, params)).rows;
  await pg.exec(`
    CREATE TABLE emisores (id text, tenant_id text, ruc text, activo boolean, ambiente varchar(2), certificado_valido_hasta timestamp, created_at timestamp default now());
    CREATE TABLE comprobantes (tenant_id text, emisor_ruc varchar(20), receptor_identificacion varchar(20), tipo varchar(5), estado varchar(50), ambiente varchar(2), fecha_emision date, importe_total numeric(10,2), receptor_razon_social varchar(500));
    CREATE TABLE cuentas_por_cobrar (tenant_id text, estado varchar(20), saldo_pendiente numeric(14,2), fecha_vencimiento date);
    CREATE TABLE cuentas_por_pagar (LIKE cuentas_por_cobrar);
    CREATE TABLE obligaciones_externas (tenant_id text, estado varchar(20), fecha_vencimiento date);
    CREATE TABLE productos (tenant_id text, activo boolean, tipo varchar(10), stock numeric(10,2), stock_minimo numeric(10,2));
    INSERT INTO emisores VALUES ('e1','t1','${RUC}',true,'2','2027-01-10 12:00');
    INSERT INTO comprobantes VALUES
      ('t1','${RUC}','c','01','AUTORIZADO','2','2026-12-27',100), ('t1','${RUC}','c','01','AUTORIZADO',NULL,'2026-12-05',50),
      ('t1','${RUC}','c','04','AUTORIZADO','2','2026-12-06',30),
      ('t1','${RUC}','c','01','RECHAZADO','2','2026-12-20',900), ('t1','${RUC}','c','01','AUTORIZADO','1','2026-12-20',900),
      ('t2','${RUC}','c','01','AUTORIZADO','2','2026-12-20',900),
      ('t1','proveedor','${RUC}','01','AUTORIZADO','2','2026-12-10',40),
      ('t1','${RUC}','c','01','AUTORIZADO','2','2026-11-10',60), ('t1','${RUC}','c','01','AUTORIZADO','2','2026-11-29',500);
    INSERT INTO cuentas_por_cobrar VALUES ('t1','PENDIENTE',80,'2026-12-26'), ('t1','PENDIENTE',20,'2026-12-27'), ('t1','PAGADO',0,'2026-01-01'), ('t2','PENDIENTE',999,'2026-01-01');
    INSERT INTO cuentas_por_pagar VALUES ('t1','PARCIAL',10,'2027-01-03'), ('t1','PENDIENTE',15,'2027-01-04'), ('t1','PENDIENTE',5,NULL);
    INSERT INTO obligaciones_externas VALUES ('t1','PENDIENTE','2026-12-30'), ('t1','CUMPLIDO','2026-12-01');
    INSERT INTO productos VALUES ('t1',true,'producto',2,5), ('t1',true,'servicio',0,0), ('t1',true,'producto',9,5);
  `);
}, 60_000);
afterAll(() => pg.close());
beforeEach(() => { state.fail = ''; vi.spyOn(console, 'error').mockImplementation(() => undefined); });

describe('períodos en hora de Ecuador', () => {
  it('conserva el día local cuando en UTC ya es el siguiente', () => {
    expect(hoyEcuador(new Date('2026-12-28T04:30:00Z'))).toBe('2026-12-27');
  });
  it('corta ambos meses en el mismo día y respeta el último día del mes', () => {
    expect(rangosComparacion(undefined, undefined, '2026-03-31')).toEqual({ actual: { desde: '2026-03-01', hasta: '2026-03-31' }, base: { desde: '2026-02-01', hasta: '2026-02-28' }, parcial: true });
    expect(rangosComparacion('2026-01', undefined, hoy)).toMatchObject({ base: { desde: '2025-12-01', hasta: '2025-12-31' }, parcial: false });
  });
  it('rechaza meses futuros o repetidos', () => {
    expect(() => rangosComparacion('2027-01', undefined, hoy)).toThrow('ya hayan empezado');
    expect(() => rangosComparacion('2026-11', '2026-11', hoy)).toThrow('distintos');
  });
});

describe('comparación entre meses', () => {
  it('resta notas de crédito y excluye rechazados, pruebas, otra empresa y días fuera del corte', async () => {
    const { data, text } = await compararMeses('t1', issuer, {}, hoy);
    expect(data.grafico.map(({ value }) => value)).toEqual([120, 60]);
    expect(data.data[0].variacion).toBe('+100 %');
    expect(data.data[1]).toMatchObject({ actual: '2', anterior: '1' });
    expect(text).toContain('hasta el mismo día');
    const card = illustrateResult({ title: 'Comparar', name: 'comparar_meses', kind: 'read', data });
    expect(card.chart).toHaveLength(2);
    expect(card.table?.headers).toEqual(['Indicador', 'Actual', 'Anterior', 'Variación']);
    expect(card.notes?.[0].items[1]).toContain('no equivale a la ganancia');
  });
  it('no inventa un porcentaje cuando el mes base está en cero', async () => {
    const { data } = await compararMeses('t1', issuer, { periodo: '2026-11', comparadoCon: '2026-10' }, hoy);
    expect(data.data[0].variacion).toBe('Sin base para comparar');
  });
});

describe('mejores clientes', () => {
  const venta = (tenant: string, emisor: string, cliente: string, nombre: string, tipo: string, estado: string, ambiente: string, importe: number) =>
    `('${tenant}','${emisor}','${cliente}','${tipo}','${estado}','${ambiente}','2025-05-10',${importe},'${nombre}')`;
  beforeAll(() => pg.exec(`INSERT INTO comprobantes VALUES ${[
    venta('t1', RUC, 'ana', 'Ana', '01', 'AUTORIZADO', '2', 100), venta('t1', RUC, 'ana', 'Ana', '04', 'AUTORIZADO', '2', 70),
    venta('t1', RUC, 'luis', 'Luis', '01', 'AUTORIZADO', '2', 40), venta('t1', RUC, 'luis', 'Luis', '01', 'AUTORIZADO', '2', 20),
    venta('t1', RUC, '9999999999999', 'CONSUMIDOR FINAL', '01', 'AUTORIZADO', '2', 60),
    venta('t1', RUC, 'ana', 'Ana', '01', 'RECHAZADO', '2', 900), venta('t1', RUC, 'ana', 'Ana', '01', 'AUTORIZADO', '1', 900),
    venta('t1', 'proveedor', RUC, 'Mi Empresa', '01', 'AUTORIZADO', '2', 5000), venta('t2', RUC, 'otro', 'Otro', '01', 'AUTORIZADO', '2', 900),
  ].join(',')}`));
  afterAll(() => pg.exec("DELETE FROM comprobantes WHERE fecha_emision = '2025-05-10'"));
  const mayo = { desde: '2025-05-01', hasta: '2025-05-31' };

  it('ordena por ventas netas y nunca cuenta las compras de la propia empresa', async () => {
    const { data, text } = await mejoresClientes('t1', issuer, mayo, hoy);
    expect(data.data).toEqual([
      { cliente: 'Luis', identificacion: 'luis', facturas: 2, ventas: 60, participacion: '40 %' },
      { cliente: 'Ana', identificacion: 'ana', facturas: 1, ventas: 30, participacion: '20 %' },
    ]);
    expect(text).toContain('Luis');
    expect(data.advertencias[1]).toMatch(/60.*consumidor final/);
    const card = illustrateResult({ title: 'Clientes', name: 'mejores_clientes', kind: 'read', data });
    expect(card.table?.headers).toEqual(['Cliente', 'Identificación', 'Facturas', 'Ventas', '% de tus ventas']);
    expect(card.table?.rows[0][3]).toMatch(/60[.,]00/);
  });
  it('sin fechas toma todo lo registrado y explica cuando no hay ventas', async () => {
    expect((await mejoresClientes('t1', issuer, {}, hoy)).data.data.map(({ identificacion }) => identificacion)).toEqual(['c', 'luis', 'ana']);
    const vacio = await mejoresClientes('t1', issuer, { desde: '2024-01-01', hasta: '2024-01-31' }, hoy);
    expect(vacio.data.data).toEqual([]);
    expect(vacio.text).toMatch(/^No hay ventas/);
    await expect(mejoresClientes('t1', issuer, { desde: '2027-01-01' }, hoy)).rejects.toThrow('ya haya empezado');
  });
});

describe('inicio del asistente', () => {
  it('muestra cifras y avisos de la empresa activa', async () => {
    const home = await getAssistantHome(request, access('documentos', 'emitir', 'configuracion', 'cuentas-por-cobrar', 'cuentas-por-pagar', 'control-tributario'), hoy);
    expect(home.incomplete).toBe(false);
    expect(home.figures.map(({ label, value }) => [label, Number(value.replace(/[^\d,]/g, '').replace(',', '.'))])).toEqual([
      ['Ventas de hoy', 100], ['Ventas del mes', 120], ['Por cobrar', 100], ['Por pagar', 30],
    ]);
    expect(home.notices.map(({ id }) => id)).toEqual(['firma', 'rechazados', 'obligaciones', 'cobros', 'pagos']);
    expect(home.notices.find(({ id }) => id === 'cobros')?.text).toMatch(/^1 cuenta por cobrar vencida/);
    expect(home.notices.find(({ id }) => id === 'pagos')?.text).toMatch(/^1 cuenta por pagar/);
  });
  it('consulta solo los módulos permitidos', async () => {
    const home = await getAssistantHome(request, access('chat', 'inventario'), hoy);
    expect(home.figures).toEqual([]);
    expect(home.notices.map(({ id, text }) => [id, text])).toEqual([['inventario', '1 producto agotado o bajo su mínimo.']]);
  });
  it('omite la sección que falla en lugar de mostrar cero', async () => {
    state.fail = 'FROM cuentas_por_cobrar';
    const home = await getAssistantHome(request, access('cuentas-por-cobrar', 'cuentas-por-pagar'), hoy);
    expect(home.incomplete).toBe(true);
    expect(home.figures.map(({ label }) => label)).toEqual(['Por pagar']);
  });
  it('invita a vincular el RUC cuando la empresa no tiene uno', async () => {
    const home = await getAssistantHome(new Request('http://localhost'), { ...access('documentos', 'configuracion'), tenantId: 't9' }, hoy);
    expect(home).toMatchObject({ incomplete: false, figures: [], notices: [{ id: 'ruc' }] });
  });
});

describe('continuación desde los resultados', () => {
  const cuentas = { title: 'Cuentas', name: 'consultar_cuentas', kind: 'read', data: { data: [{ id: 'c1', saldo_pendiente: '12.50', estado: 'PENDIENTE' }, { id: 'c2', saldo_pendiente: '0', estado: 'PAGADO' }] }, args: { tipoCuenta: 'COBRAR' } } as const;
  it('prepara el cobro solo en cuentas abiertas y con permiso', () => {
    expect(illustrateResult({ ...cuentas, allowedActions: ['registrar_pago'] }).table?.rowActions).toEqual([
      { name: 'registrar_pago', label: 'Registrar cobro total', args: { tipoCuenta: 'COBRAR', cuentaId: 'c1', monto: 12.5 } }, null,
    ]);
    expect(illustrateResult(cuentas).table?.rowActions).toBeUndefined();
  });
});
