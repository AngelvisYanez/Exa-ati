import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x';
  process.env.NEXT_PUBLIC_APP_URL = 'https://ati.test';
  process.env.BENDO_CLIENT_ID = 'plataforma';
  process.env.BENDO_CLIENT_SECRET = 'secreto';
  process.env.BENDO_WEBHOOK_SECRET = 'w'.repeat(48);
  process.env.BENDO_POINT_OF_SALE = 'pos';
  process.env.BENDO_ENV = 'staging';
  return {
    pg: undefined as unknown as { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown> },
    correos: [] as { to: string; vars: Record<string, string> }[],
    smtp: true,
    usuario: { sub: '', rol: 'SUPERADMIN' },
  };
});
vi.mock('@/services/sri-api/db', () => {
  const queryAll = async (sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows;
  return { db: { queryAll, query: async (sql: string, params: unknown[] = []) => state.pg.query(sql, params),
    queryOne: async (sql: string, params: unknown[] = []) => (await queryAll(sql, params))[0] ?? null,
    transaction: (cb: (tx: unknown) => Promise<unknown>) => state.pg.transaction(cb) } };
});
vi.mock('@/services/sri-api/rbac', () => ({ invalidatePlanCache: () => undefined }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => state.usuario }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ ok: true }), clientKey: () => 'x' }));
vi.mock('@/services/email/templates', () => ({
  sendTemplatedEmail: async (correo: (typeof state.correos)[number]) => {
    if (!state.smtp) return { sent: false, skipped: 'SMTP caído' };
    state.correos.push(correo);
    return { sent: true };
  },
}));

import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { POST as pagar } from '@/app/api/billing/bendo/renovar/[token]/route';
import { GET as listarRevision, POST as resolverRevision } from '@/app/api/admin/metodos-pago/pagos-en-revision/route';
import { aprobarPagoPlanUnico, iniciarPagoPlanUnico, verificarPagoBendo } from '@/services/billing/plan-unico';
import { linkRenovacion, pagarRenovacion, verRenovacion } from '@/services/billing/renovacion';
import { processSubscriptionLifecycle } from '@/services/billing/subscription-lifecycle';

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [T1, T2, CUENTA, ANA] = [1, 2, 3, 4].map(uid);
const uno = async <T>(sql: string, params: unknown[] = []) => (await state.pg.query(sql, params)).rows[0] as T;
const pagos = async () => (await state.pg.query('SELECT estado, monto_centavos AS monto, periodo FROM pagos_suscripcion ORDER BY created_at')).rows as { estado: string; monto: number; periodo: string }[];
const vigencia = async () => new Date((await uno<{ v: Date }>('SELECT plan_vigente_hasta AS v FROM cuentas')).v);
/** Deja la cuenta con el plan venciendo en `intervalo` y devuelve el token de su link. */
const preparar = async (intervalo: string, extra = '') => {
  await state.pg.query(`UPDATE cuentas SET plan_vigente_hasta = NOW() + INTERVAL '${intervalo}'${extra}`);
  return linkRenovacion(CUENTA, await vigencia())!.split('/').pop()!;
};

let ordenes: { total: number; payments: unknown[] }[], caido: boolean, espera: Promise<unknown>;
/** Geopagos simulado a nivel de red: pasa por el cliente BENDO real. */
const geopagos = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  if (caido) throw new Error('timeout');
  const url = String(entrada);
  if (url.includes('openid-connect')) return Response.json({ access_token: 't' });
  if (init?.method === 'POST') {
    await espera;
    const total = JSON.parse(String(init.body)).items[0].unit_price;
    const n = ordenes.push({ total, payments: [] });
    return Response.json({ data: { id: `L${n}`, total_amount: total, transaction_data: { checkout_url: `https://bendo.test/L${n}` } } });
  }
  const orden = ordenes[Number(url.split('/L')[1]) - 1];
  return Response.json({ data: { total_amount: orden.total, payments: orden.payments } });
};
const cobrar = (n = 0) => ordenes[n].payments.push({ id: `T${n + 1}`, status: 'APPROVED' });

beforeAll(async () => {
  state.pg = new PGlite() as unknown as typeof state.pg;
  for (const f of ['001_init_postgres', '004_roles_modulos', '005_notificaciones', '006_tenant_plan', '007_planes_suscripcion', '008_payphone_suscripciones', '009_multi_empresa_cuentas', '010_suscripcion_ciclo_vida', '012_metodos_pago_admin', '022_plan_unico', '023_planes_ati', '024_bendo_pagos', '029_pago_en_revision', '029_pago_en_revision_down', '029_pago_en_revision'])
    await (state.pg as unknown as PGlite).exec(readFileSync(`prisma/migrations/${f}.sql`, 'utf8').replace(/^\uFEFF/, ''));
}, 60_000);
afterAll(() => (state.pg as unknown as PGlite).close());
beforeEach(async () => {
  ordenes = []; caido = false; espera = Promise.resolve(); state.correos = []; state.smtp = true; state.usuario = { sub: ANA, rol: 'SUPERADMIN' };
  vi.stubGlobal('fetch', geopagos);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await (state.pg as unknown as PGlite).exec(`TRUNCATE tenants, cuentas, usuarios, notificaciones, pagos_suscripcion CASCADE;
    INSERT INTO cuentas (id, nombre, plan_codigo, plan_periodo, plan_estado, plan_origen, owner_usuario_id) VALUES ('${CUENTA}','Tienda Uno','ati-negocio','mensual','activo','bendo','${ANA}');
    INSERT INTO tenants (id, nombre, cuenta_id, created_at, updated_at) VALUES ('${T1}','Uno','${CUENTA}',NOW() - INTERVAL '1 day',NOW()), ('${T2}','Dos','${CUENTA}',NOW(),NOW());
    INSERT INTO usuarios (id, tenant_id, email, password_hash, updated_at) VALUES ('${ANA}','${T1}','ana@example.test','x',NOW());`);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('aviso con link de renovación', () => {
  it.each([7, 3, 1])('a %i días envía un solo correo por cuenta y no lo repite', async (dias) => {
    await preparar(`${dias} days`);
    expect((await processSubscriptionLifecycle()).emails).toBe(1);
    expect((await processSubscriptionLifecycle()).emails).toBe(0);
    expect(state.correos).toHaveLength(1);
    expect(state.correos[0].to).toBe('ana@example.test');
    expect(state.correos[0].vars.cuerpo).toContain('$18.29 con IVA');
    expect((await verRenovacion(state.correos[0].vars.link_accion.split('/').pop()!))?.estado).toBe('DISPONIBLE');
  });
  it('si el correo falla, lo reintenta en la siguiente corrida', async () => {
    await preparar('3 days');
    state.smtp = false;
    expect((await processSubscriptionLifecycle()).emails).toBe(0);
    state.smtp = true;
    expect((await processSubscriptionLifecycle()).emails).toBe(1);
  });
  it('en prueba gratis solo lo envía cuando termina', async () => {
    const token = await preparar('3 days', ", plan_origen = 'prueba'");
    expect((await processSubscriptionLifecycle()).emails).toBe(0);
    expect((await verRenovacion(token))?.estado).toBe('EN_PRUEBA');
    await expect(pagarRenovacion(token)).rejects.toThrow('disponible');
    await preparar('-1 hour');
    expect(await processSubscriptionLifecycle()).toMatchObject({ markedVencido: 1, emails: 1 });
    expect((await processSubscriptionLifecycle()).emails).toBe(0);
    expect(state.correos[0].vars.titulo).toBe('Tu prueba gratis terminó');
    expect(await pagarRenovacion(state.correos[0].vars.link_accion.split('/').pop()!)).toBe('https://bendo.test/L1');
  });
  it('sin BENDO avisa dentro de ATI y no envía un link roto', async () => {
    await preparar('3 days');
    vi.stubEnv('BENDO_CLIENT_ID', '');
    expect(await processSubscriptionLifecycle()).toMatchObject({ notifications: 2, emails: 0 });
    vi.unstubAllEnvs();
  });
});

describe('sin PayPhone', () => {
  it('las cuentas antiguas que pagaron con él siguen venciendo, y las manuales no', async () => {
    for (const [origen, vencidas] of [['manual', 0], ['payphone', 1]] as const) {
      await preparar('-1 hour', `, plan_codigo = 'emprendedor', plan_origen = '${origen}'`);
      expect((await processSubscriptionLifecycle()).markedVencido).toBe(vencidas);
    }
    expect((await uno<{ e: string }>('SELECT plan_estado AS e FROM cuentas')).e).toBe('vencido');
  });
  it('sin referencia bancaria cobra con BENDO, y si no está configurado no deja un pago abierto', async () => {
    const pago = { cuentaId: CUENTA, usuarioId: ANA, planCodigo: 'ati-negocio', periodo: 'mensual' as const };
    vi.stubEnv('BENDO_CLIENT_ID', '');
    await expect(iniciarPagoPlanUnico(pago)).rejects.toThrow('no está disponible');
    expect(await pagos()).toEqual([]);
    vi.unstubAllEnvs();
    expect(await iniciarPagoPlanUnico(pago)).toMatchObject({ paymentUrl: 'https://bendo.test/L1' });
  });
});

describe('pagos en revisión', () => {
  const resolver = async (id: string, activar: boolean) => (await resolverRevision(new Request('https://ati.test/x', { method: 'POST', body: JSON.stringify({ id, activar }) }))).status;
  const lista = async () => (await (await listarRevision(new Request('https://ati.test/x'))).json()).data as Record<string, unknown>[];
  const dejarEnRevision = async () => {
    const token = await preparar('3 days');
    await pagarRenovacion(token); ordenes[0].total = 1; cobrar();
    expect((await verRenovacion(token))?.estado).toBe('EN_REVISION');
    return { token, id: (await uno<{ id: string }>('SELECT id FROM pagos_suscripcion')).id, antes: await vigencia() };
  };
  it('activar extiende un solo periodo y registra quién lo hizo', async () => {
    const { token, id, antes } = await dejarEnRevision();
    expect(await lista()).toMatchObject([{ id, cuenta: 'Tienda Uno', esperado: 1829, periodo: 'mensual', adicional: false, transaccion: 'T1', otroPago: false, motivo: 'Importe recibido (1.00) distinto al esperado (18.29)' }]);
    expect(await resolver(id, true)).toBe(200);
    const despues = await vigencia();
    expect((despues.getTime() - antes.getTime()) / 86_400_000).toBeGreaterThanOrEqual(28);
    expect(await resolver(id, true)).toBe(200);
    expect(await vigencia()).toEqual(despues);
    expect(await resolver(id, false)).toBe(409);
    expect(await uno('SELECT estado, revisado_por AS quien, bendo_transaction_id AS tx, monto_centavos AS monto FROM pagos_suscripcion')).toEqual({ estado: 'aprobado', quien: ANA, tx: 'T1', monto: 1829 });
    expect((await verRenovacion(token))?.estado).toBe('RENOVADO');
    expect(await lista()).toEqual([]);
  });
  it('cerrar no extiende, no se puede repetir y el cliente puede volver a pagar', async () => {
    const { token, id, antes } = await dejarEnRevision();
    expect(await resolver(id, false)).toBe(200);
    expect(await resolver(id, false)).toBe(409);
    expect(await resolver(id, true)).toBe(409);
    expect(await vigencia()).toEqual(antes);
    expect(await uno('SELECT estado, revisado_por AS quien FROM pagos_suscripcion')).toEqual({ estado: 'cancelado', quien: ANA });
    expect((await verRenovacion(token))?.estado).toBe('DISPONIBLE');
  });
  it('un aviso de BENDO no aprueba solo lo que está en revisión, ni un revisor lo que sigue abierto', async () => {
    const { id, antes } = await dejarEnRevision();
    ordenes[0].total = 18.29;
    expect(await verificarPagoBendo(id)).toEqual({ estado: 'en_revision' });
    await expect(aprobarPagoPlanUnico(id, { metodo: 'BENDO', transaccion: 'T1' })).rejects.toThrow('pendiente');
    await state.pg.query("UPDATE pagos_suscripcion SET estado = 'preparado'");
    expect(await resolver(id, true)).toBe(409);
    expect(await vigencia()).toEqual(antes);
  });
  it('avisa si después se aprobó otro pago, y solo entra el administrador general', async () => {
    const { id, antes } = await dejarEnRevision();
    await state.pg.query(`INSERT INTO pagos_suscripcion (tenant_id, cuenta_id, plan_codigo, monto_centavos, estado, client_transaction_id, confirmed_at) VALUES ($1,$2,'ati-negocio',1829,'aprobado','otro',NOW() + INTERVAL '1 minute')`, [T1, CUENTA]);
    expect(await lista()).toMatchObject([{ id, otroPago: true }]);
    state.usuario.rol = 'ADMIN';
    expect((await listarRevision(new Request('https://ati.test/x'))).status).toBe(403);
    expect(await resolver(id, true)).toBe(403);
    expect(await vigencia()).toEqual(antes);
  });
});

describe('pago desde el link', () => {
  it('cobra el plan, lo extiende un mes una sola vez y el link deja de cobrar', async () => {
    const token = await preparar('3 days');
    const antes = await vigencia();
    expect(await pagarRenovacion(token)).toBe('https://bendo.test/L1');
    expect(ordenes[0].total).toBe(18.29);
    expect(await verRenovacion(token)).toMatchObject({ estado: 'ABIERTO', total: 1829, periodo: 'mensual' });
    expect(await pagarRenovacion(token)).toBe('https://bendo.test/L1');
    cobrar();
    expect((await verRenovacion(token))?.estado).toBe('RENOVADO');
    expect((await verRenovacion(token))?.estado).toBe('RENOVADO');
    const dias = ((await vigencia()).getTime() - antes.getTime()) / 86_400_000;
    expect(dias).toBeGreaterThanOrEqual(28); expect(dias).toBeLessThanOrEqual(31);
    await expect(pagarRenovacion(token)).rejects.toThrow('disponible');
    expect(await pagos()).toEqual([{ estado: 'aprobado', monto: 1829, periodo: 'mensual' }]);
  });
  it('vencido se reactiva, y el plan anual cobra el año', async () => {
    const token = await preparar('-10 days', ", plan_estado = 'vencido', plan_periodo = 'anual'");
    await pagarRenovacion(token); cobrar();
    expect((await verRenovacion(token))?.estado).toBe('RENOVADO');
    expect(await uno('SELECT plan_estado AS e FROM cuentas')).toEqual({ e: 'activo' });
    expect((await pagos())[0]).toMatchObject({ monto: 18285, periodo: 'anual' });
    expect((await vigencia()).getTime()).toBeGreaterThan(Date.now() + 360 * 86_400_000);
  });
  it('un segundo clic mientras BENDO responde no abre otro pago', async () => {
    const token = await preparar('3 days');
    let soltar = () => {};
    espera = new Promise<void>((listo) => { soltar = listo; });
    const primero = pagarRenovacion(token);
    await vi.waitFor(async () => expect(await pagos()).toHaveLength(1));
    await expect(pagarRenovacion(token)).rejects.toMatchObject({ motivo: 'espera' });
    soltar();
    expect(await primero).toBe('https://bendo.test/L1');
    expect(await pagos()).toHaveLength(1);
  });
  it('un importe distinto queda en revisión y no renueva ni cobra otra vez', async () => {
    const token = await preparar('3 days');
    const antes = await vigencia();
    await pagarRenovacion(token); ordenes[0].total = 1; cobrar();
    expect((await verRenovacion(token))?.estado).toBe('EN_REVISION');
    expect(await vigencia()).toEqual(antes);
    await state.pg.query("UPDATE pagos_suscripcion SET created_at = NOW() - INTERVAL '10 days'");
    expect((await verRenovacion(token))?.estado).toBe('EN_REVISION');
    await expect(pagarRenovacion(token)).rejects.toThrow('disponible');
  });
  it('un pago en revisión no bloquea si después se aprobó otro', async () => {
    const token = await preparar('3 days');
    await pagarRenovacion(token); ordenes[0].total = 1; cobrar();
    await verRenovacion(token);
    await state.pg.query("UPDATE pagos_suscripcion SET created_at = NOW() - INTERVAL '40 days'");
    await state.pg.query(`INSERT INTO pagos_suscripcion (tenant_id, cuenta_id, plan_codigo, monto_centavos, estado, client_transaction_id, confirmed_at) VALUES ($1,$2,'ati-negocio',1829,'aprobado','otro',NOW() - INTERVAL '30 days')`, [T1, CUENTA]);
    expect((await verRenovacion(token))?.estado).toBe('DISPONIBLE');
  });
  it('un link viejo no dice que está renovado si el periodo siguiente también venció', async () => {
    const token = await preparar('-40 days');
    await preparar('-5 days', ", plan_estado = 'vencido'");
    expect((await verRenovacion(token))?.estado).toBe('NO_DISPONIBLE');
  });
  it('rechaza links alterados', async () => {
    const token = await preparar('3 days');
    const [cuenta, vence, firma] = token.split('_');
    for (const malo of [`${cuenta}_${Number(vence) + 1}_${firma}`, `${uid(9)}_${vence}_${firma}`, `${cuenta}_${vence}_${'0'.repeat(64)}`, "'; DROP TABLE"]) expect(await verRenovacion(malo)).toBeNull();
  });
  it('la ruta pública redirige sin revelar errores y no pide sesión', async () => {
    const token = await preparar('3 days');
    const ir = async (t: string) => (await pagar(new Request('https://ati.test/x', { method: 'POST' }), { params: Promise.resolve({ token: t }) })).headers.get('location');
    expect(await ir('malo')).toBe('/renovar/malo?resultado=error');
    caido = true;
    expect(await ir(token)).toBe(`/renovar/${token}?resultado=error`);
    caido = false;
    expect(await ir(token)).toBe('https://bendo.test/L1');
    for (const [ruta, method] of [[`/renovar/${token}`, 'GET'], [`/api/billing/bendo/renovar/${token}`, 'POST']])
      expect(proxy(new NextRequest(`https://ati.test${ruta}`, { method })).headers.get('location')).toBeNull();
  });
});
