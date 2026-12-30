import { NextResponse } from 'next/server';
import { z } from 'zod';
import { agentsIn, IA_PROVIDERS, type LlmAgent } from '@/lib/ia-providers';
import { AgentUnavailable, AgentUsageLimit } from '@/services/sri-api/agent-process';
import { claudeAgentConfig } from '@/services/sri-api/claude-agent';
import { codexAgentConfig } from '@/services/sri-api/codex-agent';
import { resolveLlmModel, testLlmConnection } from '@/services/sri-api/llm-client';
import { getTenantLlmConfig, getTenantLlmConfigMasked } from '@/services/sri-api/tenant-llm-config';
import { iaConfigError, requireIaConfigTenant } from './access';

const settings = z.object({
  provider: z.enum(IA_PROVIDERS).optional(),
  model: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,98}$/).nullable().optional(),
  geminiApiKey: z.string().trim().max(1024).optional(),
  claudeApiKey: z.string().trim().max(1024).optional(),
});

const agents = {
  'claude-agent': { label: 'Claude Agent', config: claudeAgentConfig },
  'codex-agent': { label: 'ChatGPT (Codex)', config: codexAgentConfig },
};

/** Motivo por el que un agente no se puede activar, o null si respondió. */
async function agentProblem(agent: LlmAgent, model?: string | null) {
  const { label, config } = agents[agent];
  if (!config()) return `${label} no está configurado en el servidor.`;
  try {
    return await testLlmConnection(agent, undefined, resolveLlmModel(agent, model)) ? null : `${label} no devolvió una respuesta válida.`;
  } catch (error) {
    // Alcanzar el límite demuestra que la sesión funciona.
    if (error instanceof AgentUsageLimit) return null;
    if (error instanceof AgentUnavailable) {
      return error.reason === 'busy' ? `${label} está ocupado. Inténtalo en unos segundos.` : `${label} no tiene una sesión válida en el servidor.`;
    }
    return `${label} no respondió. Revisa su conexión en el servidor.`;
  }
}

export async function GET(req: Request) {
  try {
    const tenantId = await requireIaConfigTenant(req);
    const config = await getTenantLlmConfigMasked(tenantId);
    return NextResponse.json({ success: true, ...config });
  } catch (error) {
    return iaConfigError(error, 'Error al obtener configuración IA');
  }
}

export async function PUT(req: Request) {
  try {
    const tenantId = await requireIaConfigTenant(req);
    const parsed = settings.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Revisa el proveedor y el modelo de IA.' }, { status: 400 });

    const requested = agentsIn(parsed.data.provider);
    if (requested.length) {
      const active = agentsIn((await getTenantLlmConfig(tenantId))?.provider);
      const model = requested.length === 1 ? parsed.data.model : null;
      const problems = await Promise.all(requested.filter((agent) => !active.includes(agent)).map((agent) => agentProblem(agent, model)));
      const problem = problems.find(Boolean);
      if (problem) return NextResponse.json({ success: false, message: problem }, { status: 409 });
    }

    const { saveTenantLlmConfig } = await import('@/services/sri-api/tenant-llm-config');
    await saveTenantLlmConfig(tenantId, parsed.data);

    const config = await getTenantLlmConfigMasked(tenantId);
    return NextResponse.json({ success: true, message: 'Configuración IA guardada', ...config });
  } catch (error) {
    return iaConfigError(error, 'Error al guardar configuración IA');
  }
}
