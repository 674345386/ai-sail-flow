import type { AgentMessage } from './agent-message';
import type { CanvasComponent } from './agent-canvas-ui';
import type { AgentAdaptation } from './agent-adaptation';
import type { AgentPresentation, IntelligentUIEngine } from './agent-presentation';
import type { ExperimentGraph } from './experiment';
import type { OrcaAgentState } from './orca';
import type { SideChatSession } from './side-chat';

export type IntelligentPanel = { id: string; title: string; source: string; format?: IntelligentUIEngine; createdAt: string };
export type AgentQueuedMessage = { id: string; text: string; createdAt: string };
export type AgentState = {
  provider?: string;
  threadId?: string;
  previousThreadId?: string;
  instructionsVersion?: string;
  turnId?: string;
  model?: string;
  effort?: string;
  adaptation?: AgentAdaptation;
  presentation?: AgentPresentation;
  videoId?: string | null;
  status: 'idle' | 'running' | 'failed';
  activity?: string;
  error?: string;
  messages: AgentMessage[];
  queue?: AgentQueuedMessage[];
  queuePaused?: boolean;
  canvasComponents?: CanvasComponent[];
  intelligentPanel?: IntelligentPanel;
  experiment?: ExperimentGraph;
  orca?: OrcaAgentState;
  sideChats?: SideChatSession[];
};

export const AGENT_FAILURE_MESSAGE = '处理失败，请稍后重试。';

const SAFE_AGENT_ERROR_PREFIXES = [
  '制作方案或实验台路线未能完整保存',
  '参考视频已变更',
  '服务已重启',
  '模型调用工具后未生成最终回答',
  '当前所选模型在服务端暂不可用',
  '当前模型额度不足',
  '模型请求触发频率限制',
  '模型响应超时',
  '模型流式连接中断',
  'Codex app server 已退出',
  '创作 Agent 连接已断开',
  '队列发送失败',
  '已生成 ',
  '图片执行中断',
];

export function formatPublicAgentError(raw?: string): string {
  const text = raw?.trim();
  if (!text) return AGENT_FAILURE_MESSAGE;
  if (SAFE_AGENT_ERROR_PREFIXES.some(prefix => text.startsWith(prefix))) return text.slice(0, 200);
  if (/\b404\b|resource not found|model[_\s-]*not[_\s-]*found/i.test(text)) {
    return '当前所选模型在服务端暂不可用（上游 404），请切换其他模型后重试。';
  }
  if (/\b402\b|insufficient balance|insufficient_quota|payment required/i.test(text)) {
    return '当前模型额度不足，请切换其他模型或补充额度后重试。';
  }
  if (/\b429\b|rate[_\s-]*limit|too many requests/i.test(text)) {
    return '模型请求触发频率限制（429），请稍后重试或切换模型。';
  }
  if (/\b(?:504|524)\b|timed?\s*out|超时|etimedout/i.test(text)) {
    return '模型响应超时，可降低推理强度（如 medium/low）后重试。';
  }
  if (/stream disconnected|\b(?:500|502|503|520|522)\b|econnreset|socket hang up|unexpected eof/i.test(text)) {
    return '模型流式连接中断，可重试或降低推理强度后继续。';
  }
  return AGENT_FAILURE_MESSAGE;
}

export function publicAgentState(state: AgentState): AgentState {
  return state.error ? { ...state, error: formatPublicAgentError(state.error) } : state;
}

// Recognise the opening statement before the program is complete. The renderer
// accepts partial programs; validating the whole answer here would block streaming.
export function intelligentUIResponse(text: string): string | null {
  const source = text.trimStart().replace(/^```(?:openui|openui-lang)?\s*\n/i, '').replace(/\n```\s*$/, '');
  return /^root\s*=/.test(source) ? source : null;
}
