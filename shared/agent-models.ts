export const AGENT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AgentEffort = typeof AGENT_EFFORTS[number];

export const AGENT_MODELS = [
  { id: 'deepseek-flash', label: 'DeepSeek-V4.1-Flash-1017', provider: 'deepseek', efforts: ['low', 'high', 'max'] as readonly AgentEffort[] },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', provider: 'gemini', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'gemini', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'gemini', efforts: ['low', 'medium', 'high'] as readonly AgentEffort[] },
  { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-sol', label: 'GPT-6 Sol', provider: 'codex', efforts: ['low', 'medium', 'high', 'xhigh'] as readonly AgentEffort[] },
  { id: 'gpt-6-luna', label: 'GPT-6 Luna', provider: 'codex', efforts: ['low', 'medium', 'high'] as readonly AgentEffort[] },
] as const;

export type AgentModel = typeof AGENT_MODELS[number]['id'];
export const DEFAULT_AGENT_MODEL: AgentModel = 'deepseek-flash';
export const DEFAULT_AGENT_EFFORT: AgentEffort = 'high';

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
