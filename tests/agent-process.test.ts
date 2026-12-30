import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agentFailure, createAgentQueue } from '@/services/sri-api/agent-process';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('AGENT_MAX_CONCURRENT', '2');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function deferred() {
  let finish!: () => void;
  const promise = new Promise<void>((resolve) => { finish = resolve; });
  return { promise, finish };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

it('atiende dos consultas a la vez y da el turno a la tercera cuando termina una', async () => {
  const enqueue = createAgentQueue();
  const jobs = [deferred(), deferred(), deferred(), deferred()];
  const started: number[] = [];
  const results = jobs.map((job, index) => enqueue(async () => { started.push(index); await job.promise; return index; }));
  await flush();
  expect(started).toEqual([0, 1]);
  jobs[1].finish();
  await flush();
  expect(started).toEqual([0, 1, 2]);
  jobs[0].finish();
  jobs[2].finish();
  jobs[3].finish();
  await expect(Promise.all(results)).resolves.toEqual([0, 1, 2, 3]);
});

it('libera el turno cuando una consulta falla y avisa si la espera se agota', async () => {
  const enqueue = createAgentQueue();
  await expect(enqueue(async () => { throw new Error('fallo'); })).rejects.toThrow('fallo');
  const jobs = [deferred(), deferred()];
  const running = jobs.map((job) => enqueue(() => job.promise));
  const task = vi.fn();
  const expired = expect(enqueue(task)).rejects.toMatchObject({ reason: 'busy' });
  await vi.advanceTimersByTimeAsync(15_001);
  await expired;
  expect(task).not.toHaveBeenCalled();
  jobs.forEach((job) => job.finish());
  await Promise.all(running);
  await expect(enqueue(async () => 'libre')).resolves.toBe('libre');
});

it('reconoce la salida real de Claude Code sin sesión', () => {
  expect(agentFailure('{"is_error":true,"result":"Not logged in · Please run /login"}')).toMatchObject({ reason: 'session' });
});
