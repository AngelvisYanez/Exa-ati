import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ sinModulo: false, comprobante: null as { nombre: string } | null, params: [] as unknown[], limite: true }));
vi.mock('@/services/sri-api/db', () => ({ db: { queryOne: async (_: string, params: unknown[]) => { m.params = params; return m.comprobante; } } }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => ({ sub: 'ana', tenantId: 'empresa-1', rol: 'USER' }), requireTenantId: () => 'empresa-1' }));
vi.mock('@/services/sri-api/rbac', () => ({
  requireModule: async () => { if (m.sinModulo) throw new Error('Acceso denegado al módulo'); },
  forbiddenResponse: (message: string) => Response.json({ message }, { status: 403 }),
}));
vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: async () => '' }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ ok: m.limite }) }));

import { GET as contribuyente } from '@/app/api/sri/contribuyente/route';
import { GET as validar } from '@/app/api/sri/validar/route';
import { moduleFromApiPath } from '@/lib/modules-catalog';

const RUC = '1790011674001';
const leer = async (res: Response) => ({ status: res.status, ...(await res.json()) });
const consultar = async (ruc = RUC) => leer(await contribuyente(new Request(`https://ati.test/api/sri/contribuyente?ruc=${ruc}`)));
const revisar = async (q: string) => leer(await validar(new Request(`https://ati.test/api/sri/validar?${q}`)));

let sri: { lista: unknown; locales: unknown }, llamadas: string[];
beforeEach(() => {
  Object.assign(m, { sinModulo: false, comprobante: null, params: [], limite: true });
  llamadas = [];
  sri = {
    lista: [{ numeroRuc: RUC, razonSocial: ' EMPRESA UNO S.A. ', estadoContribuyenteRuc: 'ACTIVO', categoria: null }],
    locales: [{ matriz: 'NO', direccionCompleta: 'SUCURSAL', estado: 'ABIERTO' }, { matriz: 'SI', nombreFantasiaComercial: 'UNO', direccionCompleta: 'QUITO / AMAZONAS', estado: 'ABIERTO' }],
  };
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async (url: string) => {
    llamadas.push(url);
    const cuerpo = url.includes('Establecimiento') ? sri.locales : sri.lista;
    if (cuerpo instanceof Error) throw cuerpo;
    return cuerpo instanceof Response ? cuerpo.clone() : Response.json(cuerpo);
  });
});

describe('/api/sri/contribuyente', () => {
  it('devuelve la razón social y los datos de la matriz', async () => {
    expect(await consultar()).toEqual({ status: 200, ruc: RUC, razonSocial: 'EMPRESA UNO S.A.', nombreComercial: 'UNO', direccion: 'QUITO / AMAZONAS', estado: 'ACTIVO', fuente: 'SRI' });
    expect(llamadas.every((u) => u.startsWith('https://srienlinea.sri.gob.ec/') && u.endsWith(RUC))).toBe(true);
  });
  it('sin establecimientos sigue sirviendo', async () => {
    sri.locales = new Error('timeout');
    expect(await consultar()).toMatchObject({ status: 200, razonSocial: 'EMPRESA UNO S.A.', direccion: '' });
  });
  it('404 si el SRI no lo tiene, aunque figure en comprobantes', async () => {
    m.comprobante = { nombre: 'OTRA' };
    sri.lista = [];
    expect(await consultar()).toMatchObject({ status: 404 });
  });
  it.each([
    ['no responde', new Error('timeout')],
    ['devuelve una página', new Response('<html>')],
    ['da error', new Response('', { status: 500 })],
    ['cambia el formato', { datos: [] }],
    ['contesta otro RUC', [{ numeroRuc: '1790000000001', razonSocial: 'AJENA' }]],
  ])('si el SRI %s, 503 sin inventar; con comprobantes propios usa su nombre', async (_, lista) => {
    sri.lista = lista;
    expect(await consultar()).toMatchObject({ status: 503 });
    m.comprobante = { nombre: 'PROVEEDOR CONOCIDO' };
    expect(await consultar()).toMatchObject({ status: 200, razonSocial: 'PROVEEDOR CONOCIDO', estado: '', fuente: 'COMPROBANTES' });
    expect(m.params).toContain('empresa-1');
  });
  it('no consulta con un RUC mal escrito, sin permiso o pasado el límite', async () => {
    expect(await consultar('123')).toMatchObject({ status: 400 });
    expect(await consultar('1790011674001%26x%3D1')).toMatchObject({ status: 400 });
    m.limite = false; expect(await consultar()).toMatchObject({ status: 429 });
    m.sinModulo = true; expect(await consultar()).toMatchObject({ status: 403 });
    expect(llamadas).toEqual([]);
  });
});

describe('/api/sri/validar', () => {
  it('acepta cédula, RUC, RUC público y consumidor final, y deduce el tipo', async () => {
    for (const q of ['identificacion=1710034065&tipo=05', 'identificacion=1710034065', 'identificacion=1710034065001', 'identificacion=1760013210001&tipo=04', 'identificacion=9999999999999']) {
      const r = await revisar(q);
      expect(r).toEqual({ status: 200, valido: true, mensaje: 'Identificación válida' });
    }
  });
  it('el formato malo es inválido; el dígito que no cuadra solo avisa', async () => {
    expect(await revisar('identificacion=123&tipo=04')).toMatchObject({ valido: false, mensaje: expect.stringContaining('13 dígitos') });
    expect(await revisar('identificacion=1710034066&tipo=05')).toMatchObject({ valido: true, advertencia: expect.stringMatching(/verificador/i) });
    expect(await revisar('')).toMatchObject({ valido: false });
    expect(llamadas).toEqual([]);
  });
  it('pide el módulo de contactos', async () => {
    m.sinModulo = true;
    expect(await revisar('identificacion=1710034065')).toMatchObject({ status: 403 });
    expect(moduleFromApiPath('/api/sri/validar')).toBe('contactos');
    expect(moduleFromApiPath('/api/sri/contribuyente')).toBe('contactos');
    expect(moduleFromApiPath('/api/sri/validar-xsd')).toBeNull();
  });
});
