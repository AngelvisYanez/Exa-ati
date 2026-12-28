import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  process.env.ENCRYPTION_KEY = 'clave-de-prueba-de-32-caracteres!';
  process.env.ENCRYPTION_SALT = 'sal-de-prueba';
  process.env.NEXT_PUBLIC_APP_URL = 'https://ati.test';
  delete process.env.PAYPHONE_APP_URL;
  // Las de la plataforma existen: nunca deben usarse para cobrar a clientes de una empresa.
  process.env.PAYPHONE_TOKEN = 'token-de-la-plataforma';
  process.env.PAYPHONE_STORE_ID = 'tienda-plataforma';
  return {
    pg: undefined as unknown as { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> },
    llm: { provider: 'claude' as string | null, model: 'modelo', geminiKey: 'g', claudeKey: 'c' },
    preparar: vi.fn(), confirmar: vi.fn(), usuario: { sub: 'ana', tenantId: '', rol: 'USER' },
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
vi.mock('@/services/billing/payphone', async (original) => ({ ...await original<object>(), prepararPagoCon: state.preparar, confirmarPagoCon: state.confirmar }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => state.usuario, requireTenantId: () => state.usuario.tenantId }));
vi.mock('@/services/sri-api/rbac', () => ({ requireModule: async () => undefined, forbiddenResponse: (message: string) => Response.json({ message }, { status: 403 }) }));

vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: async () => '1790000000001' }));

import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { POST as fotoGasto } from '@/app/api/gastos/foto/route';
import { POST as fotoCompra, PUT as registrarFoto } from '@/app/api/inventario/compras/foto/route';
import { GET as verLinks, POST as nuevoLink } from '@/app/api/cuentas-por-cobrar/[id]/links/route';
import { DELETE as anular, POST as resolver } from '@/app/api/cuentas-por-cobrar/[id]/links/[linkId]/route';
import type { AssistantAccess } from '@/services/sri-api/assistant-access';
import { availableAssistantActions } from '@/services/sri-api/assistant-catalog';
import { executeAssistantAction, prepareAssistantAction } from '@/services/sri-api/assistant-execution';
import { DELETE as quitar, GET as verPasarela, PUT as conectar } from '@/app/api/cuentas-por-cobrar/pasarela/route';
import { POST as pagar } from '@/app/api/pagos/[token]/route';
import { GET as respuesta } from '@/app/api/pagos/respuesta/route';
import { hoyEcuador } from '@/services/sri-api/assistant-insights';
import { illustrateResult } from '@/services/sri-api/assistant-results';
import { claveAccesoService } from '@/services/sri-api/clave-acceso';
import { detalleCompra, listarCompras, registrarCompraFoto } from '@/services/sri-api/compras';
import { registrarPagoCobrar } from '@/services/sri-api/cuentas';
import { claveFoto, normalizarNumero } from '@/services/sri-api/documento-foto';
import { leerFacturaFoto, tipoImagen } from '@/services/sri-api/factura-foto';
import { anularGasto, facturasParaGasto, registrarGasto } from '@/services/sri-api/gastos';
import { anularLink, crearLink, descartarDuda, guardarPasarela, iniciarPago, listarLinks, obtenerPasarela, recibirRespuesta, verLinkPublico, verificarLink } from '@/services/sri-api/links-cobro';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, EMISOR, COLA, CUENTA, AJENA] = [1, 2, 3, 4, 5, 6].map(uid);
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
  state.pg = new PGlite() as unknown as typeof state.pg;
  await correr(['001_init_postgres', '003_add_cuentas_por_cobrar_pagar', '003_asientos_inventario', '017_catalogo_productos', '026_compras_costos', '027_caja_gastos_cotizaciones']);
}, 60_000);
afterAll(() => (state.pg as unknown as PGlite).close());
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('sin la migración avisa, y se aplica, revierte y repite sin error', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await expect(obtenerPasarela(T1)).rejects.toThrow('028_compras_foto_links_cobro');
  await expect(compra()).rejects.toThrow('028_compras_foto_links_cobro');
  expect(await verLinkPublico('a'.repeat(48))).toBeNull();
  await correr(['028_compras_foto_links_cobro', '028_compras_foto_links_cobro_down', '028_compras_foto_links_cobro', '028_compras_foto_links_cobro']);
  vi.setSystemTime(Date.now() + 61_000);
  expect((await obtenerPasarela(T1)).configurada).toBe(false);
  expect(await listarCompras(T1, RUC, { registradas: true })).toEqual([]);
  vi.useRealTimers();
});

describe('con la migración', () => {
  beforeEach(async () => {
    state.preparar.mockReset(); state.confirmar.mockReset();
    state.llm.provider = 'claude';
    state.usuario = { sub: 'ana', tenantId: T1, rol: 'ADMIN' };
    await exec(`TRUNCATE tenants CASCADE; TRUNCATE cuentas_por_cobrar; TRUNCATE pagos_cuentas;
      INSERT INTO tenants (id, nombre, updated_at) VALUES ('${T1}','Uno',NOW()), ('${T2}','Dos',NOW());
      INSERT INTO emisores (id, tenant_id, ruc, razon_social, ambiente, updated_at) VALUES ('${EMISOR}','${T1}','${RUC}','Uno','2',NOW());
      INSERT INTO productos (id, tenant_id, codigo, nombre, precio_unitario, iva_porcentaje, stock, tipo, updated_at) VALUES ('${COLA}','${T1}','COLA','Cola',2,15,5,'producto',NOW());
      INSERT INTO cuentas_por_cobrar (id, tenant_id, cliente_nombre, numero_documento, fecha_emision, monto_original, saldo_pendiente) VALUES
        ('${CUENTA}','${T1}','Juan','001-001-000000009','${hoy}',50,50), ('${AJENA}','${T2}','Eva','9','${hoy}',50,50);`);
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
      expect(await compra()).toEqual({ productos: 1, omitidas: 0, sumaStock: true });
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

  describe('link de cobro', () => {
    const conectada = () => guardarPasarela(T1, 'ana', { storeId: 'tienda-uno', token: 'token-de-la-empresa-uno' });
    const crear = async (body = {}) => { const l = await crearLink(T1, 'ana', CUENTA, body); return { ...l, token: l.url.split('/').pop()! }; };
    const abrir = async (token: string) => { await iniciarPago(token); return state.preparar.mock.calls.at(-1)![1].clientTransactionId as string; };
    const aprobado = (extra = {}) => async (_c: unknown, { id, clientTxId }: { id: number; clientTxId: string }) => ({ statusCode: 3, transactionStatus: 'Approved', clientTransactionId: clientTxId, transactionId: id, authorizationCode: 'A1', amount: 5000, raw: null, ...extra });
    const saldo = async () => Number((await uno<{ s: string }>('SELECT saldo_pendiente AS s FROM cuentas_por_cobrar WHERE id = $1', [CUENTA])).s);
    const pagos = async () => Number((await uno<{ n: string }>('SELECT COUNT(*) AS n FROM pagos_cuentas')).n);
    beforeEach(() => { state.preparar.mockResolvedValue({ payWithCard: 'https://pay.payphone.test/x', paymentId: 1 }); state.confirmar.mockImplementation(aprobado()); vi.spyOn(console, 'error').mockImplementation(() => undefined); });

    it('sin cuenta propia no cobra, aunque existan las credenciales de la plataforma', async () => {
      await expect(crear()).rejects.toThrow('Conecta la cuenta');
      await conectada();
      const { token } = await crear();
      await state.pg.query('DELETE FROM pasarela_cobro');
      await expect(iniciarPago(token)).rejects.toMatchObject({ status: 409 });
      expect(state.preparar).not.toHaveBeenCalled();
    });
    it('cifra el token, no lo devuelve y solo un administrador lo cambia', async () => {
      const cuerpo = () => new Request('https://ati.test/x', { method: 'PUT', body: JSON.stringify({ storeId: 'tienda-uno', token: 'token-de-la-empresa-uno' }) });
      state.usuario.rol = 'USER';
      expect((await conectar(cuerpo())).status).toBe(403);
      expect((await quitar(cuerpo())).status).toBe(403);
      state.usuario.rol = 'ADMIN';
      expect((await conectar(cuerpo())).status).toBe(200);
      expect((await uno<{ t: string }>('SELECT token_cifrado AS t FROM pasarela_cobro')).t).toMatch(/^gcm:/);
      expect(await (await verPasarela(cuerpo())).json()).toEqual({ data: { configurada: true, storeId: 'tienda-uno', puedeEditar: true } });
    });
    it('cobra en la cuenta de la empresa, registra el pago una sola vez y cierra el link', async () => {
      await conectada();
      const { token, url } = await crear();
      expect(url).toBe(`https://ati.test/pagar/${token}`);
      expect(await verLinkPublico(token)).toEqual({ empresa: 'Uno', documento: '001-001-000000009', monto: 50, estado: 'DISPONIBLE' });
      const tx = await abrir(token);
      expect(state.preparar.mock.calls[0][0]).toMatchObject({ token: 'token-de-la-empresa-uno', storeId: 'tienda-uno' });
      expect(state.preparar.mock.calls[0][1]).toMatchObject({ amountCents: 5000, amountWithoutTax: 5000, responseUrl: 'https://ati.test/api/pagos/respuesta' });
      expect(await Promise.all([recibirRespuesta(77, tx), recibirRespuesta(77, tx)])).toEqual([token, token]);
      await recibirRespuesta(77, tx);
      expect(state.confirmar).toHaveBeenCalledTimes(1);
      expect([await saldo(), await pagos()]).toEqual([0, 1]);
      expect(await uno('SELECT metodo_pago, referencia FROM pagos_cuentas')).toEqual({ metodo_pago: 'PAYPHONE', referencia: '77' });
      expect((await verLinkPublico(token))?.estado).toBe('PAGADO');
      await expect(anularLink(T1, (await listarLinks(T1, CUENTA))[0].id)).rejects.toMatchObject({ status: 409 });
    });
    it('no confirma si el link se anuló o la cuenta se pagó mientras el cliente escribía su tarjeta', async () => {
      await conectada();
      const a = await crear(); const txA = await abrir(a.token);
      await anularLink(T1, a.id);
      await recibirRespuesta(1, txA);
      const b = await crear(); const txB = await abrir(b.token);
      await registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 10 });
      await recibirRespuesta(2, txB);
      expect(state.confirmar).not.toHaveBeenCalled();
      expect([await saldo(), await pagos()]).toEqual([40, 1]);
      expect((await verLinkPublico(b.token))?.estado).toBe('NO_DISPONIBLE');
    });
    it('dos clientes con el mismo link: solo se confirma un pago', async () => {
      await conectada();
      const { token } = await crear();
      const [t1, t2] = [await abrir(token), await abrir(token)];
      await Promise.all([recibirRespuesta(1, t1), recibirRespuesta(2, t2)]);
      expect(state.confirmar).toHaveBeenCalledTimes(1);
      expect([await saldo(), await pagos()]).toEqual([0, 1]);
    });
    it('si PayPhone no responde queda por verificar, bloquea otro pago y luego se resuelve', async () => {
      await conectada();
      const { token, id } = await crear();
      const tx = await abrir(token);
      state.confirmar.mockRejectedValueOnce(new Error('timeout'));
      await recibirRespuesta(9, tx);
      expect((await verLinkPublico(token))?.estado).toBe('VERIFICANDO');
      expect((await listarLinks(T1, CUENTA))[0].porVerificar).toContain('No sabemos si cobró');
      await expect(iniciarPago(token)).rejects.toMatchObject({ status: 409 });
      await expect(crear()).rejects.toThrow('por verificar');
      await expect(conectada()).rejects.toMatchObject({ status: 409 });
      await expect(verificarLink(T2, id)).rejects.toMatchObject({ status: 409 });
      expect((await verificarLink(T1, id)).estado).toBe('PAGADO');
      expect(state.confirmar).toHaveBeenLastCalledWith(expect.anything(), { id: 9, clientTxId: tx });
      expect([await saldo(), await pagos()]).toEqual([0, 1]);
    });
    it.each([
      ['rechazado', { statusCode: 2 }, 'DISPONIBLE'], ['pendiente', { statusCode: 1 }, 'VERIFICANDO'],
      ['por otro monto', { amount: 4999 }, 'VERIFICANDO'], ['de otra transacción', { clientTransactionId: 'otra' }, 'VERIFICANDO'],
    ])('un pago %s no se registra', async (_n, extra, estado) => {
      await conectada();
      const { token, id } = await crear();
      state.confirmar.mockImplementation(aprobado(extra));
      await recibirRespuesta(3, await abrir(token));
      expect([await saldo(), await pagos()]).toEqual([50, 0]);
      expect((await verLinkPublico(token))?.estado).toBe(estado);
      if (estado === 'VERIFICANDO') { await descartarDuda(T1, id); expect((await verLinkPublico(token))?.estado).toBe('DISPONIBLE'); }
    });
    it('si la cuenta cambia durante la confirmación avisa y no descuenta de más', async () => {
      await conectada();
      const { token } = await crear();
      const tx = await abrir(token);
      state.confirmar.mockImplementation(async (c, i) => { await registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 30 }); return aprobado()(c, i); });
      await recibirRespuesta(4, tx);
      expect([await saldo(), await pagos()]).toEqual([20, 1]);
      expect((await listarLinks(T1, CUENTA))[0].porVerificar).toContain('no se pudo registrar');
    });
    it('valida monto, vigencia y empresa, y reemplaza el link anterior', async () => {
      await conectada();
      for (const body of [{ monto: 50.01 }, { monto: 0 }, { dias: 0 }, { dias: 91 }]) await expect(crear(body)).rejects.toThrow();
      await expect(crearLink(T1, 'ana', AJENA, {})).rejects.toMatchObject({ status: 404 });
      const viejo = await crear({ monto: 10 });
      await crear({ monto: 20 });
      expect((await verLinkPublico(viejo.token))?.estado).toBe('NO_DISPONIBLE');
      expect((await listarLinks(T1, CUENTA)).map(({ estado }) => estado)).toEqual(['ACTIVO', 'ANULADO']);
      await state.pg.query("UPDATE cobro_links SET vence_en = NOW() - INTERVAL '3 days'");
      expect((await listarLinks(T1, CUENTA))[0].estado).toBe('VENCIDO');
    });
    it('las rutas públicas redirigen sin revelar errores', async () => {
      await conectada();
      const { token } = await crear();
      const ir = (t: string) => pagar(new Request('https://ati.test/api/pagos/x', { method: 'POST' }), { params: Promise.resolve({ token: t }) });
      expect((await ir(token)).headers.get('location')).toBe('https://pay.payphone.test/x');
      expect((await ir("'; DROP TABLE")).headers.get('location')).toMatch(/^\/pagar\/'%3B%20DROP%20TABLE\?resultado=error$/);
      state.preparar.mockRejectedValueOnce(new Error('token inválido'));
      expect((await ir(token)).headers.get('location')).toBe(`/pagar/${token}?resultado=error`);
      const vuelta = (q: string) => respuesta(new Request(`https://ati.test/api/pagos/respuesta?${q}`));
      expect((await vuelta('id=1&clientTransactionId=falso')).headers.get('location')).toBe('/pagar/desconocido');
      const tx = state.preparar.mock.calls[0][1].clientTransactionId;
      expect((await vuelta(`id=0&clientTransactionId=${tx}`)).headers.get('location')).toBe(`/pagar/${token}?resultado=listo`);
      expect(state.confirmar).not.toHaveBeenCalled();
    });
    it('las rutas de la empresa crean, listan, resuelven y anulan links', async () => {
      await conectada();
      const pedir = (method: string, body?: unknown) => new Request('https://ati.test/x', { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      const cuenta = { params: Promise.resolve({ id: CUENTA }) };
      const creado = await nuevoLink(pedir('POST', { monto: 50 }), cuenta);
      expect(creado.status).toBe(201);
      const { data } = await creado.json();
      const link = { params: Promise.resolve({ id: CUENTA, linkId: data.id as string }) };
      expect((await (await verLinks(pedir('GET'), cuenta)).json()).data).toHaveLength(1);
      expect((await resolver(pedir('POST', { accion: 'otra' }), link)).status).toBe(400);
      // Sin un pago en duda no hay nada que descartar, y no debe decir que lo hizo.
      expect((await resolver(pedir('POST', { accion: 'descartar' }), link)).status).toBe(409);
      state.confirmar.mockRejectedValueOnce(new Error('timeout'));
      await recibirRespuesta(5, await abrir(data.url.split('/').pop()));
      expect((await (await resolver(pedir('POST', { accion: 'verificar' }), link)).json()).data.estado).toBe('PAGADO');
      expect((await anular(pedir('DELETE'), link)).status).toBe(409);
      state.usuario.tenantId = T2;
      expect((await anular(pedir('DELETE'), link)).status).toBe(404);
    });
    it('el cliente llega sin sesión a la página y a las rutas de pago', () => {
      for (const [ruta, method] of [[`/pagar/${'a'.repeat(48)}`, 'GET'], [`/api/pagos/${'a'.repeat(48)}`, 'POST'], ['/api/pagos/respuesta', 'GET']]) {
        expect(proxy(new NextRequest(`https://ati.test${ruta}`, { method })).headers.get('location')).toBeNull();
      }
      expect(proxy(new NextRequest('https://ati.test/gastos')).headers.get('location')).toContain('/iniciar-sesion');
    });
    it('el asistente crea el link por la ruta real y escribe la dirección completa', async () => {
      await conectada();
      const access: AssistantAccess = { userId: 'ana', email: 'ana@example.test', tenantId: T1, company: 'Uno', modules: new Set(['chat', 'cuentas-por-cobrar', 'cuentas-por-pagar', 'inventario']), sessionVersion: 'v1' };
      const nombres = availableAssistantActions(access).map(([name]) => name);
      // Los usa el botón de cámara de AssistantSurface.
      expect(nombres).toEqual(expect.arrayContaining(['registrar_gasto', 'registrar_compra', 'crear_link_cobro']));
      const pedido = new Request('https://ati.test/api/chat', { method: 'POST' });
      const preparado = await prepareAssistantAction(pedido, access, 'crear_link_cobro', { cuentaId: CUENTA });
      expect(JSON.stringify(preparado)).toContain('$50.00');
      const salida = await executeAssistantAction(pedido, access, 'crear_link_cobro', preparado);
      expect(salida.text).toMatch(/https:\/\/ati\.test\/pagar\/[0-9a-f]{48}$/);
      const tarjeta = illustrateResult({ title: 'x', name: 'crear_link_cobro', kind: 'write', href: '/cuentas-por-cobrar', data: salida.data });
      expect(salida.text).toContain(tarjeta.links![0].href);
    });
    it('dos cobros manuales a la vez descuentan los dos', async () => {
      await Promise.all([registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 20 }), registrarPagoCobrar(T1, CUENTA, { fecha: hoy, monto: 15 })]);
      expect([await saldo(), await pagos()]).toEqual([15, 2]);
    });
    it('el asistente muestra el link creado', () => {
      const url = `https://ati.test/pagar/${'a'.repeat(48)}`;
      const tarjeta = illustrateResult({ title: 'x', name: 'crear_link_cobro', kind: 'write', href: '/cuentas-por-cobrar', data: { data: { url, monto: 50, venceEn: '2026-12-30T00:00:00Z' } } });
      expect(tarjeta.links?.[0].href).toBe(`/pagar/${'a'.repeat(48)}`);
      expect(tarjeta.metrics?.map(({ label }) => label)).toEqual(['Monto', 'Vence']);
    });
  });
});
