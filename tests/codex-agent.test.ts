import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AgentUnavailable, AgentUsageLimit } from '@/services/sri-api/agent-process';
import { runCodexAgent } from '@/services/sri-api/codex-agent';

const { invoke, write } = vi.hoisted(() => ({ invoke: vi.fn(), write: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: invoke }));
vi.mock('node:fs', async (original) => ({ ...await original<typeof import('node:fs')>(), accessSync: vi.fn() }));

const tools = [{ name: 'resumen', description: 'Consulta de lectura', parameters: { type: 'object' } }];
const prompt = { system: 'Asistente de prueba', history: [], message: 'Consulta el resumen', timeout: 1000 };
const profile = join(tmpdir(), 'perfil-codex');

function mockChild(code: number, errorOutput = '') {
  const child = Object.assign(new EventEmitter(), {
    stdin: { on: vi.fn(), end: write },
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  queueMicrotask(() => {
    child.stderr.write(errorOutput);
    child.emit('close', code);
  });
  return child;
}

/** Codex escribe su última respuesta en el archivo indicado por --output-last-message. */
function respondWith(text: string) {
  invoke.mockImplementation((_bin: string, args: string[]) => {
    writeFileSync(args[args.indexOf('--output-last-message') + 1], text);
    return mockChild(0);
  });
}
function failWith(output: string) {
  invoke.mockImplementation(() => mockChild(1, output));
}

beforeEach(() => {
  vi.stubEnv('CODEX_AGENT_BIN', join(tmpdir(), 'codex'));
  vi.stubEnv('CODEX_AGENT_HOME', profile);
  vi.stubEnv('DATABASE_URL', 'fixture');
  invoke.mockReset();
  write.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

it('ejecuta Codex aislado, sin secretos de la aplicación, y borra la carpeta temporal', async () => {
  respondWith(' Respuesta de Codex ');
  await expect(runCodexAgent(prompt)).resolves.toEqual({ text: 'Respuesta de Codex', toolCall: null });

  const [, args, options] = invoke.mock.calls[0];
  expect(args).toEqual(expect.arrayContaining(['--ephemeral', '--ignore-user-config', '--ignore-rules', 'shell_tool', 'apps', 'plugins']));
  expect(args[args.indexOf('--sandbox') + 1]).toBe('read-only');
  expect(args).not.toContain('--output-schema');
  expect(args.join(' ')).not.toContain(prompt.message);
  expect(options.env.CODEX_HOME).toBe(profile);
  expect(options.env.DATABASE_URL).toBeUndefined();
  expect(write).toHaveBeenCalledWith(JSON.stringify([{ role: 'user', content: prompt.message }]));
  expect(existsSync(options.cwd)).toBe(false);
});

it('devuelve acciones del catálogo, admite parámetros vacíos y rechaza las demás', async () => {
  respondWith(JSON.stringify({ text: '', action: 'resumen', argumentsJson: '{"mes":1}' }));
  await expect(runCodexAgent({ ...prompt, tools })).resolves.toEqual({ text: '', toolCall: { name: 'resumen', args: { mes: 1 } } });
  expect(invoke.mock.calls[0][1]).toContain('--output-schema');

  respondWith(JSON.stringify({ text: '', action: 'resumen', argumentsJson: '' }));
  await expect(runCodexAgent({ ...prompt, tools })).resolves.toEqual({ text: '', toolCall: { name: 'resumen', args: {} } });

  respondWith(JSON.stringify({ text: '', action: 'otra', argumentsJson: '{}' }));
  await expect(runCodexAgent({ ...prompt, tools })).rejects.toThrow('acción no disponible');
});

it('distingue el límite de uso, la falta de sesión y otros fallos', async () => {
  failWith('You have hit your limit');
  await expect(runCodexAgent(prompt)).rejects.toBeInstanceOf(AgentUsageLimit);
  failWith('unexpected status 401 Unauthorized');
  await expect(runCodexAgent(prompt)).rejects.toMatchObject({ reason: 'session' });
  failWith('Segmentation fault');
  const error = await runCodexAgent(prompt).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(AgentUnavailable);
});
