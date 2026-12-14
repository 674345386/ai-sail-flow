import type { AgentMessage, AgentWork, AgentWorkStep, AgentWorkStepKind } from './agent-message';
import type { TokenUsage } from './token-usage';

export type AgentWorkStepMeta = {
  at?: string;
  kind?: AgentWorkStepKind;
  detail?: string;
  itemId?: string;
};

const MAX_STEP_DETAIL_LENGTH = 500;

export function createAgentWork(at = new Date().toISOString()): AgentWork {
  return { startedAt: at, status: 'running', steps: [{ at, label: '已接收请求', kind: 'status' }] };
}

function activeWork(messages: AgentMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return messages[i].work?.status === 'running' ? messages[i].work : undefined;
  }
}

function normalizeDetail(text?: string) {
  if (!text) return undefined;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, MAX_STEP_DETAIL_LENGTH) : undefined;
}

export function recordAgentWork(messages: AgentMessage[], label: string, meta?: string | AgentWorkStepMeta) {
  const work = activeWork(messages);
  if (!work) return;
  const options: AgentWorkStepMeta = typeof meta === 'string' ? { at: meta } : meta || {};
  const at = options.at || new Date().toISOString();
  const detail = normalizeDetail(options.detail);
  const last = work.steps.at(-1);
  if (options.itemId && last?.itemId === options.itemId) {
    last.label = label;
    if (options.kind) last.kind = options.kind;
    if (detail) last.detail = detail;
    return;
  }
  if (last && last.label === label && (last.detail || '') === (detail || '') && !options.itemId) return;
  const step: AgentWorkStep = {
    at,
    label,
    ...(options.kind ? { kind: options.kind } : {}),
    ...(detail ? { detail } : {}),
    ...(options.itemId ? { itemId: options.itemId } : {}),
  };
  work.steps.push(step);
  if (work.steps.length > 100) work.steps.splice(1, work.steps.length - 100);
}

export function appendAgentWorkDetail(
  messages: AgentMessage[],
  itemId: string,
  delta: string,
  fallback?: { label: string; kind: AgentWorkStepKind },
) {
  const work = activeWork(messages);
  if (!work || !delta) return false;
  let step: AgentWorkStep | undefined;
  for (let i = work.steps.length - 1; i >= 0; i--) {
    if (work.steps[i].itemId === itemId) { step = work.steps[i]; break; }
  }
  if (!step) {
    if (!fallback) return false;
    step = { at: new Date().toISOString(), label: fallback.label, kind: fallback.kind, itemId, detail: '' };
    work.steps.push(step);
    if (work.steps.length > 100) work.steps.splice(1, work.steps.length - 100);
  }
  const previous = step.detail || '';
  if (previous.length >= MAX_STEP_DETAIL_LENGTH) return false;
  const combined = `${previous}${delta}`.replace(/\s+/g, ' ');
  const next = combined.length > MAX_STEP_DETAIL_LENGTH
    ? combined.slice(0, MAX_STEP_DETAIL_LENGTH)
    : combined;
  if (next === previous) return false;
  step.detail = next;
  return true;
}

export function updateAgentWorkStep(
  messages: AgentMessage[],
  itemId: string,
  patch: { label?: string; detail?: string; kind?: AgentWorkStepKind },
) {
  const work = activeWork(messages);
  if (!work || !itemId) return false;
  for (let i = work.steps.length - 1; i >= 0; i--) {
    const step = work.steps[i];
    if (step.itemId !== itemId) continue;
    if (patch.label) step.label = patch.label;
    if (patch.kind) step.kind = patch.kind;
    const detail = normalizeDetail(patch.detail);
    if (detail) step.detail = detail;
    return true;
  }
  return false;
}

export function finishAgentWork(
  messages: AgentMessage[],
  status: Exclude<AgentWork['status'], 'running'>,
  at = new Date().toISOString(),
  error?: string,
  usage?: TokenUsage,
) {
  // Steers share the active turn; finish the original request and its additions.
  let lastRunningWork: AgentWork | undefined;
  for (const message of messages) {
    const work = message.work;
    if (work?.status === 'running') {
      work.status = status;
      work.finishedAt = at;
      if (status === 'failed' && error) work.error = error;
      lastRunningWork = work;
    }
  }
  if (usage && lastRunningWork) {
    lastRunningWork.usage = usage;
  }
}

export function agentWorkHistory(messages: AgentMessage[], running: boolean): Map<string, AgentWork> {
  const result = new Map<string, AgentWork>();
  let request: AgentMessage | undefined;
  for (const message of messages) {
    if (message.role === 'user') {
      request = message;
      // Legacy timing is a visible estimate from saved message timestamps,
      // distinct from the measured start/end times on newer requests.
      result.set(message.id, message.work || { startedAt: message.createdAt, status: 'completed', estimated: true, steps: [] });
    } else if (request && !request.work && message.role === 'assistant') {
      const work = result.get(request.id)!;
      const start = Date.parse(work.startedAt), reply = Date.parse(message.createdAt);
      if (Number.isFinite(start) && Number.isFinite(reply) && reply >= start && (!work.finishedAt || reply >= Date.parse(work.finishedAt))) work.finishedAt = message.createdAt;
      if (message.phase === 'commentary') work.steps.push({ at: message.createdAt, label: message.text, kind: 'think' });
    }
  }
  if (request && !request.work && running) {
    const work = result.get(request.id)!;
    work.status = 'running'; work.finishedAt = undefined; work.estimated = false;
  }
  return result;
}

export function formatAgentWorkDuration(milliseconds: number, english = false) {
  if (!Number.isFinite(milliseconds)) return '';
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  if (seconds < 1) return english ? '<1s' : '不到 1 秒';
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60), rest = seconds % 60;
  return (english
    ? [hours && `${hours}h`, minutes && `${minutes}m`, (rest || !hours && !minutes) && `${rest}s`]
    : [hours && `${hours} 小时`, minutes && `${minutes} 分`, (rest || !hours && !minutes) && `${rest} 秒`]
  ).filter(Boolean).join(' ');
}
