import { prepareAssistantAction } from '@/services/sri-api/assistant-execution';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  return {
    pg: undefined as unknown as { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> },
    llm: { provider: 'claude' as string | null, model: 'modelo', geminiKey: 'g', claudeKey: 'c' },
    usuario: { sub: 'ana', tenantId: '', rol: 'USER' },
    sinModulo: '',
  };
});
vi.mock('@/services/sri-api/db', () => {
  const queryAll = async (sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows;
  return { db: { queryAll, query: async (sql: string, params: unknown[] = []) => state.pg.query(sql, params),
    queryOne: async (sql: string, params: unknown[] = []) => (await queryAll(sql, params))[0] ?? null,
    transaction: (cb: (tx: unknown) => Promise<unknown>) => state.pg.transaction(cb) } };
});
vi.mock('@/services/sri-api/comprobante-xml-resolver', () => ({ resolveComprobanteXml: async () => null }));
vi.mock('@/services/sri-api/tenant-llm-config', () => ({ getTenantLlmConfig: async () => state.llm.provider && { provider: state.llm.provider, model: state.llm.model, geminiKey: state.llm.geminiKey, claudeKey: state.llm.claudeKey } }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => state.usuario, requireTenantId: () => state.usuario.tenantId }));
vi.mock('@/services/sri-api/rbac', () => ({ requireModule: async (_: unknown, modulo: string) => { if (state.sinModulo === modulo) throw new Error('Acceso denegado al módulo'); }, forbiddenResponse: (message: string) => Response.json({ message }, { status: 403 }) }));

vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: async () => '1790000000001' }));

import { POST as fotoGasto } from '@/app/api/gastos/foto/route';
import { POST as fotoCompra, PUT as registrarFoto } from '@/app/api/inventario/compras/foto/route';
import type { AssistantAccess } from '@/services/sri-api/assistant-access';
import { availableAssistantActions } from '@/services/sri-api/assistant-catalog';
import { hoyEcuador } from '@/services/sri-api/assistant-insights';
import { claveAccesoService } from '@/services/sri-api/clave-acceso';
import { detalleCompra, listarCompras, registrarCompraFoto } from '@/services/sri-api/compras';
import { registrarPagoCobrar } from '@/services/sri-api/cuentas';
import { claveFoto, normalizarNumero } from '@/services/sri-api/documento-foto';
import { leerFacturaFoto, tipoImagen } from '@/services/sri-api/factura-foto';
import { anularGasto, facturasParaGasto, registrarGasto } from '@/services/sri-api/gastos';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, EMISOR, COLA, CUENTA] = [1, 2, 3, 4, 5].map(uid);
const RUC = '1790000000001', PROVEEDOR = '0990000000001', NUMERO = '001-002-000000123';
const hoy = hoyEcuador();
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]).toString('base64');
const exec = (sql: string) => (state.pg as unknown as PGlite).exec(sql);
const correr = async (archivos: string[]) => { for (const f of archivos) await exec(readFileSync(`prisma/migrations/${f}.sql`, 'utf8').replace(/^\uFEFF/, '')); };
const uno = async <T>(sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows[0] as T;
const claveXml = (numero = NUMERO, ruc = PROVEEDOR) => claveAccesoService.generate({
  fechaEmision: new Date(`${hoy}T12:00:00`), tipoComprobante: '01', ruc, establecimiento: numero.slice(0, 3), puntoEmision: numero.slice(4, 7), secuencial: numero.slice(8) });
const xml = async (clave = claveXml()) => {
  await state.pg.query(`INSERT INTO comprobantes (id, tenant_id, clave_acceso, tipo, estado, ambiente, fecha_emision, importe_total, total_sin_impuesto, emisor_ruc, emisor_razon_social, receptor_identificacion, serie, secuencial, updated_at)
    VALUES (gen_random_uuid(),$1,$2,'01','AUTORIZADO','2',$3,23,20,$4,'Proveedor XML',$5,'001-002','000000123',NOW())`, [T1, clave, hoy, PROVEEDOR, RUC]);
  return clave;
};
const compra = (body: Record<string, unknown> = {}) => registrarCompraFoto(T1, RUC, 'ana', {
  ruc: PROVEEDOR, proveedor: 'Proveedor SA', numero: NUMERO, fecha: hoy, total: 23, iva: 3, sumarStock: true,
  lineas: [{ codigo: 'X', descripcion: 'Caja de cola', cantidad: 2, costoTotal: 20, productoId: COLA, unidades: 48 }], ...body }, hoy);
const gasto = (body: Record<string, unknown> = {}) => registrarGasto(T1, 'ana', { descripcion: 'Luz', categoria: 'SERVICIOS_BASICOS', total: 23, iva: 3, pagadoCon: 'TRANSFERENCIA', rucProveedor: PROVEEDOR, documento: NUMERO, ...body }, async () => RUC);

beforeAll(async () => {
  // PGlite escribe TIMESTAMP en UTC y lo lee en hora local; pg y Neon usan la misma zona en ambos sentidos.
  state.pg = new PGlite({ parsers: { 1114: (valor: string) => new Date(`${valor.replace(' ', 'T')}Z`) } }) as unknown as typeof state.pg;
  await correr(['001_init_postgres', '003_add_cuentas_por_cobrar_pagar', '003_asientos_inventario', '017_catalogo_productos', '026_compras_costos', '027_caja_gastos_cotizaciones']);
}, 60_000);
afterAll(() => (state.pg as unknown as PGlite).close());
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('sin la migración avisa, y se aplica, revierte y repite sin error', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await expect(compra()).rejects.toThrow('028_compras_foto');
  await correr(['028_compras_foto', '028_compras_foto_down', '028_compras_foto', '028_compras_foto']);
  vi.setSystemTime(Date.now() + 61_000);
  expect(await listarCompras(T1, RUC, { registradas: true })).toEqual([]);
  vi.useRealTimers();
});

describe('con la migración', () => {
  beforeEach(async () => {
    state.llm.provider = 'claude';
    state.sinModulo = '';
    state.usuario = { sub: 'ana', tenantId: T1, rol: 'ADMIN' };
    await exec(`TRUNCATE tenants CASCADE; TRUNCATE cuentas_por_cobrar; TRUNCATE cuentas_por_pagar; TRUNCATE pagos_cuentas;
      INSERT INTO tenants (id, nombre, updated_at) VALUES ('${T1}','Uno',NOW()), ('${T2}','Dos',NOW());
      INSERT INTO emisores (id, tenant_id, ruc, razon_social, ambiente, updated_at) VALUES ('${EMISOR}','${T1}','${RUC}','Uno','2',NOW());
      INSERT INTO productos (id, tenant_id, codigo, nombre, precio_unitario, iva_porcentaje, stock, tipo, updated_at) VALUES ('${COLA}','${T1}','COLA','Cola',2,15,5,'producto',NOW());
      INSERT INTO cuentas_por_cobrar (id, tenant_id, cliente_nombre, numero_documento, fecha_emision, monto_original, saldo_pendiente) VALUES
        ('${CUENTA}','${T1}','Juan','001-001-000000009','${hoy}',50,50);`);
  });

  describe('lectura de la foto', () => {
    const leido = (extra = {}) => ({ claveAcceso: null, ruc: PROVEEDOR, proveedor: 'Proveedor SA', numero: '001-002-123', fecha: hoy, iva: 3, total: 23,
      lineas: [{ codigo: null, descripcion: 'Caja de cola', cantidad: 2, importe: 20, ivaPorcentaje: 15 }], ...extra });
    const responder = (cuerpo: unknown, status = 200) => { const f = vi.fn(async (...llamada: [string, RequestInit]) => { void llamada; return Response.json(cuerpo, { status }); }); vi.stubGlobal('fetch', f); return f; };
    const claude = (datos: unknown, stop_reason = 'end_turn') => responder({ stop_reason, content: [{ type: 'text', text: JSON.stringify(datos) }] });

    it('envía la imagen a Claude con esquema y sin herramientas, y normaliza el borrador', async () => {
      const f = claude(leido());
      expect(await leerFacturaFoto(T1, RUC, JPG)).toMatchObject({ ruc: PROVEEDOR, numero: NUMERO, fecha: hoy, iva: 3, total: 23, facturaSistema: null, yaRegistrada: false,
        lineas: [{ codigo: '', descripcion: 'Caja de cola', cantidad: 2, importe: 20 }] });
      const cuerpo = JSON.parse(String(f.mock.calls[0][1].body));
      expect(cuerpo.tools).toBeUndefined();
      expect(cuerpo.output_config.format.schema.properties.lineas.items.additionalProperties).toBe(false);
      expect(cuerpo.messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: JPG });
    });
    it('envía la imagen a Gemini con la clave en el encabezado', async () => {
      state.llm.provider = 'gemini';
      const f = responder({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'pienso', thought: true }, { text: JSON.stringify(leido()) }] } }] });
      expect((await leerFacturaFoto(T1, RUC, JPG)).numero).toBe(NUMERO);
      const [url, init] = f.mock.calls[0];
      expect(url).not.toContain('key=');
      expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('g');
      expect(JSON.parse(String(init.body)).generationConfig.responseSchema.properties.total).toEqual({ type: 'NUMBER', nullable: true });
    });
    it('descarta respuestas cortadas, vacías o de un proveedor caído', async () => {
      claude(leido(), 'max_tokens');
      await expect(leerFacturaFoto(T1, RUC, JPG)).rejects.toMatchObject({ status: 422 });
      claude({ claveAcceso: null, ruc: null, proveedor: null, numero: null, fecha: null, iva: null, total: null, lineas: [] });
      await expect(leerFacturaFoto(T1, RUC, JPG)).rejects.toThrow('No se distingue');
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      responder({ error: 'clave secreta' }, 401);
      await expect(leerFacturaFoto(T1, RUC, JPG)).rejects.toThrow('rechazó la foto');
    });
    it('las rutas aceptan una foto grande, sugieren productos y registran la compra revisada', async () => {
      const grande = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2_000_000)]).toString('base64');
      const enviar = (method: string, body: unknown) => new Request('https://ati.test/x', { method, body: JSON.stringify(body) });
      await compra({ numero: '001-001-000000001' });
      claude(leido({ lineas: [{ codigo: 'X', descripcion: 'Caja de cola', cantidad: 1, importe: 20, ivaPorcentaje: 15 }] }));
      const gastoLeido = await fotoGasto(enviar('POST', { imagen: grande }));
      expect([gastoLeido.status, (await gastoLeido.json()).data.numero]).toEqual([200, NUMERO]);
      const res = await fotoCompra(enviar('POST', { imagen: grande }));
      const { data } = await res.json();
      expect(data.lineas[0].sugerencia).toMatchObject({ productoId: COLA, unidades: 24 });
      const cuerpo = { ruc: data.ruc, proveedor: data.proveedor, numero: data.numero, fecha: data.fecha, total: data.total, iva: data.iva, sumarStock: false,
        lineas: [{ codigo: 'X', descripcion: 'Caja de cola', cantidad: 1, costoTotal: 20, productoId: COLA, unidades: 24 }] };
      expect((await registrarFoto(enviar('PUT', cuerpo))).status).toBe(201);
      expect((await registrarFoto(enviar('PUT', cuerpo))).status).toBe(409);
      expect((await fotoGasto(enviar('POST', { imagen: 'no es una foto' }))).status).toBeGreaterThanOrEqual(400);
    });
    it('comprueba el contenido real del archivo antes de llamar al proveedor', async () => {
      const f = claude(leido());
      for (const mala of ['', 5, Buffer.from('<svg onload=x>aaaaaaaaaaaa').toString('base64'), 'A'.repeat(6_000_000)]) await expect(leerFacturaFoto(T1, RUC, mala)).rejects.toThrow('foto');
      expect(f).not.toHaveBeenCalled();
      expect(tipoImagen(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
    });
    it('la clave de acceso completa lo que falta, pero no contradice lo impreso', async () => {
      const clave = claveXml('001-002-000000777');
      claude(leido({ claveAcceso: clave.replace(/(.{10})/g, '$1 '), ruc: null, numero: null, fecha: null }));
      expect(await leerFacturaFoto(T1, RUC, JPG)).toMatchObject({ ruc: PROVEEDOR, numero: '001-002-000000777', fecha: hoy });
      claude(leido({ claveAcceso: clave }));
      expect((await leerFacturaFoto(T1, RUC, JPG)).numero).toBe(NUMERO);
    });
    it('reconoce la factura que ya está en Documentos o ya registrada', async () => {
      const clave = await xml();
      claude(leido());
      expect((await leerFacturaFoto(T1, RUC, JPG)).facturaSistema).toBe(clave);
      expect((await leerFacturaFoto(T2, RUC, JPG)).facturaSistema).toBeNull();
    });
    it.each([['1-2-3', '001-002-000000003'], ['001002000000123', NUMERO], ['001-002-0', null], ['123', null], [null, null]])('normaliza el número %s', (entrada, salida) => {
      expect(normalizarNumero(entrada)).toBe(salida);
    });
  });

  describe('compra por foto', () => {
    it('suma stock y costo sin IVA, y queda en las registradas', async () => {
      expect(await compra()).toEqual({ productos: 1, omitidas: 0, sumaStock: true, cuentaPorPagar: null });
      expect(Number((await uno<{ stock: string }>('SELECT stock FROM productos WHERE id = $1', [COLA])).stock)).toBe(53);
      expect(Number((await uno<{ c: string }>('SELECT costo_unitario AS c FROM producto_costos')).c)).toBeCloseTo(20 / 48, 5);
      const [fila] = await listarCompras(T1, RUC, { registradas: true, termino: 'proveedor' });
      expect(fila).toMatchObject({ claveAcceso: claveFoto(PROVEEDOR, NUMERO), numero: NUMERO, importe: 23, fecha: hoy });
      expect(await listarCompras(T2, RUC, { registradas: true })).toEqual([]);
      expect(await detalleCompra(T1, RUC, fila.claveAcceso)).toMatchObject({ sumaStock: true, lineas: [{ linea: 1, descripcion: 'Caja de cola', cantidad: 2, costoTotal: 20 }] });
      await expect(detalleCompra(T2, RUC, fila.claveAcceso)).rejects.toMatchObject({ status: 404 });
    });
    it('no se registra dos veces, ni al mismo tiempo ni cuando llega el XML', async () => {
      const intentos = await Promise.allSettled([compra(), compra({ numero: '1-2-123' })]);
      expect(intentos.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      await xml();
      expect(await listarCompras(T1, RUC)).toEqual([]);
      expect(await listarCompras(T1, RUC, { registradas: true })).toHaveLength(1);
      expect(await facturasParaGasto(T1, RUC)).toEqual([]);
      await expect(gasto()).rejects.toMatchObject({ status: 409 });
    });
    it('si el XML ya está, pide usarlo', async () => {
      await xml();
      await expect(compra()).rejects.toThrow('ya está en Documentos');
      await expect(gasto()).rejects.toThrow('ya está en Documentos');
    });
    it.each([
      [{ total: 30 }, 'suman'], [{ ruc: '123' }, '13 dígitos'], [{ ruc: RUC }, 'tu empresa'], [{ numero: 'abc' }, '001-001'], [{ fecha: '2999-01-01' }, 'futura'], [{ iva: 23 }, 'menor'],
      [{ lineas: [] }, 'líneas'], [{ sumarStock: undefined }, 'stock'],
    ])('rechaza %j', async (cambio, mensaje) => {
      await expect(compra(cambio)).rejects.toThrow(mensaje);
      expect(await listarCompras(T1, RUC, { registradas: true })).toEqual([]);
    });
  });

  describe('cuenta por pagar de la compra', () => {
    const vence = '2999-01-31';
    const credito = { pago: 'CREDITO', vence };
    const cuentas = async () => (await state.pg.query(`SELECT proveedor_identificacion AS ruc, numero_documento AS numero, monto_original::float AS monto, saldo_pendiente::float AS saldo, estado, TO_CHAR(fecha_vencimiento, 'YYYY-MM-DD') AS vence FROM cuentas_por_pagar WHERE tenant_id = $1`, [T1])).rows;

    it('a crédito la crea por el total con IVA; pagada, no', async () => {
      expect(await compra({ pago: 'PAGADA' })).toMatchObject({ cuentaPorPagar: null });
      expect(await cuentas()).toEqual([]);
      expect(await compra({ ...credito, numero: '1-2-124' })).toMatchObject({ cuentaPorPagar: 'CREADA' });
      expect(await cuentas()).toEqual([{ ruc: PROVEEDOR, numero: '001-002-000000124', monto: 23, saldo: 23, estado: 'PENDIENTE', vence }]);
    });
    it('no duplica la que ya se escribió a mano ni la que ya se pagó, pero sí repone una anulada', async () => {
      const previa = (estado: string) => exec(`TRUNCATE compras_inventario CASCADE; TRUNCATE compras_foto; TRUNCATE cuentas_por_pagar;
        INSERT INTO cuentas_por_pagar (id, tenant_id, proveedor_identificacion, numero_documento, fecha_emision, monto_original, saldo_pendiente, estado) VALUES (gen_random_uuid(),'${T1}','${PROVEEDOR}','1-2-123','${hoy}',23,0,'${estado}')`);
      for (const [estado, resultado, total] of [['PENDIENTE', 'EXISTENTE', 1], ['PAGADO', 'EXISTENTE', 1], ['ANULADO', 'CREADA', 2]] as const) {
        await previa(estado);
        expect(await compra(credito)).toMatchObject({ cuentaPorPagar: resultado });
        expect(await cuentas()).toHaveLength(total);
      }
    });
    it('un segundo envío o un producto inválido no dejan otra cuenta', async () => {
      await expect(compra({ ...credito, lineas: [{ codigo: 'X', descripcion: 'Caja', cantidad: 2, costoTotal: 20, productoId: uid(99), unidades: 1 }] })).rejects.toThrow('ya no está activo');
      expect(await cuentas()).toEqual([]);
      await Promise.allSettled([compra(credito), compra(credito)]);
      expect(await cuentas()).toHaveLength(1);
    });
    it('no la crea si nada es inventario: esa factura se registra como gasto', async () => {
      expect(await compra({ ...credito, lineas: [{ codigo: 'X', descripcion: 'Flete', cantidad: 1, costoTotal: 20, productoId: null }] })).toMatchObject({ cuentaPorPagar: null });
      expect(await cuentas()).toEqual([]);
    });
    it.each([[{ pago: 'CREDITO' }, 'fecha de pago'], [{ pago: 'CREDITO', vence: '2020-01-01' }, 'anterior a la factura'], [{ pago: 'FIADO' }, 'a crédito']])('rechaza %j', async (cambio, mensaje) => {
      await expect(compra(cambio)).rejects.toThrow(mensaje);
      expect(await listarCompras(T1, RUC, { registradas: true })).toEqual([]);
    });
    it('sin el módulo Cuentas por pagar no se registra a crédito', async () => {
      state.sinModulo = 'cuentas-por-pagar';
      const enviar = (pago: object) => registrarFoto(new Request('https://ati.test/x', { method: 'PUT', body: JSON.stringify({ ruc: PROVEEDOR, proveedor: 'Proveedor SA', numero: NUMERO, fecha: hoy, total: 23, iva: 3, sumarStock: true,
        lineas: [{ codigo: 'X', descripcion: 'Caja', cantidad: 2, costoTotal: 20, productoId: COLA, unidades: 48 }], ...pago }) }));
      expect((await enviar(credito)).status).toBe(403);
      expect(await cuentas()).toEqual([]);
      expect((await enviar({ pago: 'PAGADA' })).status).toBe(201);
    });
  });

  it('un gasto por foto bloquea la compra del mismo documento y se libera al anularlo', async () => {
    const { id } = await gasto();
    await expect(gasto()).rejects.toMatchObject({ status: 409 });
    await expect(compra()).rejects.toMatchObject({ status: 409 });
    await xml();
    expect(await listarCompras(T1, RUC)).toEqual([]);
    await anularGasto(T1, id);
    expect(await listarCompras(T1, RUC)).toHaveLength(1);
    await gasto({ rucProveedor: '', documento: 'recibo 5' });
    await expect(gasto({ rucProveedor: '12' })).rejects.toThrow('13 dígitos');
  });

  it('dos cobros manuales a la vez descuentan los dos', async () => {
    await Promise.all([registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 20 }), registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 15 })]);
    expect(Number((await uno<{ s: string }>('SELECT saldo_pendiente AS s FROM cuentas_por_cobrar WHERE id = $1', [CUENTA])).s)).toBe(15);
    expect(Number((await uno<{ n: string }>('SELECT COUNT(*) AS n FROM pagos_cuentas')).n)).toBe(2);
  });
  it('el asistente conserva las acciones del botón de cámara y no cobra por link', () => {
    const access: AssistantAccess = { userId: 'ana', email: 'ana@example.test', tenantId: T1, company: 'Uno', modules: new Set(['chat', 'cuentas-por-cobrar', 'cuentas-por-pagar', 'inventario']), sessionVersion: 'v1' };
    const nombres = availableAssistantActions(access).map(([name]) => name);
    expect(nombres).toEqual(expect.arrayContaining(['registrar_gasto', 'registrar_compra']));
    expect(nombres.filter((nombre) => nombre.includes('link'))).toEqual([]);
  });

  it('muestra el número y el RUC de la factura antes de confirmar un gasto del asistente', async () => {
    const access: AssistantAccess = { userId: 'ana', email: 'ana@example.test', tenantId: T1, company: 'Uno', modules: new Set(['cuentas-por-pagar']), sessionVersion: 'v' };
    const { details, payload } = await prepareAssistantAction(new Request('http://localhost'), access, 'registrar_gasto', { descripcion: 'Focos', categoria: 'OTROS', total: 23, pagadoCon: 'TRANSFERENCIA', documento: '002-001-000000781', rucProveedor: '1793333333001' });
    expect(details).toEqual(expect.arrayContaining(['RUC del proveedor: 1793333333001', 'Documento: 002-001-000000781']));
    expect(payload).toMatchObject({ documento: '002-001-000000781', rucProveedor: '1793333333001' });
  });
});
