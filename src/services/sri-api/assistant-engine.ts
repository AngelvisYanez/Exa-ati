import { z } from 'zod';
import type { AssistantResult } from '@/lib/assistant-results';
import { AssistantError, type AssistantAccess } from './assistant-access';
import { availableAssistantActions, assistantToolDefinitions } from './assistant-catalog';
import { executeAssistantAction, prepareAssistantAction, validateAssistantAction } from './assistant-execution';
import { createProposal } from './assistant-proposals';
import { illustrateResult } from './assistant-results';

export const actionStep = z.strictObject({ name: z.string().max(80), args: z.record(z.string(), z.unknown()) });
export const actionSequence = z.array(actionStep).min(1).max(4);
export type ActionStep = z.infer<typeof actionStep>;

export function engineTools(access: AssistantAccess) {
  const tools = assistantToolDefinitions(access);
  if (!tools.length) return tools;
  return [...tools, {
    name: 'planificar_proceso',
    description: 'Usa esta función cuando el usuario pida varias operaciones en orden y conozcas todos sus datos. Incluye entre 2 y 4 pasos. Cada operación que cambie datos requiere su propia confirmación. Para resolver datos faltantes, primero usa una herramienta de consulta.',
    parameters: {
      type: 'object', required: ['pasos'], additionalProperties: false,
      properties: { pasos: { type: 'array', minItems: 2, maxItems: 4, items: {
        type: 'object', required: ['accion', 'datos'], additionalProperties: false,
        properties: { accion: { type: 'string', enum: tools.map(({ name }) => name) }, datos: { type: 'string', description: 'Objeto JSON literal con los argumentos de la acción elegida.' } },
      } } },
    },
  }];
}

const modelSequence = z.strictObject({ pasos: z.array(z.strictObject({ accion: z.string().max(80), datos: z.string().max(8000) })).min(2).max(4) });

export function parseSequence(access: AssistantAccess, raw: unknown): ActionStep[] {
  let steps: ActionStep[];
  try {
    steps = actionSequence.parse(modelSequence.parse(raw).pasos.map(({ accion, datos }) => ({ name: accion, args: JSON.parse(datos) })));
  } catch {
    throw new AssistantError(422, 'Faltan datos para preparar el proceso. Indica los pasos y sus datos antes de continuar.');
  }
  const fingerprints = new Set<string>();
  for (const step of steps) {
    const { action, args } = validateAssistantAction(access, step.name, step.args);
    if (action.kind === 'guide') throw new AssistantError(422, 'Una parte del proceso requiere continuar en su módulo. Solicita ese paso por separado.');
    const key = JSON.stringify([step.name, Object.entries(args).sort()]);
    if (fingerprints.has(key)) throw new AssistantError(422, 'El proceso contiene un paso repetido. Especifica cada operación una vez.');
    fingerprints.add(key);
  }
  return steps;
}

type Execution = Awaited<ReturnType<typeof executeAssistantAction>>;
type Prepared = Awaited<ReturnType<typeof prepareAssistantAction>>;

export function presentAction(access: AssistantAccess, name: string, prepared: Prepared, result: Execution): AssistantResult {
  return illustrateResult({
    name, args: prepared.args, title: prepared.action.label, kind: prepared.action.kind, href: result.href,
    data: 'data' in result ? result.data : undefined, jobId: 'jobId' in result ? result.jobId : undefined,
    allowedActions: availableAssistantActions(access).map(([key]) => key),
  });
}

export async function proposeAction(access: AssistantAccess, name: string, prepared: Prepared, following: ActionStep[] = [], completed = 0) {
  const proposal = await createProposal(access, name, {
    args: prepared.args, details: prepared.details, sessionVersion: access.sessionVersion,
    ...(following.length || completed ? { following, completed } : {}),
  }, prepared.issuer?.ruc ?? '');
  return {
    ...proposal, title: prepared.action.label, company: access.company, ruc: prepared.issuer?.ruc, details: prepared.details,
    ...(following.length || completed ? { position: completed + 1, total: completed + following.length + 1 } : {}),
  };
}

export async function runActionSequence(request: Request, access: AssistantAccess, steps: ActionStep[], completed = 0) {
  const results: AssistantResult[] = [];
  const descriptions: string[] = [];
  for (const [index, { name, args }] of steps.entries()) {
    try {
      const prepared = await prepareAssistantAction(request, access, name, args);
      if (prepared.action.kind === 'write') {
        const proposal = await proposeAction(access, name, prepared, steps.slice(index + 1), completed + index);
        return { text: [...descriptions, 'Revisa el siguiente paso antes de confirmarlo.'].join('\n\n'), results, proposal };
      }
      const output = await executeAssistantAction(request, access, name, prepared);
      results.push(presentAction(access, name, prepared, output));
      descriptions.push(output.text);
    } catch (error) {
      if (!results.length) throw error;
      const reason = error instanceof AssistantError && error.status < 500 ? error.message : 'El módulo no pudo preparar este paso.';
      return { text: [...descriptions, `El proceso se detuvo en el paso ${completed + index + 1}. ${reason}`].join('\n\n'), results };
    }
  }
  return { text: descriptions.join('\n\n'), results };
}
