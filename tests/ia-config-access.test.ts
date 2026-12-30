import { beforeEach, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/configuracion/ia/route';
import { POST } from '@/app/api/configuracion/ia/test/route';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { testLlmConnection } from '@/services/sri-api/llm-client';
import { AgentUnavailable, AgentUsageLimit } from '@/services/sri-api/agent-process';
import { claudeAgentConfig } from '@/services/sri-api/claude-agent';
import { codexAgentConfig } from '@/services/sri-api/codex-agent';
import { getTenantLlmConfig, getTenantLlmConfigMasked, saveTenantLlmConfig } from '@/services/sri-api/tenant-llm-config';

vi.mock('@/services/sri-api/auth-helper', async (original) => ({
  ...await original<typeof import('@/services/sri-api/auth-helper')>(),
  verifyAuth: vi.fn(),
}));
vi.mock('@/services/sri-api/llm-client', async (original) => ({
  ...await original<typeof import('@/services/sri-api/llm-client')>(),
  testLlmConnection: vi.fn(),
}));
vi.mock('@/services/sri-api/claude-agent', () => ({ claudeAgentConfig: vi.fn(), runClaudeAgent: vi.fn() }));
vi.mock('@/services/sri-api/codex-agent', () => ({ codexAgentConfig: vi.fn(), runCodexAgent: vi.fn() }));
vi.mock('@/services/sri-api/tenant-llm-config', () => ({
  getTenantLlmConfig: vi.fn(),
  getTenantLlmConfigMasked: vi.fn(),
  saveTenantLlmConfig: vi.fn(),
}));

const base = 'http://localhost/api/configuracion/ia';
const session = { sub: 'user', email: 'user@example.test', tenantId: 'empresa' };
const providerConfig = { provider: 'claude', model: 'modelo-prueba' };

function request(method: 'PUT' | 'POST', body: object) {
  return new Request(method === 'POST' ? `${base}/test` : base, { method, body: JSON.stringify(body) });
}

async function callRoutes() {
  return [
    await GET(new Request(base)),
    await PUT(request('PUT', providerConfig)),
    await POST(request('POST', providerConfig)),
  ];
}

const profile = { bin: '/agent', configDir: '/profile' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(claudeAgentConfig).mockReturnValue(profile);
  vi.mocked(codexAgentConfig).mockReturnValue(profile);
});

it.each([
  { rol: 'USER' },
  { rol: 'CONTADOR_EXA_ATI' },
  { rol: 'ADMIN', type: 'integration' },
  { rol: 'SUPERADMIN', tenantId: null },
])('rechaza leer, guardar o probar con la sesión %j', async (identity) => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, ...identity });

  expect((await callRoutes()).map(({ status }) => status)).toEqual([403, 403, 403]);
  expect(getTenantLlmConfig).not.toHaveBeenCalled();
  expect(getTenantLlmConfigMasked).not.toHaveBeenCalled();
  expect(saveTenantLlmConfig).not.toHaveBeenCalled();
  expect(testLlmConnection).not.toHaveBeenCalled();
});

it('responde 401 cuando falta una sesión válida', async () => {
  vi.mocked(verifyAuth).mockRejectedValue(new Error('No autorizado: Token ausente'));
  expect((await callRoutes()).map(({ status }) => status)).toEqual([401, 401, 401]);
});

it.each(['ADMIN', 'SUPERADMIN'])('permite a %s configurar el proveedor de su empresa', async (rol) => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol });
  vi.mocked(getTenantLlmConfig).mockResolvedValue({ ...providerConfig, provider: 'claude', claudeKey: 'fixture' });
  vi.mocked(testLlmConnection).mockResolvedValue(true);

  expect((await callRoutes()).map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(getTenantLlmConfigMasked).toHaveBeenCalledWith(session.tenantId);
  expect(saveTenantLlmConfig).toHaveBeenCalledWith(session.tenantId, expect.objectContaining(providerConfig));
  expect(getTenantLlmConfig).toHaveBeenCalledWith(session.tenantId);
  expect(testLlmConnection).toHaveBeenCalledWith('claude', 'fixture', providerConfig.model);
});

it.each([
  { provider: 'claude-agent', model: 'sonnet' },
  { provider: 'codex-agent', model: 'modelo-codex' },
])('permite guardar y probar $provider sin una API key', async (agent) => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol: 'ADMIN' });
  vi.mocked(testLlmConnection).mockResolvedValue(true);

  expect((await PUT(request('PUT', agent))).status).toBe(200);
  expect((await POST(request('POST', agent))).status).toBe(200);
  expect(saveTenantLlmConfig).toHaveBeenCalledWith(session.tenantId, agent);
  expect(testLlmConnection).toHaveBeenCalledTimes(2);
  expect(testLlmConnection).toHaveBeenCalledWith(agent.provider, undefined, agent.model);
});

it.each(['agents-auto', 'disabled'])('guarda el estado %s de los dos interruptores', async (provider) => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol: 'ADMIN' });
  vi.mocked(testLlmConnection).mockResolvedValue(true);
  const settings = { provider, model: null };
  expect((await PUT(request('PUT', settings))).status).toBe(200);
  expect(saveTenantLlmConfig).toHaveBeenCalledWith(session.tenantId, settings);
});

it('no activa un agente sin configurar, sin sesión o que no responde', async () => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol: 'ADMIN' });
  const activate = async () => {
    const response = await PUT(request('PUT', { provider: 'codex-agent' }));
    return [response.status, (await response.json()).message];
  };

  vi.mocked(codexAgentConfig).mockReturnValue(null);
  expect(await activate()).toEqual([409, expect.stringContaining('no está configurado')]);
  expect(testLlmConnection).not.toHaveBeenCalled();
  vi.mocked(codexAgentConfig).mockReturnValue(profile);
  vi.mocked(testLlmConnection).mockRejectedValueOnce(new AgentUnavailable('session'));
  expect(await activate()).toEqual([409, expect.stringContaining('sesión válida')]);
  vi.mocked(testLlmConnection).mockRejectedValueOnce(new Error('tiempo agotado'));
  expect(await activate()).toEqual([409, expect.stringContaining('no respondió')]);
  expect(saveTenantLlmConfig).not.toHaveBeenCalled();
});

it('comprueba solo el agente que se añade y acepta uno que alcanzó su límite', async () => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol: 'ADMIN' });
  vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'claude-agent', model: null });
  vi.mocked(testLlmConnection).mockRejectedValueOnce(new AgentUsageLimit());

  expect((await PUT(request('PUT', { provider: 'agents-auto', model: null }))).status).toBe(200);
  expect(testLlmConnection).toHaveBeenCalledTimes(1);
  expect(vi.mocked(testLlmConnection).mock.calls[0][0]).toBe('codex-agent');
  expect(saveTenantLlmConfig).toHaveBeenCalled();
});

it('permite volver a un proveedor directo o guardar una clave sin comprobar agentes', async () => {
  vi.mocked(verifyAuth).mockResolvedValue({ ...session, rol: 'ADMIN' });
  expect((await PUT(request('PUT', { provider: 'gemini', model: null }))).status).toBe(200);
  expect((await PUT(request('PUT', { geminiApiKey: 'fixture' }))).status).toBe(200);
  expect(testLlmConnection).not.toHaveBeenCalled();
});
