export const AGENT_PRESENTATIONS = [
  { value: 'openui', label: 'Intelligent AIGC UI 组件', description: '使用已有组件组织右侧结果。' },
  { value: 'html', label: 'HTML 动态生成', description: '直接生成 HTML 页面，在右侧自由呈现结果。' },
  { value: 'auto', label: '自动（混合）', description: '结构化与可视化内容自动在右侧展示交互组件或 HTML，简单问答用 Markdown。' },
  { value: 'text', label: '仅文本（关闭 Intelligent UI）', description: '后续回答直接在聊天中以 Markdown 呈现。' },
] as const;

export type AgentPresentation = typeof AGENT_PRESENTATIONS[number]['value'];
export const DEFAULT_AGENT_PRESENTATION: AgentPresentation = 'auto';

// Only administrators select a site-wide library. Presentation stays independent.
export const INTELLIGENT_UI_SCHEMES = [
  { id: 'openui', label: 'Open Intelligent UI' },
  { id: 'shadcn', label: 'shadcn/ui' },
  { id: 'a2ui', label: 'Google A2UI' },
  { id: 'assistant-ui', label: 'assistant-ui Elements' },
] as const;
export type IntelligentUIEngine = typeof INTELLIGENT_UI_SCHEMES[number]['id'];
export type IntelligentUIConfig = { engine: IntelligentUIEngine; updatedAt: string | null };

export function isIntelligentUIEngine(value: unknown): value is IntelligentUIEngine {
  return INTELLIGENT_UI_SCHEMES.some(option => option.id === value);
}

export function turnUIEngine(presentation: AgentPresentation, engine: IntelligentUIEngine = 'openui', codingTask = false): IntelligentUIEngine {
  return !codingTask && (presentation === 'auto' || presentation === 'openui') ? engine : 'openui';
}

export function usesA2ui(presentation: AgentPresentation, engine?: IntelligentUIEngine) {
  return turnUIEngine(presentation, engine) === 'a2ui';
}

export function isAgentPresentation(value: unknown): value is AgentPresentation {
  return AGENT_PRESENTATIONS.some(option => option.value === value);
}

export function normalizeAgentPresentation(value: unknown): AgentPresentation {
  return isAgentPresentation(value) ? value : DEFAULT_AGENT_PRESENTATION;
}

const presentationRequests: Record<AgentPresentation, string> = {
  text: '在聊天中用 Markdown 给出完整回答，可使用列表、表格和代码示例。不要为回答生成 OpenUI 程序或 HTML 预览，也不要调用 show_intelligent_ui。',
  openui: '先用 Markdown 简要说明结论或成果，再把完整的 Open Intelligent UI 程序放在 openui 代码块中供右侧展示。使用已提供的组件，不使用 HtmlView 或另写 HTML。注意 SearchImage 只用于检索维基百科/维基共享资源的真实世界实物照片，严禁用于日系动漫、插画或 AI 生图/视频 Prompt 卡片配图。',
  html: '先用 Markdown 简要说明结论或成果，再把完整、自包含的 HTML 页面放在 html 代码块中供右侧展示。使用内联 CSS，必要时加入 JavaScript。',
  auto: '先用 Markdown 简要概括核心结论；如果用户明确要求给出文字版 Prompt、生图/生视频提示词列表或文案清单（如“给出几个 prompt”），请直接在聊天区用清晰的 Markdown 列表/代码块完整给出可直接复制的提示词本身，不要把提示词藏到右侧面板或用 SearchImage 充当效果图。仅当内容适合可视化或交互呈现——如天气预报与数据图表、行程/路线地图（Map + MapMarker）、预算/复利/参数模拟（Slider + KPI + Chart）、食谱/健身定时流程（Timer + 可勾选清单）、多方案对比与筛选（Table / 卡片筛选）、步骤与原理图解（Svg）、词汇闪卡/知识测验（Flashcard + RadioGroup + Celebration）、数学公式（Math）、英语发音卡，或用户要求页面与工具——才把完整的 Open Intelligent UI 组件程序放在 openui 代码块中（需要自由动效或小游戏时放在 html 代码块中）供右侧展示。使用 SearchImage 时，只用于真实世界事物（景点、菜品、实体产品）的维基百科参考照片，严禁用于动漫、插画或 AI 绘图 Prompt 预览。',
};

export function appendPresentationRequest(prompt: string, presentation: AgentPresentation, engine?: IntelligentUIEngine): string {
  const label = AGENT_PRESENTATIONS.find(option => option.value === presentation)!.label;
  const request = usesA2ui(presentation, engine)
    ? presentation === 'openui'
      ? '先用 Markdown 概括结论，再用 a2ui 代码块给出完整的 A2UI 1.0 界面。只使用组件，不生成 HTML。'
      : '普通问答、提示词和文案直接用 Markdown 完整回答。需要交互、筛选、比较或结构化展示时，先简述结论，再用 a2ui 代码块给出完整的 A2UI 1.0 界面。需要自定义动效时可用独立的 html 代码块。'
    : presentationRequests[presentation];
  return `${prompt}\n\n[本次结果呈现：${label}]\n${request}\n视频复刻分析的场景表使用工作区自带组件，聊天简述结果即可。`;
}
