import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateChatResponse } from '../src/services/sri-api/llm-client';

vi.mock('../src/services/sri-api/tenant-llm-config', () => ({
  getTenantLlmConfig: vi.fn().mockResolvedValue({
    provider: 'gemini',
    geminiKey: 'mock-gemini-key',
    model: 'gemini-3.5-flash',
  }),
}));

describe('Chat SRI Tool Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('GEMINI_API_KEY', 'mock-gemini-key');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('generateChatResponse handles fetch response with tool call', async () => {
    const mockResponse = {
      candidates: [
        {
          content: {
            parts: [
              {
                functionCall: {
                  name: 'extraer_documentos_sri',
                  args: {
                    fechaDesde: '2026-06-01',
                    fechaHasta: '2026-06-15',
                    tipoComprobante: '1',
                  },
                },
              },
            ],
          },
        },
      ],
    };

    const globalFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const res = await generateChatResponse({
      systemPrompt: 'prompt',
      history: [],
      userMessage: 'Sincroniza mis facturas de junio',
      tenantId: 'mock-tenant-id',
      provider: 'gemini',
    });

    expect(globalFetch).toHaveBeenCalled();
    expect(res.toolCall).toBeDefined();
    expect(res.toolCall?.name).toBe('extraer_documentos_sri');
    expect(res.toolCall?.args.fechaDesde).toBe('2026-06-01');
    expect(res.toolCall?.args.tipoComprobante).toBe('1');
  });

  it.each(['gemini', 'claude'] as const)('sends only the allowed declarations to %s', async (provider) => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'mock-claude-key');
    const allowed = { name: 'crear_categoria', description: 'Crear categoría', parameters: { type: 'object', properties: { nombre: { type: 'string' } } } };
    const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(provider === 'gemini'
      ? { candidates: [{ content: { parts: [{ text: 'Texto inicial' }, { functionCall: { name: allowed.name, args: { nombre: 'Ejemplo' } } }] } }] }
      : { content: [{ type: 'tool_use', name: allowed.name, input: { nombre: 'Ejemplo' } }] }));
    const reply = await generateChatResponse({ provider, history: [], systemPrompt: 'prompt', userMessage: 'Crea una categoría', tools: [allowed] });
    const payload = JSON.parse(String(remote.mock.calls[0]?.[1]?.body));
    expect(payload.tools).toEqual(provider === 'gemini'
      ? [{ functionDeclarations: [{ name: allowed.name, description: allowed.description, parametersJsonSchema: allowed.parameters }] }]
      : [{ name: allowed.name, description: allowed.description, input_schema: allowed.parameters }]);
    expect(reply.toolCall).toEqual({ name: allowed.name, args: { nombre: 'Ejemplo' } });
  });
});
