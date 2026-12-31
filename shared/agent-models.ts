export const AGENT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AgentEffort = typeof AGENT_EFFORTS[number];
export const TOKEN_PLAN_FLASH_MODEL = 'deepseek-v4.1-flash-1214';

// Local display metadata while the server's list of enabled providers loads.
export const TOKEN_PLAN_MODELS = [
  { id: TOKEN_PLAN_FLASH_MODEL, label: 'DeepSeek 4.1 Flash 1214', provider: 'token-plan', efforts: ['low', 'high', 'max'] as readonly AgentEffort[], contextWindow: 1_000_000 },
  { id: 'qwen4-max', label: 'Qwen4 Max', provider: 'token-plan', efforts: ['low', 'high', 'xhigh'] as readonly AgentEffort[], contextWindow: 983_616 },
] as const;

export const AGENT_MODELS = [
  { id: 'deepseek-flash', label: 'DeepSeek 4.1 Flash 1214', provider: 'deepseek', efforts: ['low', 'high', 'max'] as readonly AgentEffort[] },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', provider: 'gemini', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'gemini', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-sol', label: 'GPT-6 Sol', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-luna', label: 'GPT-6 Luna', provider: 'codex', efforts: ['low', 'medium', 'high'] as readonly AgentEffort[] },
  ...TOKEN_PLAN_MODELS,
] as const;

export type AgentModel = typeof AGENT_MODELS[number]['id'];
export const DEFAULT_AGENT_MODEL: AgentModel = 'deepseek-flash';
export const DEFAULT_AGENT_EFFORT: AgentEffort = 'high';

// Both providers serve the same Flash release. Only group their picker entries,
// never replace the provider-specific model ID on an actual request.
export function modelChoiceKey(model: string) {
  return model === TOKEN_PLAN_FLASH_MODEL ? 'deepseek-flash' : model;
}

export type AgentModelOption = {
  model: string;
  displayName?: string;
  provider?: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
};

export function sessionModelOptions(models: AgentModelOption[], current: string): AgentModelOption[] {
  const active = AGENT_MODELS.find(entry => entry.id === current);
  if (!models.length) return [{ model: current, displayName: active?.label, provider: active?.provider }];
  if (!active || models.some(entry => entry.model === current)) return models;
  // A saved conversation may still be using the other provider and effort range.
  return models.map(entry => modelChoiceKey(entry.model) === modelChoiceKey(current) ? {
    model: current, displayName: active.label, provider: active.provider,
    supportedReasoningEfforts: active.efforts.map(reasoningEffort => ({ reasoningEffort })),
  } : entry);
}

export function isAgentModel(model: unknown): model is AgentModel {
  return AGENT_MODELS.some(item => item.id === model);
}

export function isAgentEffort(effort: unknown): effort is AgentEffort {
  return typeof effort === 'string' && AGENT_EFFORTS.includes(effort as AgentEffort);
}

export function effortsForAgentModel(model?: string): readonly AgentEffort[] {
  const entry = AGENT_MODELS.find(item => item.id === model);
  if (entry) return entry.efforts;
  if (model?.startsWith('gemini-')) return ['low', 'medium', 'high', 'xhigh'];
  if (model?.startsWith('deepseek-')) return ['low', 'high', 'max'];
  return ['low', 'medium', 'high', 'xhigh'];
}
