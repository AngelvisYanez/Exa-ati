import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/admin/proxies/route';
import { verifyAuth } from '@/services/sri-api/auth-helper';

const pool = vi.hoisted(() => ({
  listAllProxies: vi.fn(),
  countAvailable: vi.fn(),
  countInUse: vi.fn(),
  addProxy: vi.fn(),
  removeProxy: vi.fn(),
  toggleProxy: vi.fn(),
  releaseProxyById: vi.fn(),
  releaseAllProxies: vi.fn(),
  testearProxy: vi.fn(),
  testearTodosLosProxies: vi.fn(),
  discoverProxies: vi.fn(),
}));

vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: vi.fn() }));
vi.mock('@/services/scraping/proxy-assigner', () => pool);
vi.mock('@/services/scraping/proxy-discoverer', () => ({ discoverProxies: pool.discoverProxies }));

const authenticate = vi.mocked(verifyAuth);
const url = 'http://localhost/api/admin/proxies';

function session(rol: string): Awaited<ReturnType<typeof verifyAuth>> {
  return { sub: 'user-1', email: 'user@example.com', rol, tenantId: 'tenant-1' };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe.each([
  ['GET', GET],
  ['POST', POST],
] as const)('%s /api/admin/proxies', (method, handler) => {
  it.each([
    ['sin sesión', new Error('No autorizado: Token ausente o mal formado'), 401, 'No autorizado'],
    ['con sesión inválida', new Error('No autorizado: Token inválido'), 401, 'No autorizado'],
    ['con cookie mal formada', new URIError('URI malformed'), 401, 'No autorizado'],
    ['con acceso denegado', new Error('Acceso denegado: membresía inactiva'), 403, 'Acceso denegado'],
    ['si falla la autenticación', new Error('Error interno de la base'), 500, 'Error interno del servidor'],
  ] as const)('responde %s sin acceder al pool', async (_caso, authError, status, error) => {
    authenticate.mockRejectedValueOnce(authError);
    const request = new Request(url, { method });
    const readBody = vi.spyOn(request, 'json');

    const response = await handler(request);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ success: false, error });
    expect(readBody).not.toHaveBeenCalled();
    for (const operation of Object.values(pool)) expect(operation).not.toHaveBeenCalled();
  });

  it('rechaza a ADMIN aunque la sesión sea válida', async () => {
    authenticate.mockResolvedValueOnce(session('ADMIN'));
    const request = new Request(url, { method });
    const readBody = vi.spyOn(request, 'json');

    const response = await handler(request);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ success: false, error: 'Acceso denegado' });
    expect(readBody).not.toHaveBeenCalled();
    for (const operation of Object.values(pool)) expect(operation).not.toHaveBeenCalled();
  });
});

it('permite a SUPERADMIN consultar el pool y sus estadísticas', async () => {
  authenticate.mockResolvedValueOnce(session('SUPERADMIN'));
  const proxies = [{ id: 1, proxy_host: 'example.com' }];
  pool.listAllProxies.mockResolvedValueOnce(proxies);
  pool.countAvailable.mockResolvedValueOnce(1);
  pool.countInUse.mockResolvedValueOnce(0);

  const response = await GET(new Request(url));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, proxies, stats: { total: 1, available: 1, inUse: 0 } });
});

it('permite a SUPERADMIN ejecutar una acción del pool', async () => {
  authenticate.mockResolvedValueOnce(session('SUPERADMIN'));
  const request = new Request(url, {
    method: 'POST',
    body: JSON.stringify({ action: 'release', proxy_id: 7 }),
  });

  const response = await POST(request);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(pool.releaseProxyById).toHaveBeenCalledExactlyOnceWith(7);
});
