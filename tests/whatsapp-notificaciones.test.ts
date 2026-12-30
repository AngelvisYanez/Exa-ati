import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  process.env.JWT_SECRET = 'secreto-de-prueba';
  process.env.WAHA_URL = 'http://waha.local/';
  process.env.WAHA_API_KEY = 'clave';
  process.env.CRON_SECRET = 'secreto-cron';
  return {
    pg: undefined as unknown as PGlite,
    user: { sub: '', rol: 'ADMIN', tenantId: '', email: 'a@x.ec' } as Record<string, string>,
    comprobantes: [] as unknown[],
    plan: 'emprendedor',
  };
});
vi.mock('@/services/sri-api/db', () => {
  // Igual que db-prisma: numera los `?` y devuelve rowCount real.
  const query = async (sql: string, params: unknown[] = []) => {
    let i = 0;
    const r = await state.pg.query(sql.replace(/\?/g, () => `$${++i}`), params);
    return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
  };
  return { db: { query, queryAll: async (s: string, p?: unknown[]) => (await query(s, p)).rows,
    queryOne: async (s: string, p?: unknown[]) => (await query(s, p)).rows[0] ?? null,
    transaction: (cb: (tx: unknown) => Promise<unknown>) => state.pg.transaction(cb as never) } };
});
vi.mock('@/services/sri-api/auth-helper', () => ({
  verifyAuth: async () => state.user, requireTenantId: (u: { tenantId: string }) => u.tenantId,
}));
vi.mock('@/services/sri-api/rbac', () => ({
  requireModule: async () => undefined, isValidActiveRol: async () => true,
  forbiddenResponse: (message: string) => Response.json({ message }, { status: 403 }),
}));
vi.mock('@/services/sri-api/membership', () => ({
  getPlanCodigoForTenant: async () => state.plan, assignPlanToCuenta: vi.fn(), getCuentaIdForUsuario: vi.fn(),
}));
vi.mock('@/services/sri-api/audit-engine', () => ({
  fetchTenantComprobantes: async () => state.comprobantes,
  buildAuditAlerts: () => [{ risk: 'Alto', description: 'Factura duplicada' }],
}));

import { PUT as editarUsuario } from '@/app/api/admin/usuarios/[id]/route';
import { POST as crearUsuario } from '@/app/api/admin/usuarios/route';
import { GET as verProxies } from '@/app/api/admin/proxies/route';
import { DELETE as borrarCliente, PUT as editarCliente } from '@/app/api/clientes/[id]/route';
import { PUT as guardarConfig } from '@/app/api/configuracion/route';
import { POST as conectar } from '@/app/api/whatsapp/connect/route';
import { POST as desconectar } from '@/app/api/whatsapp/disconnect/route';
import { PUT as preferencias } from '@/app/api/whatsapp/preferences/route';
import { GET as estadoWa } from '@/app/api/whatsapp/status/route';
import { GET as destinosWa } from '@/app/api/whatsapp/destinos/route';
import { GET as cronNotificaciones } from '@/app/api/cron/notificaciones/route';
import { POST as desvincularSri } from '@/app/api/sri/desvincular/route';
import { syncAndListNotifications } from '@/services/sri-api/notifications-engine';
import { avisarDescargaSri, normalizarDestino, sendWhatsAppAlert } from '@/services/sri-api/whatsapp-service';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, E1, E2, E3, ANA, LUIS, CUENTA] = [1, 2, 3, 4, 5, 6, 7, 8].map(uid);
const RUC = '1790012344001', RUC_B = '0999000000001';
const uno = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await state.pg.query<T>(sql, p)).rows[0];
const enviados: { session: string; chatId: string; text: string }[] = [];
/** WAHA de mentira: sesiones por nombre, con los códigos de respuesta de la versión real. */
const sesiones = new Map<string, { status: string; me: { id: string } | null }>();
let creaciones: Record<string, unknown>[] = [];
let averia: ((metodo: string, ruta: string) => Response | undefined) | null = null;
const S = (id: string) => `ati_${id}`;
/** Grupos con la forma de WAHA GOWS: el número de E1 es 593987654321. */
const yo = (admin: boolean) => ({ JID: '12345@lid', PhoneNumber: '593987654321@s.whatsapp.net', IsAdmin: admin, IsSuperAdmin: false });
let gruposWaha: unknown[] = [];
let canalesWaha: unknown[] = [];
const waha = async (url: unknown, init: RequestInit) => {
  const metodo = String(init.method), ruta = new URL(String(url)).pathname;
  const falla = averia?.(metodo, ruta);
  if (falla) return falla;
  expect(new Headers(init.headers).get('x-api-key')).toBe('clave');
  const body = init.body ? JSON.parse(String(init.body)) : null;
  if (ruta === '/api/sendText') {
    if (sesiones.get(body.session)?.status !== 'WORKING') return new Response('', { status: 422 });
    enviados.push(body);
    return Response.json({}, { status: 201 });
  }
  if (ruta === '/api/sessions') {
    if (sesiones.has(body.name)) return new Response('already exists', { status: 422 });
    creaciones.push(body);
    sesiones.set(body.name, { status: 'STARTING', me: null });
    return Response.json({}, { status: 201 });
  }
  if (ruta === '/api/contacts/check-exists') {
    const q = new URL(String(url)).searchParams;
    if (sesiones.get(q.get('session')!)?.status !== 'WORKING') return new Response('', { status: 422 });
    return Response.json(q.get('phone') === '593900000000' ? { numberExists: false } : { numberExists: true, chatId: `${q.get('phone')}@c.us` });
  }
  const chats = ruta.match(/^\/api\/([^/]+)\/(groups|channels)$/);
  if (chats) {
    if (sesiones.get(chats[1])?.status !== 'WORKING') return new Response('', { status: 422 });
    return Response.json(chats[2] === 'groups' ? gruposWaha : canalesWaha);
  }
  const qr = ruta.match(/^\/api\/([^/]+)\/auth\/qr$/);
  if (qr) return Response.json({ mimetype: 'image/png', data: `QR-${qr[1]}` });
  const [, nombre, accion] = ruta.match(/^\/api\/sessions\/([^/]+)(\/start)?$/)!;
  if (metodo === 'DELETE') { sesiones.delete(nombre); return new Response(null, { status: 200 }); }
  const sesion = sesiones.get(nombre);
  if (!sesion) return new Response('', { status: 404 });
  if (accion) sesion.status = 'STARTING';
  return Response.json(sesion);
};
const pedir = (body: unknown, ruc = RUC, method = 'POST') =>
  new Request('http://x/api', { method, body: JSON.stringify(body), headers: { 'x-selected-ruc': ruc } });
const con = (id: string) => ({ params: Promise.resolve({ id }) });
const sincronizar = (rango?: { fechaDesde: string; fechaHasta: string }) =>
  syncAndListNotifications(RUC, T1, { notif_documentos: true, notif_generacion: true, notif_email: false }, rango);

beforeAll(async () => {
  state.pg = new PGlite();
  await state.pg.exec(`
    CREATE TABLE emisores (id uuid PRIMARY KEY, tenant_id uuid, ruc text, activo boolean DEFAULT true, whatsapp_numero text, whatsapp_destino text, whatsapp_destino_nombre text, whatsapp_avisos text, whatsapp_limite_diario int, cert_valido_hasta timestamptz, certificado_valido_hasta timestamptz,
      whatsapp_estado text DEFAULT 'DESCONECTADO', notif_documentos boolean DEFAULT true, notif_generacion boolean DEFAULT true,
      notif_email boolean DEFAULT false, whatsapp_notif_documentos boolean DEFAULT true, whatsapp_notif_generacion boolean DEFAULT true,
      created_at timestamptz DEFAULT NOW(), updated_at timestamptz, UNIQUE (tenant_id, ruc));
    CREATE TABLE usuarios (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid, email text, password_hash text, nombre text,
      rol text, ruc text, activo boolean DEFAULT true, created_at timestamptz, updated_at timestamptz);
    CREATE TABLE tenants (id uuid PRIMARY KEY, cuenta_id uuid, ruc text, activo boolean DEFAULT true);
    CREATE TABLE cuentas (id uuid PRIMARY KEY, plan_codigo text, activo boolean DEFAULT true);
    CREATE TABLE cuenta_consumos_ati (cuenta_id uuid, concepto text, clave text, mes date, dia date, emisor_id uuid);
    CREATE TABLE auditoria (usuario_email text, tenant_id uuid, accion text, recurso text, descripcion text, datos_nuevos jsonb, exitoso boolean);
    CREATE TABLE comprobantes (clave_acceso text, secuencial text, emisor_razon_social text, estado text, updated_at timestamptz,
      tenant_id uuid, emisor_ruc text, receptor_identificacion text);
    CREATE TABLE scraping_jobs (id int PRIMARY KEY, tenant_id uuid, ruc text, mes text, anio text, status text, action_type text,
      created_at timestamptz DEFAULT NOW(), updated_at timestamptz DEFAULT NOW());
    CREATE TABLE notificaciones (id uuid PRIMARY KEY, tenant_id uuid, ruc text, dedupe_key text, type text, title text, body text,
      channel text, unread boolean, action_label text, action_href text, event_at timestamptz, delivered_at timestamptz,
      created_at timestamptz, updated_at timestamptz, UNIQUE (tenant_id, dedupe_key));`);
}, 60_000);
afterAll(() => state.pg.close());

beforeEach(async () => {
  enviados.length = 0;
  averia = null;
  creaciones = [];
  gruposWaha = [
    { JID: '120363000000000002@g.us', Name: 'Contabilidad', IsAnnounce: false, IsParent: false, Participants: [yo(false)] },
    { JID: '120363000000000003@g.us', Name: 'Avisos oficiales', IsAnnounce: true, IsParent: false, Participants: [yo(false)] },
    { JID: '120363000000000004@g.us', Name: 'anuncios internos', IsAnnounce: true, IsParent: false, Participants: [yo(true)] },
    { JID: '120363000000000005@g.us', Name: 'Comunidad', IsAnnounce: true, IsParent: true, Participants: [yo(true)] },
  ];
  canalesWaha = [
    { id: '120363000000000010@newsletter', name: 'Novedades SRI', role: 'OWNER' },
    { id: '120363000000000011@newsletter', name: 'Canal ajeno', role: 'SUBSCRIBER' },
  ];
  sesiones.clear();
  sesiones.set(S(E1), { status: 'WORKING', me: { id: '593987654321@c.us' } });
  sesiones.set(S(E3), { status: 'WORKING', me: { id: '593911111111@c.us' } });
  vi.stubGlobal('fetch', waha);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  state.plan = 'emprendedor';
  state.user = { sub: ANA, rol: 'ADMIN', tenantId: T1, email: 'a@x.ec' };
  await state.pg.exec(`TRUNCATE emisores, usuarios, tenants, cuentas, cuenta_consumos_ati, auditoria, notificaciones, scraping_jobs;
    INSERT INTO cuentas VALUES ('${CUENTA}', 'ati-negocio');
    INSERT INTO tenants VALUES ('${T1}', '${CUENTA}', '${RUC}'), ('${T2}', NULL, '${RUC}');
    INSERT INTO emisores (id, tenant_id, ruc, whatsapp_numero, whatsapp_estado, created_at) VALUES
      ('${E1}', '${T1}', '${RUC}', '+593987654321', 'CONECTADO', '2026-02-01'),
      ('${E2}', '${T1}', '${RUC_B}', NULL, 'DESCONECTADO', '2026-01-01'),
      ('${E3}', '${T2}', '${RUC}', '+593911111111', 'CONECTADO', '2026-01-01');
    INSERT INTO usuarios (id, tenant_id, email, nombre, rol, ruc) VALUES
      ('${ANA}', '${T1}', 'a@x.ec', 'Ana', 'ADMIN', NULL), ('${LUIS}', '${T1}', 'l@x.ec', 'Luis', 'USER', '${RUC}');`);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('envío por WhatsApp', () => {
  it('confirma el envío y lo audita', async () => {
    expect(await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba')).toEqual({ sent: true });
    expect(enviados).toEqual([{ session: S(E1), chatId: '593987654321@c.us', text: 'hola' }]);
    expect(await uno('SELECT exitoso FROM auditoria')).toEqual({ exitoso: true });
  });

  it('devuelve el cupo si WAHA falla y lo conserva si el mensaje sale', async () => {
    state.plan = 'ati-negocio';
    averia = (_m, ruta) => ruta === '/api/sendText' ? new Response('', { status: 500 }) : undefined;
    expect(await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba')).toMatchObject({ motivo: 'servicio' });
    expect(await uno('SELECT COUNT(*)::int AS n FROM cuenta_consumos_ati')).toEqual({ n: 0 });
    averia = null;
    await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba');
    expect(await uno('SELECT COUNT(*)::int AS n FROM cuenta_consumos_ati')).toEqual({ n: 1 });
  });

  it('respeta el interruptor general y cada preferencia', async () => {
    await state.pg.exec('UPDATE emisores SET whatsapp_notif_documentos = false');
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'descargas')).toMatchObject({ motivo: 'preferencia' });
    await state.pg.exec('UPDATE emisores SET notif_generacion = false');
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'prueba')).toMatchObject({ motivo: 'canal-apagado' });
    expect(enviados).toHaveLength(0);
  });

  it('avisa las descargas del SRI, no otros trabajos', async () => {
    await state.pg.exec(`INSERT INTO scraping_jobs (id, tenant_id, ruc, mes, anio, action_type) VALUES
      (1, '${T1}', '${RUC}', '12', '2026', 'DOWNLOAD_RECEIVED'), (2, '${T1}', '${RUC}', '12', '2026', 'SCRAPE_ATS')`);
    await avisarDescargaSri(1, true);
    await avisarDescargaSri(2, true);
    expect(enviados.map((e) => e.text)).toEqual([expect.stringContaining('12/2026')]);
  });
});

describe('alertas de riesgo', () => {
  it('dos cargas simultáneas envían una sola vez', async () => {
    await sincronizar({ fechaDesde: '2026-01-01', fechaHasta: '2026-01-31' });
    await Promise.all([sincronizar(), sincronizar()]);
    await sincronizar();
    expect(enviados).toHaveLength(1);
  });

  it('un período pasado no envía mensajes', async () => {
    const { notifications } = await sincronizar({ fechaDesde: '2026-01-01', fechaHasta: '2026-01-31' });
    expect(notifications.some((n) => n.type === 'alerta' && n.channel === 'App')).toBe(true);
    expect(enviados).toHaveLength(0);
  });

  it('reintenta tras un fallo, pero no en cada carga', async () => {
    averia = () => new Response('', { status: 503 });
    await sincronizar();
    expect(await uno(`SELECT delivered_at FROM notificaciones WHERE channel = 'WhatsApp'`)).toEqual({ delivered_at: null });
    averia = null;
    await sincronizar();
    expect(enviados).toHaveLength(0);
    const ahora = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 11 * 60_000);
    await sincronizar();
    expect(enviados).toHaveLength(1);
  });
});

describe('vinculación por QR con WAHA', () => {
  const fila = (id: string) => uno('SELECT whatsapp_estado AS e, whatsapp_numero AS n, notif_generacion AS c FROM emisores WHERE id = $1', [id]);
  const estado = async (ruc = RUC) => (await estadoWa(new Request('http://x/api', { headers: { 'x-selected-ruc': ruc } }))).json();

  it('crea una sesión propia, muestra su QR y conecta al escanearlo', async () => {
    await state.pg.query('UPDATE emisores SET notif_generacion = false WHERE id = $1', [E2]);
    expect(await (await conectar(pedir({}, RUC_B))).json()).toMatchObject({ estado: 'VINCULANDO' });
    expect(creaciones).toEqual([expect.objectContaining({ name: S(E2), start: true })]);
    expect(await estado(RUC_B)).toMatchObject({ whatsappEstado: 'VINCULANDO', qr: null });

    sesiones.set(S(E2), { status: 'SCAN_QR_CODE', me: null });
    expect(await estado(RUC_B)).toMatchObject({ whatsappEstado: 'VINCULANDO', qr: `data:image/png;base64,QR-${S(E2)}` });

    sesiones.set(S(E2), { status: 'WORKING', me: { id: '593912345678@c.us' } });
    expect(await estado(RUC_B)).toMatchObject({ whatsappEstado: 'CONECTADO', whatsappNumero: '+593912345678', qr: null, canalActivo: true });
    expect(await fila(E1)).toMatchObject({ e: 'CONECTADO', n: '+593987654321' });
  });

  it('reutiliza la sesión en curso y rehace la fallida', async () => {
    await conectar(pedir({}, RUC_B));
    await conectar(pedir({}, RUC_B));
    expect(creaciones).toHaveLength(1);
    sesiones.set(S(E2), { status: 'FAILED', me: null });
    expect(await estado(RUC_B)).toMatchObject({ whatsappEstado: 'DESCONECTADO' });
    await conectar(pedir({}, RUC_B));
    expect(creaciones).toHaveLength(2);
  });

  it('envía si el cliente escaneó y cerró la página', async () => {
    await state.pg.query('UPDATE emisores SET notif_generacion = false WHERE id = $1', [E2]);
    await conectar(pedir({}, RUC_B));
    sesiones.set(S(E2), { status: 'WORKING', me: { id: '593912345678@c.us' } });
    expect(await sendWhatsAppAlert(T1, RUC_B, 'hola', 'descargas')).toEqual({ sent: true });
    expect(enviados[0]).toMatchObject({ session: S(E2), chatId: '593912345678@c.us' });
  });

  it('no vuelve a encender el canal que el usuario apagó', async () => {
    await state.pg.query('UPDATE emisores SET notif_generacion = false WHERE id = $1', [E1]);
    expect(await estado()).toMatchObject({ whatsappEstado: 'CONECTADO', canalActivo: false });
  });

  it('una caída de WAHA no desvincula; una sesión inexistente sí', async () => {
    averia = () => new Response('', { status: 401 });
    expect(await estado()).toMatchObject({ whatsappEstado: 'CONECTADO', servicioDisponible: false });
    averia = null;
    sesiones.delete(S(E1));
    expect(await estado()).toMatchObject({ whatsappEstado: 'DESCONECTADO', whatsappNumero: null });
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'prueba')).toMatchObject({ motivo: 'sin-vincular' });
  });

  it('levanta la sesión vinculada que WAHA dejó detenida', async () => {
    sesiones.get(S(E1))!.status = 'STOPPED';
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'prueba')).toMatchObject({ motivo: 'servicio' });
    expect(sesiones.get(S(E1))!.status).toBe('STARTING');
    expect(await fila(E1)).toMatchObject({ e: 'CONECTADO' });
  });

  it('desvincula solo cuando WAHA lo confirma', async () => {
    averia = (metodo) => metodo === 'DELETE' ? new Response('', { status: 500 }) : undefined;
    expect((await desconectar(pedir({}))).status).toBe(502);
    expect(await fila(E1)).toMatchObject({ e: 'CONECTADO' });
    averia = null;
    expect((await desconectar(pedir({}))).status).toBe(200);
    expect(await fila(E1)).toMatchObject({ e: 'DESCONECTADO', n: null });
    expect([...sesiones.keys()]).toEqual([S(E3)]);
  });

  it('quitar la empresa cierra su WhatsApp y el plan Básico no puede vincular', async () => {
    await state.pg.exec('ALTER TABLE tenants ADD COLUMN IF NOT EXISTS updated_at timestamptz');
    expect((await desvincularSri(pedir({ ruc: RUC }))).status).toBe(200);
    expect(sesiones.has(S(E1))).toBe(false);
    state.user = { ...state.user, planCodigo: 'ati-basico' };
    expect((await conectar(pedir({}, RUC_B))).status).toBe(403);
    expect(creaciones).toHaveLength(0);
  });
});

describe('número que recibe los avisos', () => {
  const guardar = (body: unknown) => preferencias(pedir(body, RUC, 'PUT'));
  const destino = (id = E1) => uno('SELECT whatsapp_destino AS d FROM emisores WHERE id = $1', [id]);

  it('envía al destino desde la sesión de la empresa, lo audita y vuelve al chat propio al borrarlo', async () => {
    expect(await (await guardar({ destino: '099 123 4567' })).json()).toMatchObject({ destino: '+593991234567' });
    expect(await destino(E3)).toEqual({ d: null });
    await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba');
    expect(enviados).toEqual([{ session: S(E1), chatId: '593991234567@c.us', text: 'hola' }]);
    expect(await uno(`SELECT datos_nuevos->>'recipient' AS r, descripcion AS d FROM auditoria`))
      .toEqual({ r: '+593991234567', d: expect.stringContaining('+593991234567') });

    averia = () => new Response('', { status: 503 });
    expect((await guardar({ destino: '' })).status).toBe(200);
    averia = null;
    await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba');
    expect(enviados[1].chatId).toBe('593987654321@c.us');
  });

  it('guardar el número no cambia las preferencias, ni al revés', async () => {
    const prefs = () => uno('SELECT whatsapp_notif_documentos AS d, whatsapp_notif_generacion AS g, whatsapp_destino AS n FROM emisores WHERE id = $1', [E1]);
    await guardar({ destino: '0991234567' });
    expect(await prefs()).toEqual({ d: true, g: true, n: '+593991234567' });
    await guardar({ notifDocumentos: false, notifGeneracion: true });
    expect(await prefs()).toEqual({ d: false, g: true, n: '+593991234567' });
  });

  it('rechaza números inválidos, sin WhatsApp o el propio, y no guarda sin comprobar', async () => {
    for (const malo of ['123', 'abc', 991234567, '0900000000', '0987654321']) {
      expect((await guardar({ destino: malo })).status, String(malo)).toBe(400);
    }
    averia = (_m, ruta) => ruta.endsWith('/check-exists') ? new Response('', { status: 500 }) : undefined;
    expect((await guardar({ destino: '0991234567' })).status).toBe(502);
    averia = null;
    expect((await preferencias(pedir({ destino: '0991234567' }, RUC_B, 'PUT'))).status).toBe(400);
    expect(await destino()).toEqual({ d: null });
  });

  it('desvincular borra el destino', async () => {
    await guardar({ destino: '0991234567' });
    expect((await desconectar(pedir({}))).status).toBe(200);
    expect(await destino()).toEqual({ d: null });
  });

  it.each([
    ['0991234567', '593991234567'], ['991234567', '593991234567'], ['593991234567', '593991234567'],
    ['+593 099-123-4567', '593991234567'], ['+57 300 123 4567', '573001234567'],
    ['3001234567', null], ['+59399123456', null], ['+', null], ['', null],
  ])('normaliza %s', (entrada, salida) => expect(normalizarDestino(entrada)).toBe(salida));
});

describe('grupos y canales que reciben los avisos', () => {
  const guardar = (body: unknown) => preferencias(pedir(body, RUC, 'PUT'));
  const listar = (ruc = RUC) => destinosWa(new Request('http://x/api', { headers: { 'x-selected-ruc': ruc } }));
  const GRUPO = '120363000000000002@g.us', CANAL = '120363000000000010@newsletter';

  it('lista solo donde el número vinculado puede escribir, ordenado por nombre', async () => {
    expect(await (await listar()).json()).toEqual({
      success: true,
      grupos: [{ id: '120363000000000004@g.us', nombre: 'anuncios internos' }, { id: GRUPO, nombre: 'Contabilidad' }],
      canales: [{ id: CANAL, nombre: 'Novedades SRI' }],
    });
  });

  it('un motor sin canales no impide elegir grupo; WAHA caído o sin vincular sí avisa', async () => {
    averia = (_m, ruta) => ruta.endsWith('/channels') ? new Response('', { status: 501 }) : undefined;
    expect(await (await listar()).json()).toMatchObject({ grupos: expect.any(Array), canales: [] });
    averia = (_m, ruta) => ruta.endsWith('/groups') ? new Response('', { status: 500 }) : undefined;
    expect((await listar()).status).toBe(502);
    averia = null;
    expect((await listar(RUC_B)).status).toBe(409);
  });

  it('publica en el grupo elegido, lo audita con su nombre y lo muestra en el estado', async () => {
    expect(await (await guardar({ destino: { tipo: 'grupo', id: GRUPO } })).json())
      .toMatchObject({ destino: GRUPO, destinoNombre: 'Contabilidad', destinoTipo: 'grupo' });
    await sendWhatsAppAlert(T1, RUC, 'hola', 'prueba');
    expect(enviados).toEqual([{ session: S(E1), chatId: GRUPO, text: 'hola' }]);
    expect(await uno(`SELECT datos_nuevos->>'recipientType' AS t, descripcion AS d FROM auditoria`))
      .toEqual({ t: 'grupo', d: expect.stringContaining('Contabilidad') });
    expect(await (await estadoWa(pedir(undefined, RUC, 'GET'))).json())
      .toMatchObject({ whatsappDestino: GRUPO, whatsappDestinoNombre: 'Contabilidad', whatsappDestinoTipo: 'grupo' });

    await guardar({ destino: { tipo: 'canal', id: CANAL } });
    await sendWhatsAppAlert(T1, RUC, 'canal', 'prueba');
    expect(enviados[1].chatId).toBe(CANAL);

    // Volver a un número borra el nombre del grupo o canal.
    await guardar({ destino: '0991234567' });
    expect(await uno('SELECT whatsapp_destino AS d, whatsapp_destino_nombre AS n FROM emisores WHERE id = $1', [E1]))
      .toEqual({ d: '+593991234567', n: null });
  });

  it('rechaza grupos ajenos, de solo administradores, comunidades, canales sin permiso y tipos cruzados', async () => {
    for (const malo of [
      { tipo: 'grupo', id: '120363000000000003@g.us' }, { tipo: 'grupo', id: '120363000000000005@g.us' },
      { tipo: 'grupo', id: '999@g.us' }, { tipo: 'canal', id: '120363000000000011@newsletter' },
      { tipo: 'canal', id: GRUPO }, { tipo: 'otro', id: GRUPO }, { tipo: 'grupo' },
    ]) {
      expect((await guardar({ destino: malo })).status, JSON.stringify(malo)).toBe(400);
    }
    expect((await preferencias(pedir({ destino: { tipo: 'grupo', id: GRUPO } }, RUC_B, 'PUT'))).status).toBe(400);
    expect(await uno('SELECT whatsapp_destino AS d FROM emisores WHERE id = $1', [E1])).toEqual({ d: null });
  });

  it('desvincular borra el grupo y su nombre', async () => {
    await guardar({ destino: { tipo: 'grupo', id: GRUPO } });
    expect((await desconectar(pedir({}))).status).toBe(200);
    expect(await uno('SELECT whatsapp_destino AS d, whatsapp_destino_nombre AS n FROM emisores WHERE id = $1', [E1]))
      .toEqual({ d: null, n: null });
  });
});

describe('avisos por plan y límite diario', () => {
  const guardar = (body: unknown) => preferencias(pedir(body, RUC, 'PUT'));
  const estado = async () => (await estadoWa(pedir(undefined, RUC, 'GET'))).json();
  /** Consumos de WhatsApp de hoy ya registrados para la cuenta (por la empresa E1 si se indica). */
  const consumidosHoy = (n: number, emisor: string | null = null) => state.pg.query(
    `INSERT INTO cuenta_consumos_ati (cuenta_id, concepto, clave, mes, dia, emisor_id)
     SELECT $1, 'whatsapp', 'previo-' || g, date_trunc('month', NOW() AT TIME ZONE 'America/Guayaquil')::date,
            (NOW() AT TIME ZONE 'America/Guayaquil')::date, $2::uuid FROM generate_series(1, $3::int) g`,
    [CUENTA, emisor, n]);

  beforeEach(() => { state.plan = 'ati-negocio'; });

  it('envía solo los avisos que incluye el plan', async () => {
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'riesgo')).toMatchObject({ motivo: 'plan', detalle: expect.stringContaining('ATI Total') });
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma')).toEqual({ sent: true });
    state.plan = 'ati-total';
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'riesgo')).toEqual({ sent: true });
    // Comprobantes autorizados no llega por defecto: hay que activarlo.
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'autorizados')).toMatchObject({ motivo: 'preferencia' });
  });

  it('respeta el tope diario del plan para toda la cuenta', async () => {
    await consumidosHoy(10);
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma'))
      .toMatchObject({ motivo: 'cupo', detalle: expect.stringContaining('10 notificaciones por WhatsApp al día de tu plan') });
    // Los de otros días no cuentan.
    await state.pg.exec(`UPDATE cuenta_consumos_ati SET dia = dia - 1`);
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma')).toEqual({ sent: true });
  });

  it('respeta el límite propio de la empresa y lo libera si el envío falla', async () => {
    await state.pg.exec(`UPDATE emisores SET whatsapp_limite_diario = 2 WHERE id = '${E1}'`);
    await consumidosHoy(1, E1);
    await consumidosHoy(3);  // de otra empresa de la cuenta: no cuentan para el límite propio
    averia = (_m, ruta) => ruta === '/api/sendText' ? new Response('', { status: 500 }) : undefined;
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma')).toMatchObject({ motivo: 'servicio' });
    averia = null;
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma')).toEqual({ sent: true });
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'firma'))
      .toMatchObject({ motivo: 'cupo', detalle: expect.stringContaining('2 notificaciones por WhatsApp al día que fijaste') });
    expect(enviados).toHaveLength(1);
  });

  it('guarda los avisos elegidos y el límite, validados contra el plan', async () => {
    expect((await guardar({ avisos: ['firma', 'riesgo'] })).status).toBe(400);
    expect((await guardar({ avisos: ['inventado'] })).status).toBe(400);
    expect((await guardar({ limiteDiario: 11 })).status).toBe(400);
    expect((await guardar({ limiteDiario: 2.5 })).status).toBe(400);
    expect((await guardar({ avisos: ['firma'], limiteDiario: 11 })).status).toBe(400);
    expect(await uno('SELECT whatsapp_avisos AS a, whatsapp_limite_diario AS l FROM emisores WHERE id = $1', [E1])).toEqual({ a: null, l: null });

    expect(await (await guardar({ avisos: ['firma', 'firma'], limiteDiario: 5 })).json()).toMatchObject({ avisos: ['firma'], limiteDiario: 5 });
    expect(await uno('SELECT whatsapp_avisos AS a, whatsapp_limite_diario AS l, whatsapp_notif_documentos AS d FROM emisores WHERE id = $1', [E1]))
      .toEqual({ a: 'firma', l: 5, d: false });
    expect(await sendWhatsAppAlert(T1, RUC, 'x', 'descargas')).toMatchObject({ motivo: 'preferencia' });

    const res = await estado();
    expect(res).toMatchObject({ limiteDiario: 5, topeDiario: 10, cupoMensual: 100, uso: { empresaHoy: 0, cuentaHoy: 0, cuentaMes: 0 } });
    expect(res.avisos.find((a: { codigo: string }) => a.codigo === 'firma')).toMatchObject({ incluido: true, activo: true });
    expect(res.avisos.find((a: { codigo: string }) => a.codigo === 'riesgo')).toMatchObject({ incluido: false, activo: false, disponibleEn: 'ATI Total' });

    // El interruptor anterior de descargas también actualiza la lista elegida.
    await guardar({ notifDocumentos: true });
    expect(await uno('SELECT whatsapp_avisos AS a FROM emisores WHERE id = $1', [E1])).toEqual({ a: 'firma,descargas' });
    expect((await guardar({ limiteDiario: null })).status).toBe(200);
    expect(await uno('SELECT whatsapp_limite_diario AS l FROM emisores WHERE id = $1', [E1])).toEqual({ l: null });
  });

  it('el cron avisa a las empresas vinculadas sin que nadie abra la app, una sola vez', async () => {
    const cron = (clave: string) => cronNotificaciones(new Request('http://x/api/cron', { headers: { authorization: `Bearer ${clave}` } }));
    expect((await cron('otra')).status).toBe(401);
    // Plan fuera de la línea ATI: todos los avisos y sin cupo, para no depender de la cuenta de T2.
    state.plan = 'emprendedor';
    expect(await (await cron('secreto-cron')).json()).toEqual({ success: true, revisadas: 2, fallidas: 0 });
    await cron('secreto-cron');
    // Riesgo alto de cada empresa vinculada (E1 y E3), una vez cada una.
    expect(enviados.map((e) => e.session).sort()).toEqual([S(E1), S(E3)].sort());
  });

  it('el motor no crea ni envía avisos que el plan no incluye', async () => {
    const conPlan = (plan: string) => syncAndListNotifications(RUC, T1,
      { notif_documentos: true, notif_generacion: true, notif_email: false, plan_codigo: plan });
    await conPlan('ati-negocio');
    expect(await uno(`SELECT COUNT(*)::int AS n FROM notificaciones WHERE channel = 'WhatsApp'`)).toEqual({ n: 0 });
    expect(enviados).toHaveLength(0);
    state.plan = 'ati-total';
    await conPlan('ati-total');
    expect(enviados.map((e) => e.text)).toEqual([expect.stringContaining('riesgo alto')]);
  });
});

describe('configuración y usuarios', () => {
  it('guarda solo el canal enviado y solo en la empresa propia seleccionada', async () => {
    await guardarConfig(pedir({ notifGeneracion: false }, RUC, 'PUT'));
    const fila = (id: string) => uno('SELECT notif_generacion AS w, notif_documentos AS a FROM emisores WHERE id = $1', [id]);
    expect(await fila(E1)).toEqual({ w: false, a: true });
    expect(await fila(E2)).toEqual({ w: true, a: true });
    expect(await fila(E3)).toEqual({ w: true, a: true });
  });

  it('un ADMIN no saca usuarios de su empresa ni crea superadministradores', async () => {
    expect((await editarUsuario(pedir({ tenantId: T2, nombre: 'Luis B' }, RUC, 'PUT'), con(LUIS))).status).toBe(200);
    expect(await uno('SELECT tenant_id AS t, nombre FROM usuarios WHERE id = $1', [LUIS])).toEqual({ t: T1, nombre: 'Luis B' });
    expect((await editarUsuario(pedir({ rol: 'superadmin' }, RUC, 'PUT'), con(ANA))).status).toBe(403);
    expect((await editarUsuario(pedir({ ruc: '0102030405001' }, RUC, 'PUT'), con(LUIS))).status).toBe(400);
    expect((await crearUsuario(pedir({ email: 'n@x.ec', nombre: 'N', password: 'secreta', tenantId: T2 }))).status).toBe(201);
    expect(await uno(`SELECT tenant_id AS t FROM usuarios WHERE email = 'n@x.ec'`)).toEqual({ t: T1 });
  });

  it('valida el RUC del cliente y protege a los administradores', async () => {
    expect((await editarCliente(pedir({ ruc: '0102030405001' }, RUC, 'PUT'), con(LUIS))).status).toBe(400);
    expect((await borrarCliente(pedir({}), con(ANA))).status).toBe(400);
    state.user = { ...state.user, sub: LUIS };
    expect((await borrarCliente(pedir({}), con(ANA))).status).toBe(403);
  });

  it('el pool de proxies es solo de SUPERADMIN', async () => {
    expect((await verProxies(new Request('http://x/api'))).status).toBe(403);
  });
});
