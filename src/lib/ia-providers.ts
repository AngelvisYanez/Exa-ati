export const LLM_AGENTS = ['claude-agent', 'codex-agent'] as const;
export type LlmAgent = (typeof LLM_AGENTS)[number];
export const LLM_PROVIDERS = ['gemini', 'claude', ...LLM_AGENTS] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];
export const IA_PROVIDERS = [...LLM_PROVIDERS, 'agents-auto', 'disabled'] as const;
export type IaProvider = (typeof IA_PROVIDERS)[number];

/** Agentes que usa una configuración. */
export function agentsIn(provider?: IaProvider | null): readonly LlmAgent[] {
  return provider === 'agents-auto' ? LLM_AGENTS : LLM_AGENTS.filter((agent) => agent === provider);
}

export const IA_MODELS: Record<LlmProvider, readonly string[]> = {
  gemini: ['gemini-3.8-flash', 'gemini-3.6-flash'],
  claude: ['claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-opus-5-6', 'claude-sonnet-4-6'],
  'claude-agent': ['sonnet', 'haiku', 'opus'],
  'codex-agent': [],
};
