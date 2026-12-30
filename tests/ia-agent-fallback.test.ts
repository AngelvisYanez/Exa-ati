import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { generateChatResponse, resolveLlmProvider, transcribirArchivo } from '@/services/sri-api/llm-client';
import { AgentUnavailable, AgentUsageLimit } from '@/services/sri-api/agent-process';
import { claudeAgentConfig, runClaudeAgent } from '@/services/sri-api/claude-agent';
import { codexAgentConfig, runCodexAgent } from '@/services/sri-api/codex-agent';
import { getTenantLlmConfig } from '@/services/sri-api/tenant-llm-config';

vi.mock('@/services/sri-api/claude-agent', () => ({ claudeAgentConfig: vi.fn(), runClaudeAgent: vi.fn() }));
vi.mock('@/services/sri-api/codex-agent', () => ({ codexAgentConfig: vi.fn(), runCodexAgent: vi.fn() }));
vi.mock('@/services/sri-api/tenant-llm-config', () => ({ getTenantLlmConfig: vi.fn() }));

const input = { tenantId: 'prueba', systemPrompt: 'Sistema', history: [], userMessage: 'Consulta de lectura' };
const profile = { bin: '/agent', configDir: '/profile' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-29T22:00:00Z'));
  vi.mocked(claudeAgentConfig).mockReturnValue(profile);
  vi.mocked(codexAgentConfig).mockReturnValue(profile);
  vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'agents-auto', model: null });
});
afterEach(() => vi.useRealTimers());

it('usa Claude, conmuta cuando alcanza el límite y vuelve a probar Claude al vencer la pausa', async () => {
  vi.mocked(runClaudeAgent).mockResolvedValueOnce({ text: 'Claude', toolCall: null });
  vi.mocked(runClaudeAgent).mockRejectedValueOnce(new AgentUsageLimit());
  vi.mocked(runClaudeAgent).mockResolvedValueOnce({ text: 'Claude recuperado', toolCall: null });
  vi.mocked(runCodexAgent).mockResolvedValue({ text: 'Codex', toolCall: null });

  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'claude-agent' });
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'codex-agent', text: 'Codex' });
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'codex-agent' });
  expect(runClaudeAgent).toHaveBeenCalledTimes(2);
  expect(runCodexAgent).toHaveBeenCalledWith(expect.objectContaining({ message: input.userMessage }));
  vi.advanceTimersByTime(60_001);
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'claude-agent', text: 'Claude recuperado' });
});

it('respeta la selección exclusiva de Codex y el apagado de ambos agentes', async () => {
  vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'codex-agent', model: null });
  vi.mocked(runCodexAgent).mockResolvedValue({ text: 'Codex', toolCall: null });
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'codex-agent' });
  expect(runClaudeAgent).not.toHaveBeenCalled();
  vi.stubEnv('GEMINI_API_KEY', 'fixture');
  try {
    expect(resolveLlmProvider({ provider: 'disabled', model: null })).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});

it('no cambia de agente por errores distintos de un límite ni usa un agente desactivado', async () => {
  vi.setSystemTime(new Date('2026-12-29T22:05:00Z'));
  vi.mocked(runClaudeAgent).mockRejectedValueOnce(new Error('Fallo de conexión'));
  await expect(generateChatResponse(input)).rejects.toThrow('Fallo de conexión');
  vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'claude-agent', model: null });
  vi.mocked(runClaudeAgent).mockRejectedValueOnce(new AgentUsageLimit());
  await expect(generateChatResponse(input)).rejects.toBeInstanceOf(AgentUsageLimit);
  expect(runCodexAgent).not.toHaveBeenCalled();
});

it('releva a Claude cuando está ocupado o sin sesión, y solo lo pausa si perdió la sesión', async () => {
  vi.setSystemTime(new Date('2026-12-29T22:10:00Z'));
  vi.mocked(runCodexAgent).mockResolvedValue({ text: 'Codex', toolCall: null });
  vi.mocked(runClaudeAgent).mockRejectedValueOnce(new AgentUnavailable('busy'));
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'codex-agent' });
  vi.mocked(runClaudeAgent).mockRejectedValueOnce(new AgentUnavailable('session'));
  await expect(generateChatResponse(input)).resolves.toMatchObject({ provider: 'codex-agent' });
  expect(runClaudeAgent).toHaveBeenCalledTimes(2);
  await generateChatResponse(input);
  expect(runClaudeAgent).toHaveBeenCalledTimes(2);
});

it('lee PDF y fotos con la clave directa aunque responda un agente', async () => {
  for (const name of ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'LLM_PROVIDER']) vi.stubEnv(name, '');
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Factura' }] } }],
  }));
  const lectura = { tenantId: 'prueba', instrucciones: 'Transcribe', tipo: 'application/pdf', base64: 'AA==' };
  try {
    vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'claude-agent', model: 'sonnet', geminiKey: 'fixture' });
    await expect(transcribirArchivo(lectura)).resolves.toEqual({ texto: 'Factura', completo: true });
    expect(String(fetch.mock.calls[0][0])).toMatch(/models\/gemini-/);

    vi.mocked(getTenantLlmConfig).mockResolvedValue({ provider: 'claude-agent', model: null });
    await expect(transcribirArchivo(lectura)).rejects.toThrow('clave de Gemini o Claude');
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    fetch.mockRestore();
    vi.unstubAllEnvs();
  }
});
