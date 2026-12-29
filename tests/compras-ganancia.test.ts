import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  return { pg: undefined as unknown as { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> }, xmls: new Map<string, string>(), fetch: [] as unknown[] };
});
vi.mock('@/services/sri-api/db', () => {
  const queryAll = async (sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows;
  return { db: { queryAll, query: async (sql: string, params: unknown[] = []) => state.pg.query(sql, params),
    queryOne: async (sql: string, params: unknown[] = []) => (await queryAll(sql, params))[0] ?? null,
    transaction: (cb: (tx: unknown) => Promise<unknown>) => state.pg.transaction(cb) } };
});
vi.mock('@/services/sri-api/comprobante-xml-resolver', () => ({ resolveComprobanteXml: async (clave: string, options: { fetchFromSri?: boolean }) => {
  state.fetch.push(options.fetchFromSri);
  return state.xmls.get(clave) ?? null;
} }));

import { availableAssistantActions } from '@/services/sri-api/assistant-catalog';
import type { AssistantAccess } from '@/services/sri-api/assistant-access';
import { contarComprasPendientes, detalleCompra, listarCompras, listarCostos, registrarCompra, registrarCosto } from '@/services/sri-api/compras';
import { parseXmlComprobante } from '@/services/sri-api/comprobante-importer';
import { leerLineasXml } from '@/services/sri-api/comprobante-lineas';
import { calcularGanancia, consultarGanancia } from '@/services/sri-api/ganancia';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, EMISOR, COLA, PAN, SERVICIO, AJENO] = [1, 2, 3, 4, 5, 6, 7].map(uid);
const RUC = '1790000000001', PROVEEDOR = '0990000000001';
const hoy = new Date().toISOString().slice(0, 10);
const issuer = { id: EMISOR, ruc: RUC };
const emisor = { ...issuer, ambiente: '2', certificado: null };
const ddmmaaaa = (iso: string) => iso.split('-').reverse().join('');
let serie = 0;

const detalle = (codigo: string, cantidad: number, neto: number, extra = '', tag = 'codigoPrincipal') =>
  `<detalle>${codigo ? `<${tag}>${codigo}</${tag}>` : ''}<descripcion>Item ${codigo}</descripcion><cantidad>${cantidad}</cantidad><precioUnitario>999</precioUnitario><descuento>1</descuento><precioTotalSinImpuesto>${neto}</precioTotalSinImpuesto><impuestos><impuesto><codigo>2</codigo><tarifa>15</tarifa><valor>9</valor></impuesto>${extra}</impuestos></detalle>`;
const factura = (detalles: string, total: number) => `<factura><infoTributaria/><infoFactura><totalSinImpuestos>${total}</totalSinImpuestos></infoFactura><detalles>${detalles}</detalles></factura>`;
const nota = (detalles: string, total: number) => `<notaCredito><infoTributaria/><infoNotaCredito><totalSinImpuestos>${total}</totalSinImpuestos></infoNotaCredito><detalles>${detalles}</detalles></notaCredito>`;

async function comprobante(fecha: string, xml: string | null, { tenant = T1, de = RUC, para = 'cliente', tipo = '01', estado = 'AUTORIZADO', ambiente = '2' } = {}) {
  const clave = (ddmmaaaa(fecha) + tipo + de + ambiente).padEnd(40, '0') + String(++serie).padStart(9, '0');
  await state.pg.query(`INSERT INTO comprobantes (id, tenant_id, clave_acceso, tipo, estado, ambiente, fecha_emision, importe_total, emisor_ruc, emisor_razon_social, receptor_identificacion, updated_at)
    VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6,10,$7,'Proveedor',$8,NOW())`, [tenant, clave, tipo, estado, ambiente, fecha, de, para]);
  if (xml) state.xmls.set(clave, xml);
  return clave;
}
const compra = (fecha: string, xml: string, extra = {}) => comprobante(fecha, xml, { de: PROVEEDOR, para: RUC, ...extra });
const stock = async (id: string) => Number(((await state.pg.query('SELECT stock FROM productos WHERE id = $1', [id])).rows[0] as { stock: string }).stock);
const registrar = (claveAcceso: string, lineas: unknown, sumarStock: unknown = true, tenant = T1) => registrarCompra(tenant, RUC, 'u1', { claveAcceso, lineas, sumarStock });

/** Esquema real: migraciones del repositorio en Postgres embebido, sin tocar ninguna base configurada. */
beforeAll(async () => {
  const pg = new PGlite();
  state.pg = pg as unknown as typeof state.pg;
  for (const file of ['001_init_postgres', '003_add_cuentas_por_cobrar_pagar', '003_asientos_inventario', '017_catalogo_productos', '026_compras_costos', '026_compras_costos_down', '026_compras_costos', '026_compras_costos']) {
    await pg.exec(readFileSync(`prisma/migrations/${file}.sql`, 'utf8').replace(/^\uFEFF/, ''));
  }
}, 60_000);
afterAll(() => (state.pg as unknown as PGlite).close());
beforeEach(async () => {
  state.xmls.clear();
  state.fetch.length = 0;
  await (state.pg as unknown as PGlite).exec(`
    TRUNCATE tenants CASCADE; TRUNCATE cuentas_por_pagar;
    INSERT INTO tenants (id, nombre, updated_at) VALUES ('${T1}','Uno',NOW()), ('${T2}','Dos',NOW());
    INSERT INTO emisores (id, tenant_id, ruc, razon_social, ambiente, updated_at) VALUES ('${EMISOR}','${T1}','${RUC}','Uno','2',NOW());
    INSERT INTO productos (id, tenant_id, codigo, nombre, precio_unitario, stock, tipo, codigo_barras, updated_at) VALUES
      ('${COLA}','${T1}','COLA','Cola',1,5,'producto','7861234567890',NOW()), ('${PAN}','${T1}','001','Pan',1,0,'producto',NULL,NOW()),
      ('${SERVICIO}','${T1}','SER','Servicio',1,0,'servicio',NULL,NOW()), ('${AJENO}','${T2}','COLA','Ajena',1,0,'producto',NULL,NOW());`);
});

describe('lectura de líneas', () => {
  it('lee una sola línea, el sobre de autorización y los impuestos que no son IVA', async () => {
    const xml = factura(detalle('A', 2, 10, '<impuesto><codigo>3</codigo><valor>1.5</valor></impuesto>'), 10);
    expect(await leerLineasXml(`<autorizacion><comprobante><![CDATA[${xml}]]></comprobante></autorizacion>`))
      .toEqual([expect.objectContaining({ linea: 1, codigo: 'A', cantidad: 2, neto: 10, otrosImpuestos: 1.5, ivaPorcentaje: 15 })]);
  });
  it('reparte el descuento global y admite notas de crédito y otros tipos', async () => {
    expect((await leerLineasXml(factura(detalle('A', 1, 60) + detalle('B', 1, 40), 90))).map(({ neto }) => neto)).toEqual([54, 36]);
    expect((await leerLineasXml(nota(detalle('A', 1, 5, '', 'codigoInterno'), 5)))[0].codigo).toBe('A');
    expect(await leerLineasXml('<guiaRemision><infoGuiaRemision/></guiaRemision>')).toEqual([]);
  });
  it('importa el valor de una nota de crédito', async () => {
    const xml = '<notaCredito><infoTributaria><ruc>1</ruc><razonSocial>Proveedor</razonSocial></infoTributaria><infoNotaCredito><totalSinImpuestos>10</totalSinImpuestos><valorModificacion>11.50</valorModificacion></infoNotaCredito></notaCredito>';
    expect(await parseXmlComprobante(xml)).toMatchObject({ tipo: '04', importeTotal: 11.5 });
  });
});

describe('registro de compras', () => {
  it('suma stock y kardex, y calcula el costo con descuento, unidades por caja y regalos', async () => {
    const clave = await compra(hoy, factura(detalle('CAJA', 2, 24) + detalle('CAJA-PROMO', 1, 0) + detalle('FLETE', 1, 3), 27));
    expect(await registrar(clave, [{ linea: 1, productoId: COLA, unidades: 48 }, { linea: 2, productoId: COLA, unidades: 12 }, { linea: 3, productoId: null }]))
      .toEqual({ productos: 1, omitidas: 1, sumaStock: true, cuentaPorPagar: null });
    expect(await stock(COLA)).toBe(65);
    expect(await listarCostos(T1, COLA)).toEqual([{ fecha: hoy, costoUnitario: 0.4, origen: 'COMPRA' }]);
    const { rows } = await state.pg.query('SELECT tipo, cantidad, stock_antes, stock_despues, referencia FROM inventario_movimientos');
    expect(rows).toEqual([{ tipo: 'ENTRADA', cantidad: '60.00', stock_antes: '5.00', stock_despues: '65.00', referencia: clave }]);
  });
  it('no registra dos veces, ni con envíos simultáneos', async () => {
    const clave = await compra(hoy, factura(detalle('X', 1, 2), 2));
    const lineas = [{ linea: 1, productoId: COLA, unidades: 1 }];
    const envios = await Promise.allSettled([registrar(clave, lineas), registrar(clave, lineas)]);
    expect(envios.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await expect(registrar(clave, lineas)).rejects.toMatchObject({ status: 409 });
    expect(await stock(COLA)).toBe(6);
  });
  it('a crédito crea la cuenta por pagar con los datos del XML, no con los enviados', async () => {
    const clave = await compra(hoy, factura(detalle('X', 1, 2), 2));
    const enviado = { claveAcceso: clave, sumarStock: false, lineas: [{ linea: 1, productoId: COLA, unidades: 1 }], pago: 'CREDITO', vence: hoy, total: 1, ruc: '123' };
    expect(await registrarCompra(T1, RUC, 'u1', enviado)).toMatchObject({ cuentaPorPagar: 'CREADA' });
    const { rows } = await state.pg.query(`SELECT c.clave_acceso AS clave, p.monto_original::float AS monto, p.proveedor_identificacion AS ruc, p.numero_documento AS numero FROM cuentas_por_pagar p JOIN comprobantes c ON c.id = p.comprobante_id`);
    expect(rows).toEqual([{ clave, monto: 10, ruc: PROVEEDOR, numero: `${clave.slice(24, 27)}-${clave.slice(27, 30)}-${clave.slice(30, 39)}` }]);
  });
  it('«solo costo» no toca stock ni kardex', async () => {
    await registrar(await compra(hoy, factura(detalle('X', 4, 2), 2)), [{ linea: 1, productoId: COLA, unidades: 4 }], false);
    expect(await stock(COLA)).toBe(5);
    expect((await state.pg.query('SELECT 1 FROM inventario_movimientos')).rows).toHaveLength(0);
    expect((await listarCostos(T1, COLA))[0].costoUnitario).toBe(0.5);
  });
  it('deshace todo si una línea falla', async () => {
    const clave = await compra(hoy, factura(detalle('X', 1, 2) + detalle('Y', 1, 2), 4));
    await expect(registrar(clave, [{ linea: 1, productoId: COLA, unidades: 1 }, { linea: 2, productoId: AJENO, unidades: 1 }])).rejects.toThrow('ya no está activo');
    await expect(registrar(clave, [{ linea: 1, productoId: COLA, unidades: 1 }, { linea: 2, productoId: SERVICIO, unidades: 1 }])).rejects.toThrow('servicio');
    expect(await stock(COLA)).toBe(5);
    expect(await listarCompras(T1, RUC)).toHaveLength(1);
  });
  it('rechaza datos incompletos, compras ajenas, de prueba, no autorizadas y ventas propias', async () => {
    const xml = factura(detalle('X', 1, 2), 2);
    const clave = await compra(hoy, xml);
    await expect(registrar(clave, [])).rejects.toThrow('cada línea');
    await expect(registrar(clave, [{ linea: 1, productoId: COLA, unidades: 1.005 }])).rejects.toThrow('2 decimales');
    await expect(registrar(clave, [{ linea: 1, productoId: null }], undefined)).resolves.toBeTruthy();
    await expect(registrarCompra(T1, RUC, 'u', { claveAcceso: clave, lineas: [] })).rejects.toThrow('Elige si');
    for (const otra of [await compra(hoy, xml, { tenant: T2 }), await compra(hoy, xml, { ambiente: '1' }), await compra(hoy, xml, { estado: 'RECHAZADO' }), await comprobante(hoy, xml)]) {
      await expect(registrar(otra, [{ linea: 1, productoId: COLA, unidades: 1 }])).rejects.toMatchObject({ status: 404 });
    }
    await expect(registrar(await comprobante(hoy, null, { de: PROVEEDOR, para: RUC }), [])).rejects.toMatchObject({ status: 409 });
  });
  it('sugiere por historial o código de barras, nunca por un código corto igual', async () => {
    const xml = factura(detalle('CAJA', 1, 12) + detalle('001', 1, 1) + detalle('7861234567890', 3, 3), 16);
    const primera = await compra(hoy, xml);
    expect((await detalleCompra(T1, RUC, primera)).lineas.map(({ sugerencia }) => sugerencia)).toEqual([null, null, { productoId: COLA, unidades: 3, origen: 'codigo_barras' }]);
    expect(await contarComprasPendientes(T1, RUC, hoy)).toBe(0);
    await registrar(primera, [{ linea: 1, productoId: COLA, unidades: 24 }, { linea: 2, productoId: null }, { linea: 3, productoId: COLA, unidades: 3 }]);
    const segunda = await compra(hoy, factura(detalle('CAJA', 2, 24) + detalle('001', 1, 1), 25));
    expect((await detalleCompra(T1, RUC, segunda)).lineas.map(({ sugerencia }) => sugerencia)).toEqual([
      { productoId: COLA, unidades: 48, origen: 'historial' }, { productoId: null, unidades: 1, origen: 'historial' }]);
    expect(await contarComprasPendientes(T1, RUC, hoy)).toBe(1);
    expect(await listarCompras(T1, RUC, { registradas: true })).toHaveLength(1);
    expect(await listarCompras(T1, RUC, { termino: 'PROVEE' })).toHaveLength(1);
    expect(await listarCompras(T1, RUC, { termino: 'otro' })).toHaveLength(0);
  });
  it('valida el costo manual', async () => {
    await expect(registrarCosto(T1, { productoId: COLA, costoUnitario: -1 }, hoy)).rejects.toThrow('mayor o igual');
    await expect(registrarCosto(T1, { productoId: COLA, costoUnitario: null }, hoy)).rejects.toThrow('mayor o igual');
    await expect(registrarCosto(T1, { productoId: COLA, costoUnitario: 1, desde: '2999-01-01' }, hoy)).rejects.toThrow('futura');
    await expect(registrarCosto(T1, { productoId: AJENO, costoUnitario: 1 }, hoy)).rejects.toMatchObject({ status: 404 });
  });
});

describe('ganancia bruta', () => {
  const rango = { desde: '2026-12-01', hasta: '2026-12-27' };
  it('usa el costo vigente en cada venta, resta notas de crédito y separa lo que no tiene costo', async () => {
    await registrarCosto(T1, { productoId: COLA, costoUnitario: 0.4, desde: '2026-12-05' }, '2026-12-27');
    await registrarCosto(T1, { productoId: COLA, costoUnitario: 0.6, desde: '2026-12-10' }, '2026-12-27');
    await comprobante('2026-12-04', factura(detalle('COLA', 10, 10), 10));
    await comprobante('2026-12-05', factura(detalle('COLA', 10, 10), 10));
    await comprobante('2026-12-10', factura(detalle('COLA', 10, 10) + detalle('OTRO', 1, 7), 17));
    await comprobante('2026-12-11', nota(detalle('COLA', 2, 2, '', 'codigoInterno'), 2), { tipo: '04' });
    await comprobante('2026-12-12', null);
    for (const extra of [{ estado: 'RECHAZADO' }, { ambiente: '1' }, { tenant: T2 }]) await comprobante('2026-12-12', factura(detalle('COLA', 100, 100), 100), extra);
    await comprobante('2026-11-30', factura(detalle('COLA', 100, 100), 100));

    const r = await calcularGanancia(T1, emisor, rango);
    expect(r).toMatchObject({ documentos: 5, sinDetalle: 1 });
    expect(r.ventas).toBeCloseTo(35);
    expect(r.ventasConCosto).toBeCloseTo(18);
    expect(r.costo).toBeCloseTo(4 + 6 - 1.2);
    expect(r.productos).toHaveLength(1);
    expect(new Set(state.fetch)).toEqual(new Set([false]));

    state.fetch.length = 0;
    expect((await calcularGanancia(T1, emisor, rango)).ventas).toBeCloseTo(35);
    expect(state.fetch).toHaveLength(1);

    const { text, data } = await consultarGanancia(T1, issuer, {}, '2026-12-27');
    expect(text).toMatch(/9,20.*51,1 %/);
    expect(text).toContain('17,00');
    expect(data).toMatchObject({ margen: '51,1 %' });
  });
  it('no presenta como ganancia las ventas sin costo ni meses futuros', async () => {
    await comprobante('2026-12-04', factura(detalle('COLA', 10, 10), 10));
    const { text, data } = await consultarGanancia(T1, issuer, {}, '2026-12-27');
    expect(text).toContain('Todavía no puedo calcular');
    expect(data).not.toHaveProperty('gananciaBruta');
    expect((await consultarGanancia(T1, issuer, { periodo: '2026-10' }, '2026-12-27')).text).toContain('No hay ventas');
    await expect(consultarGanancia(T1, issuer, { periodo: '2027-01' }, '2026-12-27')).rejects.toMatchObject({ status: 422 });
  });
  it('exige Documentos e Inventario', () => {
    const tiene = (...modules: string[]) => availableAssistantActions({ modules: new Set(modules) } as unknown as AssistantAccess).some(([name]) => name === 'consultar_ganancia');
    expect([tiene('inventario'), tiene('documentos'), tiene('inventario', 'documentos')]).toEqual([false, false, true]);
  });
});

it('sin la migración 026 avisa y el resto sigue funcionando', async () => {
  vi.resetModules();
  const compras = await import('@/services/sri-api/compras');
  await (state.pg as unknown as PGlite).exec('ALTER TABLE producto_costos RENAME TO oculta');
  await expect(compras.listarCompras(T1, RUC)).rejects.toThrow('026_compras_costos');
  expect(await compras.contarComprasPendientes(T1, RUC, hoy)).toBe(0);
  await (state.pg as unknown as PGlite).exec('ALTER TABLE oculta RENAME TO producto_costos');
});
