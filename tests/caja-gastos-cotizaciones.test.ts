import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  return { pg: undefined as unknown as { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> }, xml: '' };
});
vi.mock('@/services/sri-api/db', () => {
  const queryAll = async (sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows;
  return { db: { queryAll, query: async (sql: string, params: unknown[] = []) => state.pg.query(sql, params),
    queryOne: async (sql: string, params: unknown[] = []) => (await queryAll(sql, params))[0] ?? null,
    transaction: (cb: (tx: unknown) => Promise<unknown>) => state.pg.transaction(cb) } };
});
vi.mock('@/services/sri-api/comprobante-xml-resolver', () => ({ resolveComprobanteXml: async () => state.xml }));

import { buildFacturaDatos } from '@/components/emitir/factura-calculos';
import { downloadLink } from '@/lib/assistant-results';
import { availableAssistantActions } from '@/services/sri-api/assistant-catalog';
import type { AssistantAccess } from '@/services/sri-api/assistant-access';
import { abrirCaja, anotarVenta, cerrarCaja, consultarCaja, registrarMovimiento, turnoAbierto, turnosCerrados } from '@/services/sri-api/caja';
import { listarCompras, registrarCompra, registrarCosto } from '@/services/sri-api/compras';
import { cambiarEstado, crearCotizacion, editarCotizacion, enlazarFactura, exigirFacturable, listarCotizaciones, obtenerCotizacion, pdfCotizacion } from '@/services/sri-api/cotizaciones';
import { consultarGanancia } from '@/services/sri-api/ganancia';
import { anularGasto, consultarGastos, facturasParaGasto, listarGastos, registrarGasto } from '@/services/sri-api/gastos';
import { hoyEcuador } from '@/services/sri-api/assistant-insights';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, EMISOR, COLA, AJENO] = [1, 2, 3, 4, 5].map(uid);
const RUC = '1790000000001', PROVEEDOR = '0990000000001';
const hoy = hoyEcuador();
const ana = { id: 'ana', nombre: 'ana@x.ec' };
const ruc = async () => RUC;
let serie = 0;

async function comprobante({ tenant = T1, de = RUC, para = 'cliente', estado = 'AUTORIZADO', total = 11.5, base = 10 as number | null } = {}) {
  const clave = (hoy.split('-').reverse().join('') + '01' + de + '2').padEnd(40, '0') + String(++serie).padStart(9, '0');
  const { rows } = await state.pg.query(`INSERT INTO comprobantes (id, tenant_id, clave_acceso, tipo, estado, ambiente, fecha_emision, importe_total, total_sin_impuesto, emisor_ruc, emisor_razon_social, receptor_identificacion, serie, secuencial, updated_at)
    VALUES (gen_random_uuid(),$1,$2,'01',$3,'2',$4,$5,$6,$7,'Proveedor',$8,'001-001',$9,NOW()) RETURNING id`, [tenant, clave, estado, hoy, total, base, de, para, String(serie)]);
  return { id: (rows[0] as { id: string }).id, clave };
}
const recibida = (extra = {}) => comprobante({ de: PROVEEDOR, para: RUC, ...extra });
const gasto = (body: Record<string, unknown>, tenant = T1) => registrarGasto(tenant, ana.id, { descripcion: 'Luz', categoria: 'SERVICIOS_BASICOS', total: 11.5, iva: 1.5, pagadoCon: 'TRANSFERENCIA', ...body }, ruc);
const vender = async (monto: number, formaPago = '01', estado = 'AUTORIZADO') => {
  const { id } = await comprobante({ estado, total: monto });
  return { id, ok: await anotarVenta({ tenantId: T1, usuarioId: ana.id, comprobanteId: id, formaPago, monto }) };
};
const linea = (extra = {}) => ({ codigoPrincipal: 'COLA', descripcion: 'Cola fría', cantidad: 3, precioUnitario: 1.333333, descuento: 0.1, iva: '4', ...extra });
const cotizar = (body: Record<string, unknown> = {}, tenant = T1) => crearCotizacion(tenant, ana.id, { cliente: 'Juan', lineas: [linea()], ...body });
const correr = async (archivos: string[]) => { for (const f of archivos) await (state.pg as unknown as PGlite).exec(readFileSync(`prisma/migrations/${f}.sql`, 'utf8').replace(/^\uFEFF/, '')); };

beforeAll(async () => {
  state.pg = new PGlite() as unknown as typeof state.pg;
  await correr(['001_init_postgres', '003_asientos_inventario', '017_catalogo_productos', '026_compras_costos']);
}, 60_000);
afterAll(() => (state.pg as unknown as PGlite).close());

it('sin la migración, vender sigue funcionando y las demás funciones avisan', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  expect(await anotarVenta({ tenantId: T1, usuarioId: ana.id, comprobanteId: uid(9), formaPago: '01', monto: 5 })).toBe(false);
  await expect(turnoAbierto(T1, ana.id)).rejects.toThrow('027_caja_gastos_cotizaciones');
  await correr(['027_caja_gastos_cotizaciones', '027_caja_gastos_cotizaciones_down', '027_caja_gastos_cotizaciones', '027_caja_gastos_cotizaciones']);
  vi.setSystemTime(Date.now() + 61_000);
  expect(await turnoAbierto(T1, ana.id)).toBeNull();
  vi.useRealTimers();
});

describe('operación diaria', () => {
  beforeEach(async () => {
    await (state.pg as unknown as PGlite).exec(`
      TRUNCATE tenants CASCADE;
      INSERT INTO tenants (id, nombre, updated_at) VALUES ('${T1}','Uno',NOW()), ('${T2}','Dos',NOW());
      INSERT INTO emisores (id, tenant_id, ruc, razon_social, ambiente, updated_at) VALUES ('${EMISOR}','${T1}','${RUC}','Uno','2',NOW());
      INSERT INTO productos (id, tenant_id, codigo, nombre, precio_unitario, iva_porcentaje, stock, tipo, updated_at) VALUES
        ('${COLA}','${T1}','COLA','Cola',2,15,5,'producto',NOW()), ('${AJENO}','${T2}','AJENO','Ajena',1,15,0,'producto',NOW());`);
  });

  describe('caja', () => {
    it('cuadra el efectivo y excluye tarjeta y ventas que el SRI rechazó', async () => {
      await abrirCaja(T1, ana, { montoInicial: 20 });
      await vender(10.1); await vender(5.2); await vender(40, '19');
      const { id } = await vender(7);
      await registrarMovimiento(T1, ana.id, { tipo: 'INGRESO', monto: 3, motivo: 'Cambio' });
      await registrarMovimiento(T1, ana.id, { tipo: 'RETIRO', monto: 1.5, motivo: 'Banco' });
      expect((await turnoAbierto(T1, ana.id))?.esperado).toBe(43.8);
      await state.pg.query("UPDATE comprobantes SET estado = 'DEVUELTA' WHERE id = $1", [id]);
      expect(await turnoAbierto(T1, ana.id)).toMatchObject({ esperado: 36.8, otrosCobros: 40, rechazadas: 7 });
      expect((await consultarCaja(T1, ana.id)).text).toContain('36,80');
      expect(await cerrarCaja(T1, ana.id, { contado: 36, nota: 'Faltó' })).toEqual({ esperado: 36.8, contado: 36, diferencia: -0.8 });
      expect(await turnosCerrados(T1)).toEqual([expect.objectContaining({ usuario: 'ana@x.ec', diferencia: -0.8, nota: 'Faltó' })]);
      expect(await turnosCerrados(T1, 'otro')).toEqual([]);
      expect(await turnosCerrados(T2)).toEqual([]);
    });
    it('permite un turno por usuario y empresa, y volver a abrir después de cerrar', async () => {
      const intentos = await Promise.allSettled([abrirCaja(T1, ana, { montoInicial: 0 }), abrirCaja(T1, ana, { montoInicial: 0 })]);
      expect(intentos.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      await expect(abrirCaja(T1, ana, { montoInicial: 0 })).rejects.toMatchObject({ status: 409 });
      await abrirCaja(T1, { id: 'luis', nombre: 'luis' }, { montoInicial: 0 });
      await abrirCaja(T2, ana, { montoInicial: 0 });
      for (let i = 0; i < 2; i++) { await cerrarCaja(T1, ana.id, { contado: 0 }); await abrirCaja(T1, ana, { montoInicial: 0 }); }
    });
    it('sin turno la venta no se anota, y con el turno cerrado no entra nada', async () => {
      expect((await vender(5)).ok).toBe(false);
      await abrirCaja(T1, ana, { montoInicial: 0 });
      const { id, ok } = await vender(5);
      expect(ok).toBe(true);
      vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
      expect(await anotarVenta({ tenantId: T1, usuarioId: ana.id, comprobanteId: id, formaPago: '01', monto: 5 })).toBe(false);
      expect((await turnoAbierto(T1, ana.id))?.esperado).toBe(5);
      await cerrarCaja(T1, ana.id, { contado: 5 });
      expect((await vender(5)).ok).toBe(false);
      await expect(registrarMovimiento(T1, ana.id, { tipo: 'INGRESO', monto: 1, motivo: 'x' })).rejects.toMatchObject({ status: 409 });
      await expect(cerrarCaja(T1, ana.id, { contado: 0 })).rejects.toMatchObject({ status: 409 });
    });
    it('rechaza montos y motivos inválidos', async () => {
      await expect(abrirCaja(T1, ana, { montoInicial: -1 })).rejects.toThrow('efectivo inicial');
      await expect(abrirCaja(T1, ana, {})).rejects.toThrow('efectivo inicial');
      await abrirCaja(T1, ana, { montoInicial: 0 });
      await expect(registrarMovimiento(T1, ana.id, { tipo: 'VENTA', monto: 1, motivo: 'x' })).rejects.toThrow('ingreso o un retiro');
      await expect(registrarMovimiento(T1, ana.id, { tipo: 'INGRESO', monto: 1.005, motivo: 'x' })).rejects.toThrow('2 decimales');
      await expect(registrarMovimiento(T1, ana.id, { tipo: 'INGRESO', monto: 1, motivo: ' ' })).rejects.toThrow('motivo');
    });
  });

  describe('gastos', () => {
    it('guarda base e IVA, suma por mes y deja de sumar al anular', async () => {
      const { id } = await gasto({});
      await gasto({ categoria: 'ARRIENDO', total: 100, iva: undefined });
      const { gastos, resumen } = await listarGastos(T1, hoy.slice(0, 7));
      expect(gastos).toHaveLength(2);
      expect(resumen).toMatchObject({ base: 110, iva: 1.5, total: 111.5, cantidad: 2, categorias: [{ categoria: 'ARRIENDO', base: 100 }, { categoria: 'SERVICIOS_BASICOS', base: 10 }] });
      expect((await consultarGastos(T1, {})).text).toContain('111,50');
      await expect(anularGasto(T2, id)).rejects.toMatchObject({ status: 404 });
      await anularGasto(T1, id);
      await expect(anularGasto(T1, id)).rejects.toMatchObject({ status: 404 });
      expect((await listarGastos(T1, hoy.slice(0, 7))).resumen.total).toBe(100);
    });
    it('pagado con la caja sale del turno, y anular lo devuelve solo si sigue abierto', async () => {
      await expect(gasto({ pagadoCon: 'CAJA' })).rejects.toMatchObject({ status: 409 });
      expect((await listarGastos(T1, hoy.slice(0, 7))).gastos).toHaveLength(0);
      await abrirCaja(T1, ana, { montoInicial: 50 });
      const primero = await gasto({ pagadoCon: 'CAJA' });
      expect((await turnoAbierto(T1, ana.id))?.esperado).toBe(38.5);
      await anularGasto(T1, primero.id);
      expect((await turnoAbierto(T1, ana.id))?.esperado).toBe(50);
      const segundo = await gasto({ pagadoCon: 'CAJA' });
      await cerrarCaja(T1, ana.id, { contado: 38.5 });
      await expect(anularGasto(T1, segundo.id)).rejects.toThrow('ya se cerró');
      expect((await listarGastos(T1, hoy.slice(0, 7))).gastos).toHaveLength(1);
    });
    it('una factura es gasto o inventario, nunca ambos, en cualquier orden', async () => {
      state.xml = '<factura><infoTributaria/><infoFactura><totalSinImpuestos>10</totalSinImpuestos></infoFactura><detalles><detalle><codigoPrincipal>X</codigoPrincipal><descripcion>X</descripcion><cantidad>1</cantidad><precioTotalSinImpuesto>10</precioTotalSinImpuesto></detalle></detalles></factura>';
      const comprar = (claveAcceso: string, productoId: string | null) => registrarCompra(T1, RUC, 'u', { claveAcceso, sumarStock: false, lineas: [{ linea: 1, productoId, unidades: 1 }] });
      const [a, b, c] = [await recibida(), await recibida(), await recibida()];
      expect(await facturasParaGasto(T1, RUC)).toHaveLength(3);
      const { id } = await gasto({ claveAcceso: a.clave, total: 9999, fecha: '2000-01-01' });
      expect((await listarGastos(T1, hoy.slice(0, 7))).gastos[0]).toMatchObject({ total: 11.5, base: 10, fecha: hoy, proveedor: 'Proveedor', conFactura: true });
      await expect(comprar(a.clave, COLA)).rejects.toMatchObject({ status: 409 });
      await expect(gasto({ claveAcceso: a.clave })).rejects.toMatchObject({ status: 409 });
      expect((await listarCompras(T1, RUC)).map(({ claveAcceso }) => claveAcceso)).not.toContain(a.clave);
      await comprar(b.clave, COLA);
      await expect(gasto({ claveAcceso: b.clave })).rejects.toMatchObject({ status: 409 });
      await comprar(c.clave, null);
      await gasto({ claveAcceso: c.clave });
      await anularGasto(T1, id);
      await comprar(a.clave, COLA);
      await expect(gasto({ claveAcceso: (await recibida({ tenant: T2 })).clave })).rejects.toMatchObject({ status: 409 });
    });
    it('sin desglose en la factura no supone el IVA', async () => {
      await recibida({ base: null });
      expect((await facturasParaGasto(T1, RUC))[0].iva).toBeNull();
    });
    it('rechaza datos inválidos', async () => {
      for (const [body, mensaje] of [[{ categoria: 'X' }, 'categoría'], [{ pagadoCon: 'X' }, 'cómo se pagó'], [{ descripcion: '' }, 'en qué'], [{ total: 0 }, 'total'], [{ iva: 11.5 }, 'IVA'], [{ fecha: '2999-01-01' }, 'futura'], [{ fecha: '2026-02-30' }, 'no es válida']] as const) {
        await expect(gasto(body)).rejects.toThrow(mensaje);
      }
    });
    it('la ganancia neta resta la base de los gastos, solo con permiso y gastos', async () => {
      state.xml = '<factura><infoTributaria/><infoFactura><totalSinImpuestos>10</totalSinImpuestos></infoFactura><detalles><detalle><codigoPrincipal>COLA</codigoPrincipal><descripcion>Cola</descripcion><cantidad>5</cantidad><precioTotalSinImpuesto>10</precioTotalSinImpuesto></detalle></detalles></factura>';
      await comprobante();
      await registrarCosto(T1, { productoId: COLA, costoUnitario: 1 }, hoy);
      const consultar = (conGastos: boolean) => consultarGanancia(T1, { id: EMISOR, ruc: RUC }, {}, hoy, { conGastos });
      expect((await consultar(true)).data).not.toHaveProperty('gananciaNeta');
      await gasto({ total: 2.3, iva: 0.3 });
      expect((await consultar(false)).data).not.toHaveProperty('gananciaNeta');
      expect((await consultar(true)).text).toMatch(/2,00 en gastos registrados quedan \$\s?3,00/);
    });
  });

  describe('cotizaciones', () => {
    it('numera por empresa sin repetir y calcula lo mismo que la factura', async () => {
      const creadas = await Promise.all([cotizar(), cotizar(), cotizar({ lineas: [linea(), linea({ cantidad: 7, precioUnitario: 0.99, iva: '7' })] })]);
      expect(creadas.map(({ numero }) => numero).sort()).toEqual(['000001', '000002', '000003']);
      expect((await cotizar({ lineas: [{ productoId: AJENO, cantidad: 1 }] }, T2)).numero).toBe('000001');
      const c = await obtenerCotizacion(T1, creadas[2].id);
      const datos = buildFacturaDatos({ fechaEmision: hoy, secuencial: '', tipoId: '05', identificacion: '1', razonSocial: 'J', direccion: '', email: '', detalles: c.lineas, propina: 0, formaPago: '01', plazo: 0 });
      expect([c.total, c.subtotal]).toEqual([datos.importeTotal, datos.totalSinImpuestos]);
      expect(c.lineas[1].iva).toBe('7');
    });
    it('toma precio e IVA del catálogo cuando no se indican', async () => {
      const { id } = await cotizar({ lineas: [{ productoId: COLA, cantidad: 2 }] });
      expect(await obtenerCotizacion(T1, id)).toMatchObject({ subtotal: 4, iva: 0.6, total: 4.6, identificacion: null });
    });
    it('las cotizaciones guardadas con los códigos antiguos de IVA conservan su tarifa', async () => {
      const { id } = await cotizar({ lineas: [linea(), linea({ iva: '5' })] });
      const antes = await obtenerCotizacion(T1, id);
      await state.pg.query("UPDATE cotizacion_lineas SET iva = CASE iva WHEN '4' THEN '2' ELSE '3' END WHERE cotizacion_id = $1", [id]);
      const despues = await obtenerCotizacion(T1, id);
      expect(despues.lineas.map((l) => l.iva)).toEqual(['4', '5']);
      expect(despues).toEqual(antes);
    });
    it('no se factura dos veces, salvo que el SRI rechace la factura', async () => {
      const { id } = await cotizar();
      expect(await exigirFacturable(T1, id)).toBe(id);
      const factura = await comprobante({ estado: 'FIRMADO' });
      await enlazarFactura(T1, id, factura.id);
      await expect(exigirFacturable(T1, id)).rejects.toMatchObject({ status: 409 });
      await expect(editarCotizacion(T1, id, { cliente: 'x', lineas: [linea()] })).rejects.toMatchObject({ status: 409 });
      await expect(cambiarEstado(T1, id, 'RECHAZADA')).rejects.toMatchObject({ status: 409 });
      expect((await listarCotizaciones(T1))[0].estado).toBe('FACTURADA');
      await state.pg.query("UPDATE comprobantes SET estado = 'DEVUELTA' WHERE id = $1", [factura.id]);
      expect(await exigirFacturable(T1, id)).toBe(id);
      expect((await listarCotizaciones(T1))[0]).toMatchObject({ estado: 'ACEPTADA', factura: null });
    });
    it.each([
      ['FIRMADO', false], ['PENDIENTE', false], ['EN PROCESO', false], ['EN_PROCESO', false], ['AUTORIZADO', false], ['ERROR', false], ['DUPLICADO', false],
      ['DEVUELTA', true], ['NO AUTORIZADO', true], ['RECHAZADO', true], ['DOCUMENTO_INVALIDO', true], ['ANULADO', true],
    ])('con el estado %s, rechazada = %s en caja y en cotizaciones', async (estado, rechazada) => {
      await abrirCaja(T1, ana, { montoInicial: 0 });
      const venta = await vender(5, '01', estado);
      expect((await turnoAbierto(T1, ana.id))?.esperado).toBe(rechazada ? 0 : 5);
      const { id } = await cotizar();
      await enlazarFactura(T1, id, venta.id);
      if (rechazada) expect(await exigirFacturable(T1, id)).toBe(id);
      else await expect(exigirFacturable(T1, id)).rejects.toMatchObject({ status: 409 });
    });
    it('vence, se edita, cambia de estado y se busca', async () => {
      const { id } = await cotizar({ cliente: 'María Paz' });
      expect((await listarCotizaciones(T1, '', '2999-01-01'))[0].estado).toBe('VENCIDA');
      await cambiarEstado(T1, id, 'ACEPTADA');
      expect((await listarCotizaciones(T1, 'paz'))[0].estado).toBe('ACEPTADA');
      await editarCotizacion(T1, id, { cliente: 'María Paz', lineas: [linea({ cantidad: 1, descuento: 0, precioUnitario: 1 })] });
      expect(await obtenerCotizacion(T1, id)).toMatchObject({ estado: 'ABIERTA', total: 1.15, lineas: [expect.anything()] });
      expect(await listarCotizaciones(T1, '1')).toHaveLength(1);
      expect(await listarCotizaciones(T1, 'nadie')).toHaveLength(0);
    });
    it('aísla empresas y rechaza datos inválidos', async () => {
      const { id } = await cotizar();
      for (const accion of [obtenerCotizacion(T2, id), exigirFacturable(T2, id), cambiarEstado(T2, id, 'ACEPTADA'), editarCotizacion(T2, id, {}), exigirFacturable(T1, 'x'), pdfCotizacion(T2, id, RUC)]) await expect(accion).rejects.toMatchObject({ status: 404 });
      await enlazarFactura(T2, id, (await comprobante()).id);
      expect((await obtenerCotizacion(T1, id)).estado).toBe('ABIERTA');
      for (const [body, mensaje] of [[{ cliente: '' }, 'nombre'], [{ lineas: [] }, 'al menos un'], [{ lineas: [linea({ codigoPrincipal: 'AJENO' })] }, 'no está activo'], [{ lineas: [linea({ cantidad: 0 })] }, 'Revisa'], [{ lineas: [linea({ precioUnitario: null })] }, 'Revisa'], [{ lineas: [linea({ descuento: 99 })] }, 'Revisa'], [{ lineas: [linea({ iva: '9' })] }, 'Revisa'], [{ identificacion: '17' }, 'tipo de identificación'], [{ email: 'x' }, 'correo'], [{ validaHasta: '2000-01-01' }, 'vigencia']] as const) {
        await expect(cotizar(body)).rejects.toThrow(mensaje);
      }
    });
    it('genera un PDF con muchas líneas y notas', async () => {
      const { id } = await cotizar({ lineas: Array.from({ length: 60 }, () => linea()), notas: 'Entrega en 3 días — ñandú', email: 'a@b.ec' });
      const { pdf, numero } = await pdfCotizacion(T1, id, RUC);
      expect(numero).toBe('000001');
      expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
    });
  });
});

it('el asistente respeta los módulos y solo enlaza descargas conocidas', () => {
  const acciones = (...modules: string[]) => availableAssistantActions({ modules: new Set(modules) } as unknown as AssistantAccess).map(([name]) => name);
  expect(acciones('pos')).toContain('consultar_caja');
  expect(acciones('cuentas-por-pagar')).toEqual(expect.arrayContaining(['consultar_gastos', 'registrar_gasto']));
  expect(acciones('emitir')).not.toContain('crear_cotizacion');
  expect(acciones('emitir', 'inventario')).toContain('crear_cotizacion');
  expect(downloadLink(`/api/cotizaciones/${uid(1)}/pdf`)).toBe(true);
  expect(downloadLink('/api/cotizaciones/../x/pdf')).toBe(false);
});
