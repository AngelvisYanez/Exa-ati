import { spawn } from 'node:child_process';
import { constants, accessSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';

export class AgentUsageLimit extends Error {
  constructor() {
    super('El agente alcanzó su límite de uso.');
  }
}

/** El agente no puede atender ahora: sin sesión en el servidor o sin turnos libres. */
export class AgentUnavailable extends Error {
  constructor(readonly reason: 'session' | 'busy') {
    super(reason === 'busy'
      ? 'El asistente está atendiendo otras consultas. Inténtalo en unos segundos.'
      : 'El agente de IA no tiene una sesión válida en el servidor. Avisa a un administrador.');
  }
}

const MAX_WAIT_MS = 15_000;

function maxConcurrent() {
  const value = Number(process.env.AGENT_MAX_CONCURRENT);
  return Number.isInteger(value) && value >= 1 && value <= 16 ? value : 2;
}

/** Limita los procesos simultáneos de un agente. Las demás consultas esperan su turno. */
export function createAgentQueue() {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async function enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (running < maxConcurrent()) running++;
    else {
      // Quien termina cede su turno, por eso `running` no cambia al despertar.
      await new Promise<void>((resolve, reject) => {
        const turn = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(turn), 1);
          reject(new AgentUnavailable('busy'));
        }, MAX_WAIT_MS);
        waiting.push(turn);
      });
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}

export function agentConfig(bin?: string, configDir?: string) {
  bin = bin?.trim();
  configDir = configDir?.trim();
  if (!bin || !configDir || !isAbsolute(bin) || !isAbsolute(configDir)) return null;
  try {
    accessSync(bin, constants.X_OK);
    accessSync(configDir, constants.R_OK | constants.W_OK | constants.X_OK);
    return { bin, configDir };
  } catch {
    return null;
  }
}

export type AgentOptions = {
  system: string;
  history: { role: string; content: string }[];
  message: string;
  model?: string;
  tools?: { name: string; description: string; parameters: Record<string, unknown> }[];
  timeout: number;
};

const structuredReply = z.object({ text: z.string(), action: z.string(), argumentsJson: z.string() });
export const actionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'action', 'argumentsJson'],
  properties: {
    text: { type: 'string' },
    action: { type: 'string' },
    argumentsJson: { type: 'string' },
  },
};

export function agentInstructions({ system, tools }: AgentOptions) {
  return [
    system,
    'La entrada contiene el historial como JSON. Responde al último mensaje del usuario teniendo en cuenta solo el contexto pertinente.',
    ...(tools?.length ? [
      'Las siguientes acciones las valida y ejecuta EXA-ATI. Devuelve solo una acción por turno.',
      'Usa action para el nombre exacto y argumentsJson para un objeto JSON serializado. Si respondes directamente, deja action y argumentsJson vacíos.',
      JSON.stringify(tools),
    ] : []),
  ].join('\n');
}

export function agentInput({ history, message }: AgentOptions) {
  return JSON.stringify([...history, { role: 'user', content: message }]);
}

export function readAgentReply(tools: AgentOptions['tools'], value: unknown): {
  text: string;
  toolCall: { name: string; args: Record<string, unknown> } | null;
} {
  if (!tools?.length) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) throw new Error('El agente devolvió una respuesta vacía.');
    return { text, toolCall: null };
  }
  const { text, action, argumentsJson } = structuredReply.parse(value);
  if (!action) return readAgentReply(undefined, text);
  if (!tools.some(({ name }) => name === action)) throw new Error('El agente devolvió una acción no disponible.');
  const args = z.record(z.string(), z.unknown()).parse(JSON.parse(argumentsJson.trim() || '{}'));
  return { text: text.trim(), toolCall: { name: action, args } };
}

export function agentFailure(output: string) {
  if (/\b429\b|rate[ _-]?limit|usage limit|hit your limit|quota exceeded|insufficient_quota|too many requests/i.test(output)) {
    return new AgentUsageLimit();
  }
  if (/not logged in|run \/login|codex login|401 unauthorized|api error: 401|authentication_error|invalid (x-)?api[ -]key|token (has |is )?(expired|revoked)|refresh token/i.test(output)) {
    return new AgentUnavailable('session');
  }
  return new Error('El agente no pudo responder. Verifica su conexión en el servidor.');
}

export function runAgentProcess(bin: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, input: string, timeout: number) {
  return new Promise<string>((resolve, reject) => {
    const detached = process.platform !== 'win32';
    const child = spawn(bin, args, { cwd, env, detached, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let failure: Error | undefined;

    const stop = (error: Error) => {
      if (failure) return;
      failure = error;
      try {
        if (detached && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    };
    const timer = setTimeout(() => stop(new Error('El agente no respondió a tiempo.')), timeout);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (failure) return;
      stdout += chunk;
      if (stdout.length > 1024 * 1024) stop(new Error('La respuesta del agente excede el tamaño permitido.'));
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-32_768);
    });
    child.once('error', () => { failure ??= new Error('No se pudo iniciar el agente.'); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else if (code !== 0) reject(agentFailure(`${stdout}\n${stderr}`));
      else resolve(stdout);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
