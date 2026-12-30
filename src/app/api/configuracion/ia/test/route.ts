import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LLM_PROVIDERS } from '@/lib/ia-providers';
import { resolveLlmModel, testLlmConnection } from '@/services/sri-api/llm-client';
import { AgentUnavailable, AgentUsageLimit } from '@/services/sri-api/agent-process';
import { getTenantLlmConfig } from '@/services/sri-api/tenant-llm-config';
import { iaConfigError, requireIaConfigTenant } from '../access';

const connection = z.object({
  provider: z.enum(LLM_PROVIDERS),
  model: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,98}$/).optional(),
  apiKey: z.string().trim().max(1024).optional(),
});

export async function POST(req: Request) {
  try {
    const tenantId = await requireIaConfigTenant(req);
    const parsed = connection.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Revisa el proveedor y el modelo de IA.' }, { status: 400 });
    const { provider } = parsed.data;
    const isAgent = provider === 'claude-agent' || provider === 'codex-agent';
    let apiKey = parsed.data.apiKey;
    const config = isAgent ? null : await getTenantLlmConfig(tenantId);
    const model = resolveLlmModel(provider, parsed.data.model);

    if (!apiKey) {
      apiKey = provider === 'gemini' ? config?.geminiKey : config?.claudeKey;
    }

    if (!apiKey && provider === 'gemini') apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey && provider === 'claude') {
      apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
    }

    if (!apiKey && !isAgent) {
      return NextResponse.json(
        { success: false, message: `No hay API key configurada para ${provider}` },
        { status: 400 }
      );
    }

    const ok = await testLlmConnection(provider, isAgent ? undefined : apiKey, model);
    const label = { 'claude-agent': 'Claude Agent', 'codex-agent': 'ChatGPT (Codex)', claude: 'Claude', gemini: 'Gemini' }[provider];
    return NextResponse.json({
      success: ok,
      message: ok ? `Conexión exitosa con ${label}` : 'El proveedor no devolvió una respuesta válida.',
      provider,
      model,
    });
  } catch (error) {
    if (error instanceof AgentUsageLimit) return NextResponse.json({ success: false, message: error.message }, { status: 429 });
    if (error instanceof AgentUnavailable) return NextResponse.json({ success: false, message: error.message }, { status: 503 });
    return iaConfigError(error, 'Error al probar conexión IA');
  }
}
