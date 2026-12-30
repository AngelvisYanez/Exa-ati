import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { runClaudeAgent } from '@/services/sri-api/claude-agent';
import { generateChatResponse, resolveLlmProvider } from '@/services/sri-api/llm-client';

const { invoke, write } = vi.hoisted(() => ({ invoke: vi.fn(), write: vi.fn() }));
vi.mock('node:child_process', () => ({
  spawn: invoke,
}));
vi.mock('node:fs', async (original) => ({
  ...await original<typeof import('node:fs')>(),
  accessSync: vi.fn(),
}));

const readAction = { name: 'resumen', description: 'Consulta de lectura', parameters: { type: 'object' } };
const prompt = { system: 'Asistente de prueba', history: [], message: 'Consulta el resumen', timeout: 1000, tools: [readAction] };
const configDir = join(tmpdir(), 'perfil-ati');

beforeEach(() => {
  vi.stubEnv('CLAUDE_AGENT_BIN', join(tmpdir(), 'claude'));
  vi.stubEnv('CLAUDE_AGENT_CONFIG_DIR', configDir);
  vi.stubEnv('DATABASE_URL', 'fixture');
  invoke.mockReset();
  write.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

function respondWith(payload: object) {
  invoke.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stdin: { on: vi.fn(), end: write },
    });
    queueMicrotask(() => {
      child.stdout.write(JSON.stringify(payload));
      child.emit('close', 0);
    });
    return child;
  });
}

it('ejecuta Claude sin herramientas del sistema y devuelve una propuesta de acción de ATI', async () => {
  respondWith({ is_error: false, structured_output: { text: '', action: 'resumen', argumentsJson: '{"mes":1}' } });
  await expect(runClaudeAgent(prompt)).resolves.toEqual({ text: '', toolCall: { name: 'resumen', args: { mes: 1 } } });
  const [, flags, options] = invoke.mock.calls[0];
  expect(flags).toEqual(expect.arrayContaining(['--restricted', '--strict-mcp-config', '--no-session-persistence', '--json-schema']));
  expect(flags[flags.indexOf('--tools') + 1]).toBe('');
  expect(flags).not.toContain(prompt.message);
  expect(options.env.CLAUDE_CONFIG_DIR).toBe(configDir);
  expect(options.env.DATABASE_URL).toBeUndefined();
  expect(write).toHaveBeenCalledWith(JSON.stringify([{ role: 'user', content: prompt.message }]));
});

it('rechaza las acciones fuera del catálogo de la solicitud', async () => {
  respondWith({ is_error: false, structured_output: { text: '', action: 'otra', argumentsJson: '{}' } });
  await expect(runClaudeAgent(prompt)).rejects.toThrow('acción no disponible');
});

it('resuelve respuestas de texto desde el agente sin llamar a la API directa', async () => {
  respondWith({ is_error: false, result: 'Respuesta del agente' });
  const fetch = vi.spyOn(globalThis, 'fetch');
  try {
    await expect(generateChatResponse({
      provider: 'claude-agent',
      systemPrompt: prompt.system,
      history: [],
      userMessage: prompt.message,
    })).resolves.toMatchObject({ provider: 'claude-agent', text: 'Respuesta del agente' });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});

it('no cambia una empresa a una API directa cuando Claude Agent no está configurado', () => {
  const settings = { provider: 'claude-agent', model: null, claudeKey: 'fixture' } as const;
  expect(resolveLlmProvider(settings)).toBe('claude-agent');
  vi.stubEnv('CLAUDE_AGENT_CONFIG_DIR', '');
  expect(resolveLlmProvider(settings)).toBeNull();
});
