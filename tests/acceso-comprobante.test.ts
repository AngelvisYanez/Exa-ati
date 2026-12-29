import fs from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  doc: null as Record<string, unknown> | null,
  queryOne: vi.fn(),
  ride: vi.fn(),
  resolver: vi.fn(),
  ruc: vi.fn(),
}));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => m.user }));
vi.mock('@/services/sri-api/db', () => ({ db: { queryOne: m.queryOne } }));
vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: m.ruc }));
vi.mock('@/services/sri-api/ride-pdf', () => ({ generateRidePdf: m.ride }));
vi.mock('@/services/sri-api/comprobante-xml-resolver', () => ({ resolveComprobanteXml: m.resolver }));

import { GET as pdf } from '@/app/api/sri/comprobantes/[claveAcceso]/pdf/route';
import { GET as xml } from '@/app/api/sri/comprobantes/[claveAcceso]/xml/route';

const CLAVE = '1'.repeat(49);
const MI_RUC = '1790000000001';
const AJENO = { id: 'c', tenant_id: 'otro', receptor_identificacion: '0999999999001', emisor_ruc: '0888888888001', emisor_tenant: 'otro' };

/** Evalúa las condiciones de la consulta contra `m.doc`, como haría la base. */
function consultar(sql: string, params: unknown[] = []) {
  if (!/FROM comprobantes\b/.test(sql) || !m.doc) return null;
  const doc = m.doc;
  let i = 0;
  const comparaciones = [...sql.matchAll(/(\w+) = (?:\?|\$\d+)/g)].map(([, columna]) => ({ columna, valor: params[i++] }));
  if (comparaciones.shift()?.valor !== CLAVE) return null;
  const enEmisores = sql.includes('FROM emisores');
  const cumple = comparaciones.map(({ columna, valor }, n) =>
    valor != null && doc[enEmisores && n === comparaciones.length - 1 ? 'emisor_tenant' : columna] === valor);
  return cumple.length === 0 || cumple.some(Boolean) ? { id: doc.id, tenant_id: doc.tenant_id } : null;
}

let existe: ReturnType<typeof vi.spyOn>;
let leer: ReturnType<typeof vi.spyOn>;

function archivoEnDisco(presente: boolean) {
  existe.mockReturnValue(presente as never);
  leer.mockReturnValue('contenido en disco' as never);
}

beforeEach(() => {
  existe = vi.spyOn(fs, 'existsSync');
  leer = vi.spyOn(fs, 'readFileSync');
  archivoEnDisco(false);
  m.queryOne.mockReset().mockImplementation(async (sql: string, params?: unknown[]) => consultar(sql, params));
  m.ride.mockReset().mockResolvedValue(Buffer.from('generado'));
  m.resolver.mockReset().mockResolvedValue('generado');
  m.ruc.mockReset().mockResolvedValue(MI_RUC);
  m.user = { sub: 'u', rol: 'ADMIN', tenantId: 'mio', planCodigo: undefined };
  m.doc = { ...AJENO };
});
afterEach(() => vi.restoreAllMocks());

describe.each([['pdf', pdf], ['xml', xml]] as const)('acceso a /%s', (_nombre, ruta) => {
  const pedir = async (clave = CLAVE) => {
    const r = await ruta(new Request('http://localhost/x'), { params: Promise.resolve({ claveAcceso: clave }) });
    return { status: r.status, texto: await r.text() };
  };
  const sinLeerNiGenerar = () => {
    for (const f of [existe, leer, m.ride, m.resolver]) expect(f).not.toHaveBeenCalled();
  };

  it('entrega el comprobante propio', async () => {
    m.doc!.tenant_id = 'mio';
    expect(await pedir()).toEqual({ status: 200, texto: 'generado' });
  });

  it('entrega el archivo en disco de un comprobante propio', async () => {
    m.doc!.tenant_id = 'mio';
    archivoEnDisco(true);
    expect(await pedir()).toEqual({ status: 200, texto: 'contenido en disco' });
  });

  it.each([['empresarial', undefined], ['ATI', 'ati-total']])('plan %s: 404 para uno ajeno aunque el archivo esté en disco', async (_plan, planCodigo) => {
    m.user.planCodigo = planCodigo;
    archivoEnDisco(true);
    expect((await pedir()).status).toBe(404);
    sinLeerNiGenerar();
  });

  it('404 si la clave no está registrada aunque el archivo esté en disco', async () => {
    m.doc = null;
    archivoEnDisco(true);
    expect((await pedir()).status).toBe(404);
    sinLeerNiGenerar();
  });

  it.each([['receptor_identificacion', MI_RUC], ['emisor_ruc', MI_RUC], ['emisor_tenant', 'mio']])('fuera de ATI es visible por %s; en ATI no', async (campo, valor) => {
    m.doc![campo] = valor;
    expect((await pedir()).status).toBe(200);
    m.user.planCodigo = 'ati-total';
    expect((await pedir()).status).toBe(404);
  });

  it('sin RUC vinculado decide solo la empresa', async () => {
    m.ruc.mockRejectedValue(new Error('No se encontró un emisor'));
    expect((await pedir()).status).toBe(404);
    m.doc!.tenant_id = 'mio';
    expect((await pedir()).status).toBe(200);
  });

  it('SUPERADMIN ve cualquier comprobante', async () => {
    m.user = { sub: 's', rol: 'SUPERADMIN', tenantId: null };
    expect((await pedir()).status).toBe(200);
  });

  it('404 para un usuario sin empresa', async () => {
    m.user.tenantId = null;
    m.doc!.receptor_identificacion = MI_RUC;
    archivoEnDisco(true);
    expect((await pedir()).status).toBe(404);
    sinLeerNiGenerar();
  });

  it.each(['1'.repeat(48), '1'.repeat(50), `${'1'.repeat(49)}\n`, '../../package'.padEnd(49, '0')])('400 para la clave inválida %j', async (clave) => {
    archivoEnDisco(true);
    expect((await pedir(clave)).status).toBe(400);
    expect(m.queryOne).not.toHaveBeenCalled();
    sinLeerNiGenerar();
  });
});
