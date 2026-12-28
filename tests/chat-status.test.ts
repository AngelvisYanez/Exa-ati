import { expect, it, vi } from 'vitest';
import type { AssistantCapability } from '@/lib/assistant-results';

vi.mock('@/services/sri-api/llm-client', () => ({ resolveLlmForTenant: async () => null }));
vi.mock('@/services/sri-api/assistant-access', async (original) => ({
  ...await original<typeof import('@/services/sri-api/assistant-access')>(),
  getAssistantAccess: async () => ({ userId: 'u', email: 'a@example.test', tenantId: 't', company: 'Prueba', sessionVersion: 'v', modules: new Set(['cuentas-por-cobrar', 'cuentas-por-pagar']) }),
}));

it('ofrece cuentas para cobrar y pagar, y cada acción de gastos una sola vez con su nombre', async () => {
  const { GET } = await import('@/app/api/chat/status/route');
  const { capabilities } = await (await GET(new Request('http://localhost/api/chat/status'))).json() as { capabilities: AssistantCapability[] };
  const gastos = capabilities.filter(({ name }) => name === 'consultar_gastos');
  expect(gastos).toHaveLength(1);
  expect(gastos[0].label).toMatch(/gastos/);
  expect(gastos[0].preset).toBeUndefined();
  expect(capabilities.filter(({ name }) => name === 'consultar_cuentas').map(({ preset }) => preset?.tipoCuenta)).toEqual(['COBRAR', 'PAGAR']);
  const claves = capabilities.map(({ name, label }) => `${name}:${label}`);
  expect(new Set(claves).size).toBe(claves.length);
});
