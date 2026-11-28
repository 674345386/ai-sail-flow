export const AGENT_PRESENTATIONS = [
  { value: 'openui', label: 'Intelligent AIGC UI 组件', description: '使用已有组件组织右侧结果。' },
  { value: 'html', label: 'HTML 动态生成', description: '直接生成 HTML 页面，在右侧自由呈现结果。' },
  { value: 'auto', label: '自动（混合）', description: '结构化与可视化内容自动在右侧展示 OpenUI 组件或 HTML，简单问答用 Markdown。' },
] as const;

export type AgentPresentation = typeof AGENT_PRESENTATIONS[number]['value'];
export const DEFAULT_AGENT_PRESENTATION: AgentPresentation = 'auto';

export function isAgentPresentation(value: unknown): value is AgentPresentation {
  return AGENT_PRESENTATIONS.some(option => option.value === value);
}

export function normalizeAgentPresentation(value: unknown): AgentPresentation {
  return isAgentPresentation(value) ? value : DEFAULT_AGENT_PRESENTATION;
}

const presentationRequests: Record<AgentPresentation, string> = {
  openui: '先用 Markdown 简要说明结论或成果，再把完整的 Open Intelligent UI 程序放在 openui 代码块中供右侧展示。使用已提供的组件，不使用 HtmlView 或另写 HTML。',
  html: '先用 Markdown 简要说明结论或成果，再把完整、自包含的 HTML 页面放在 html 代码块中供右侧展示。使用内联 CSS，必要时加入 JavaScript。',
  auto: '先用 Markdown 简要概括核心结论；只要内容适合可视化或交互呈现——如天气预报与数据图表、行程/路线地图（Map + MapMarker）、预算/复利/参数模拟（Slider + KPI + Chart）、食谱/健身定时流程（Timer + 可勾选清单）、多方案对比与筛选（Table / 卡片筛选）、步骤与原理图解（Svg）、词汇闪卡/知识测验（Flashcard + RadioGroup + Celebration）、数学公式（Math）、英语发音卡，或用户要求页面与工具——就把完整的 Open Intelligent UI 组件程序放在 openui 代码块中（需要自由动效或小游戏时放在 html 代码块中）供右侧展示。仅简单寒暄、纯文字改写或极简概念问答才只用 Markdown。',
};

export function appendPresentationRequest(prompt: string, presentation: AgentPresentation): string {
  const label = AGENT_PRESENTATIONS.find(option => option.value === presentation)!.label;
  return `${prompt}\n\n[本次结果呈现：${label}]\n${presentationRequests[presentation]}\n视频复刻分析的场景表使用工作区自带组件，聊天简述结果即可。`;
}
