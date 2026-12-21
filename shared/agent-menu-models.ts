// Shared display metadata for the agent picker and the landing page.
export type CuratedModelEntry = {
  id: string;
  label: string;
  provider: 'gemini' | 'claude' | 'deepseek' | 'openai' | 'other';
  defaultEffort: string;
  efforts: string[];
  isNew?: boolean;
  info: string;
  isOrchestrator?: boolean;
};

export const THINKING_EFFORTS = ['low', 'medium', 'high'] as const;

export const CURATED_MODELS: CuratedModelEntry[] = [
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    isNew: true,
    info: '旗舰多模态与高速推理模型，适合复杂创作编排与高精视觉任务。',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '均衡性能与深度分析能力，适合长上下文规划与脚本迭代。',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '超低延迟轻量模型，适合快速问答、草稿润色与即时修改。',
  },
  {
    id: 'orchestrator',
    label: 'Orchestrator',
    provider: 'gemini',
    defaultEffort: 'high',
    efforts: [...THINKING_EFFORTS],
    isNew: true,
    isOrchestrator: true,
    info: '多模型智能编排器：自动路由子任务，由主控模型统筹全局规划与质量验证。',
  },
  {
    id: 'claude-opus-5.5',
    label: 'Claude Opus 5.5',
    provider: 'claude',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '深度架构设计与长文本精细写作模型。',
  },
  {
    id: 'claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5',
    provider: 'claude',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '高性价比日常编码、分镜撰写与多轮交互模型。',
  },
];
