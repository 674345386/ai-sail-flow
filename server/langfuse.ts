import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveProjectRoot } from './runtime-root';
import type { Project } from '../shared/domain';
import type { AgentState } from '../shared/intelligent-ui';
import type {
  AdoptedExternalSkill,
  LangfuseConfigStatus,
  LangfuseDevDashboard,
  LangfuseReferenceItem,
  LangfuseSpan,
  LangfuseSpanKind,
  LangfuseSpanStatus,
  LangfuseSwimlaneLane,
  LangfuseTrace,
  ProjectLangfuseSnapshot,
  ProjectTrajectory,
  TrajectoryEntry,
} from '../shared/langfuse';
import { listVideoSkillsWithState } from './video-skills';
import { summarizeTokenUsage, type TokenUsage } from '../shared/token-usage';

const projectRoot = resolveProjectRoot(import.meta.url);
function dataRoot(): string {
  return path.resolve(process.env.SOP_DATA_DIR || path.resolve(projectRoot, 'data'));
}
function configPath(): string {
  return path.join(dataRoot(), 'langfuse-config.json');
}
function tracesPath(): string {
  return path.join(dataRoot(), 'langfuse-traces.json');
}

interface StoredLangfuseConfig {
  enabled: boolean;
  baseUrl: string;
  publicKey: string;
  secretKey: string;
  lastSyncAt?: string;
  lastSyncError?: string;
  syncedCount?: number;
}

const DEFAULT_LANGFUSE_BASE_URL = 'https://cloud.langfuse.com';
const MAX_STORED_TRACES = 150;

function readStoredConfig(): StoredLangfuseConfig {
  let fileConfig: Partial<StoredLangfuseConfig> = {};
  try {
    fileConfig = JSON.parse(fs.readFileSync(configPath(), 'utf8')) as Partial<StoredLangfuseConfig>;
  } catch {
    // Use env fallback when no local config exists yet.
  }
  const baseUrl = (fileConfig.baseUrl || process.env.SOP_LANGFUSE_BASE_URL || process.env.LANGFUSE_BASE_URL || DEFAULT_LANGFUSE_BASE_URL).replace(/\/+$/, '');
  const publicKey = fileConfig.publicKey ?? process.env.SOP_LANGFUSE_PUBLIC_KEY ?? process.env.LANGFUSE_PUBLIC_KEY ?? '';
  const secretKey = fileConfig.secretKey ?? process.env.SOP_LANGFUSE_SECRET_KEY ?? process.env.LANGFUSE_SECRET_KEY ?? '';
  const configured = Boolean(baseUrl && publicKey && secretKey);
  const enabled = fileConfig.enabled !== undefined ? Boolean(fileConfig.enabled) : configured;
  return {
    enabled,
    baseUrl,
    publicKey,
    secretKey,
    lastSyncAt: fileConfig.lastSyncAt,
    lastSyncError: fileConfig.lastSyncError,
    syncedCount: fileConfig.syncedCount || 0,
  };
}

function writeStoredConfig(next: StoredLangfuseConfig): void {
  const dest = configPath();
  fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
  const temp = `${dest}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(temp, dest);
}

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return `${key.slice(0, 3)}***`;
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

export function langfuseConfigStatus(): LangfuseConfigStatus {
  const cfg = readStoredConfig();
  return {
    configured: Boolean(cfg.baseUrl && cfg.publicKey && cfg.secretKey),
    enabled: cfg.enabled,
    baseUrl: cfg.baseUrl,
    publicKeyMasked: maskKey(cfg.publicKey),
    hasSecretKey: Boolean(cfg.secretKey),
    lastSyncAt: cfg.lastSyncAt,
    lastSyncError: cfg.lastSyncError,
    syncedCount: cfg.syncedCount || 0,
  };
}

export function configureLangfuse(patch: { baseUrl?: string; publicKey?: string; secretKey?: string; enabled?: boolean }): LangfuseConfigStatus {
  const current = readStoredConfig();
  const next: StoredLangfuseConfig = {
    ...current,
    ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl.trim().replace(/\/+$/, '') || DEFAULT_LANGFUSE_BASE_URL } : {}),
    ...(patch.publicKey !== undefined ? { publicKey: patch.publicKey.trim() } : {}),
    ...(patch.secretKey !== undefined && patch.secretKey.trim() ? { secretKey: patch.secretKey.trim() } : {}),
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    lastSyncError: undefined,
  };
  writeStoredConfig(next);
  return langfuseConfigStatus();
}

export async function testLangfuseConnection(): Promise<{ ok: boolean; status?: number; message: string; baseUrl: string }> {
  const cfg = readStoredConfig();
  if (!cfg.baseUrl || !cfg.publicKey || !cfg.secretKey) {
    return { ok: false, message: '请先填写 Langfuse Base URL、Public Key 和 Secret Key。', baseUrl: cfg.baseUrl };
  }
  try {
    const auth = Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString('base64');
    const response = await fetch(`${cfg.baseUrl}/api/public/health`, {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, message: `Langfuse 健康检查返回 HTTP ${response.status}`, baseUrl: cfg.baseUrl };
    }
    return { ok: true, status: response.status, message: 'Langfuse 连接成功，后续执行轨迹将自动同步上报。', baseUrl: cfg.baseUrl };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : '无法连接到 Langfuse 服务。', baseUrl: cfg.baseUrl };
  }
}

let cachedTraces: LangfuseTrace[] | null = null;
const activeTracesByProject = new Map<string, LangfuseTrace>();
const activeTurnIndexByProject = new Map<string, number>();

function loadStoredTraces(): LangfuseTrace[] {
  if (cachedTraces) return cachedTraces;
  try {
    const raw = fs.readFileSync(tracesPath(), 'utf8');
    const parsed = JSON.parse(raw);
    cachedTraces = Array.isArray(parsed) ? (parsed as LangfuseTrace[]) : [];
  } catch {
    cachedTraces = [];
  }
  return cachedTraces;
}

let pendingTraceWriteTimer: NodeJS.Timeout | undefined;
let traceWriteChain: Promise<void> = Promise.resolve();
let traceWriteDirty = false;

function flushTracesAsync(): void {
  if (!traceWriteDirty || !cachedTraces) return;
  traceWriteDirty = false;
  const snapshot = cachedTraces;
  const dest = tracesPath();
  traceWriteChain = traceWriteChain.then(async () => {
    try {
      await fs.promises.mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
      const temp = `${dest}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
      await fs.promises.writeFile(temp, JSON.stringify(snapshot), { mode: 0o600 });
      await fs.promises.rename(temp, dest);
    } catch {
      // Non-blocking observability storage.
    }
  });
}

function persistTraces(traces: LangfuseTrace[]): void {
  cachedTraces = traces.slice(0, MAX_STORED_TRACES);
  traceWriteDirty = true;
  if (pendingTraceWriteTimer) return;
  // Coalesce bursty span updates and write off the main thread.
  pendingTraceWriteTimer = setTimeout(() => {
    pendingTraceWriteTimer = undefined;
    flushTracesAsync();
  }, 250);
  pendingTraceWriteTimer.unref?.();
}

async function ingestTraceToLangfuse(trace: LangfuseTrace): Promise<void> {
  const cfg = readStoredConfig();
  if (!cfg.enabled || !cfg.baseUrl || !cfg.publicKey || !cfg.secretKey) return;
  const now = new Date().toISOString();
  const batch: { id: string; type: string; timestamp: string; body: Record<string, unknown> }[] = [
    {
      id: randomUUID(),
      type: 'trace-create',
      timestamp: trace.startedAt || now,
      body: {
        id: trace.id,
        name: trace.name,
        sessionId: trace.projectId,
        input: trace.input,
        output: trace.output,
        tags: [...trace.loadedSkills.map((s) => `skill:${s}`), ...trace.toolsUsed.slice(0, 6).map((t) => `tool:${t}`)],
        metadata: {
          projectId: trace.projectId,
          projectTitle: trace.projectTitle,
          model: trace.model,
          provider: trace.provider,
          effort: trace.effort,
          instructionsVersion: trace.instructionsVersion,
          enabledSkills: trace.enabledSkills,
          loadedSkills: trace.loadedSkills,
          status: trace.status,
          ...(trace.tokenUsage ? { tokenUsage: trace.tokenUsage } : {}),
        },
      },
    },
  ];
  for (const span of trace.spans) {
    const isGeneration = span.kind === 'generation';
    batch.push({
      id: randomUUID(),
      type: isGeneration ? 'generation-create' : 'span-create',
      timestamp: span.startedAt || now,
      body: {
        id: span.id,
        traceId: trace.id,
        parentObservationId: span.parentSpanId,
        name: span.name,
        startTime: span.startedAt,
        endTime: span.endedAt,
        level: span.status === 'failed' ? 'ERROR' : 'DEFAULT',
        statusMessage: span.error,
        ...(isGeneration && span.model ? { model: span.model } : {}),
        input: span.prompt ?? span.input,
        output: span.output ?? (span.mediaUrl ? { mediaUrl: span.mediaUrl, mediaType: span.mediaType } : undefined),
        metadata: {
          kind: span.kind,
          lane: span.lane,
          toolName: span.toolName,
          skillId: span.skillId,
          skillTitle: span.skillTitle,
          mode: span.mode,
          resolution: span.resolution,
          aspectRatio: span.aspectRatio,
          qc: span.qc,
          ...(span.metadata || {}),
        },
      },
    });
  }
  try {
    const auth = Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString('base64');
    const response = await fetch(`${cfg.baseUrl}/api/public/ingestion`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status} ${text.slice(0, 160)}`);
    }
    trace.externalSynced = true;
    trace.externalUrl = `${cfg.baseUrl}/trace/${encodeURIComponent(trace.id)}`;
    trace.syncError = undefined;
    writeStoredConfig({ ...cfg, lastSyncAt: new Date().toISOString(), lastSyncError: undefined, syncedCount: (cfg.syncedCount || 0) + 1 });
    persistTraces([trace, ...loadStoredTraces().filter((t) => t.id !== trace.id)]);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Langfuse 上报失败';
    trace.externalSynced = false;
    trace.syncError = message;
    writeStoredConfig({ ...cfg, lastSyncError: message });
    persistTraces([trace, ...loadStoredTraces().filter((t) => t.id !== trace.id)]);
  }
}

function classifyTool(toolName?: string, detail?: string): { kind: LangfuseSpanKind; lane: LangfuseSwimlaneLane; skillId?: string } {
  const builtinMatch = detail?.match(/builtin:\/\/([\w-]+)/i);
  const skillId = builtinMatch?.[1];
  const name = (toolName || '').toLowerCase();
  if (name === 'read_experiment_method' || name === 'discover_experiment_methods' || name === 'import_experiment_skill' || name === 'read_skill_reference' || skillId) {
    return { kind: 'skill', lane: 'skill', skillId };
  }
  if (name.includes('generate_image') || name.includes('generate_video') || name.includes('generate_minimax') || name.includes('generate_first_last') || name.includes('generate_grid')) {
    return { kind: 'generation', lane: 'generation' };
  }
  if (name.includes('inspect_artifact_quality') || name.includes('compose_video') || name.includes('ffmpeg_skill') || name.includes('animatic')) {
    return { kind: name.includes('quality') ? 'qc' : 'compose', lane: 'qc' };
  }
  return { kind: 'tool', lane: 'tool' };
}

function compactOneLine(value: unknown, maxLen = 180): string {
  if (value === undefined || value === null) return '';
  const text = typeof value === 'string' ? value : (() => {
    try { return JSON.stringify(value); } catch { return String(value); }
  })();
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

export function startLangfuseTrace(params: {
  projectId: string;
  projectTitle: string;
  prompt: string;
  model?: string;
  provider?: string;
  effort?: string;
  instructionsVersion?: string;
  turnIndex?: number;
  systemPrompt?: string;
  contextSnippets?: { source: string; title: string; content: string }[];
}): LangfuseTrace {
  const enabledSkills = listVideoSkillsWithState().filter((s) => s.enabled).map((s) => s.id);
  const now = new Date().toISOString();
  const turnIndex = Math.max(1, params.turnIndex || 1);
  activeTurnIndexByProject.set(params.projectId, turnIndex);

  const trajectoryEntries: TrajectoryEntry[] = [];
  if (turnIndex === 1 && params.systemPrompt) {
    trajectoryEntries.push({
      id: `sys-${randomUUID()}`,
      turnIndex: 0,
      role: 'system',
      track: 'input',
      title: 'Initial System Prompt',
      preview: params.systemPrompt.slice(0, 6000),
      source: `developer-instructions (${params.instructionsVersion || 'default'})`,
      status: 'completed',
      startedAt: now,
      endedAt: now,
      durationMs: 0,
      model: params.model,
      raw: { instructionsVersion: params.instructionsVersion, length: params.systemPrompt.length, content: params.systemPrompt.slice(0, 12000) },
    });
  }
  for (const snippet of params.contextSnippets || []) {
    if (!snippet.content.trim()) continue;
    trajectoryEntries.push({
      id: `ctx-${randomUUID()}`,
      turnIndex,
      role: 'context',
      track: 'input',
      title: snippet.title,
      preview: snippet.content.slice(0, 4000),
      source: snippet.source,
      status: 'completed',
      startedAt: now,
      endedAt: now,
      durationMs: 0,
      raw: snippet,
    });
  }
  trajectoryEntries.push({
    id: `usr-${randomUUID()}`,
    turnIndex,
    role: 'user',
    track: 'input',
    title: compactOneLine(params.prompt, 160) || '用户指令输入',
    preview: params.prompt,
    source: 'user-message',
    status: 'completed',
    startedAt: now,
    endedAt: now,
    durationMs: 0,
    input: params.prompt,
    raw: { role: 'user', prompt: params.prompt },
  });

  const trace: LangfuseTrace = {
    id: randomUUID(),
    projectId: params.projectId,
    projectTitle: params.projectTitle,
    sessionId: params.projectId,
    name: params.prompt.trim().slice(0, 64) || 'Agent 对话轮次',
    status: 'running',
    startedAt: now,
    model: params.model,
    provider: params.provider,
    effort: params.effort,
    instructionsVersion: params.instructionsVersion,
    enabledSkills,
    loadedSkills: [],
    toolsUsed: [],
    input: params.prompt,
    spans: [
      {
        id: randomUUID(),
        traceId: '',
        name: '用户指令输入',
        kind: 'turn',
        lane: 'input',
        status: 'completed',
        startedAt: now,
        endedAt: now,
        durationMs: 0,
        prompt: params.prompt,
      },
    ],
    trajectoryEntries,
    source: 'live',
  };
  trace.spans[0]!.traceId = trace.id;
  activeTracesByProject.set(params.projectId, trace);
  return trace;
}

export function recordLangfuseAssistantStart(projectId: string, params: {
  itemId?: string;
  kind: 'reasoning' | 'message';
  text?: string;
  model?: string;
}): void {
  const trace = activeTracesByProject.get(projectId);
  if (!trace) return;
  const entries = (trace.trajectoryEntries ??= []);
  const entryId = params.itemId ? `ast-${params.itemId}` : `ast-${randomUUID()}`;
  const existing = entries.find((entry) => entry.id === entryId);
  if (existing) {
    if (params.text) {
      existing.title = compactOneLine(params.text, 160) || existing.title;
      existing.preview = params.text.slice(0, 6000);
    }
    return;
  }
  const now = new Date().toISOString();
  const turnIndex = activeTurnIndexByProject.get(projectId) || 1;
  entries.push({
    id: entryId,
    turnIndex,
    role: 'assistant',
    track: 'model',
    title: compactOneLine(params.text, 160) || (params.kind === 'reasoning' ? 'Reasoning…' : 'Generating response…'),
    preview: params.text?.slice(0, 6000),
    source: params.kind === 'reasoning' ? 'model-reasoning' : 'assistant-message',
    status: 'running',
    startedAt: now,
    durationMs: 0,
    model: params.model || trace.model,
    raw: { kind: params.kind, itemId: params.itemId, text: params.text },
  });
}

export function recordLangfuseAssistantEnd(projectId: string, itemId?: string, patch?: {
  kind?: 'reasoning' | 'message';
  text?: string;
  status?: LangfuseSpanStatus;
}): void {
  const trace = activeTracesByProject.get(projectId);
  if (!trace) return;
  const entries = (trace.trajectoryEntries ??= []);
  const entryId = itemId ? `ast-${itemId}` : '';
  let entry = entryId ? entries.find((item) => item.id === entryId) : undefined;
  const now = new Date().toISOString();
  if (!entry) {
    const turnIndex = activeTurnIndexByProject.get(projectId) || 1;
    entry = {
      id: entryId || `ast-${randomUUID()}`,
      turnIndex,
      role: 'assistant',
      track: 'model',
      title: compactOneLine(patch?.text, 160) || (patch?.kind === 'reasoning' ? 'Reasoning' : '(tool call only)'),
      preview: patch?.text?.slice(0, 6000),
      source: patch?.kind === 'reasoning' ? 'model-reasoning' : 'assistant-message',
      status: patch?.status || 'completed',
      startedAt: now,
      endedAt: now,
      durationMs: 0,
      model: trace.model,
      raw: { kind: patch?.kind || 'message', itemId, text: patch?.text },
    };
    entries.push(entry);
    return;
  }
  entry.endedAt = now;
  entry.durationMs = Math.max(0, Date.parse(now) - Date.parse(entry.startedAt));
  entry.status = patch?.status || 'completed';
  if (patch?.text) {
    entry.title = compactOneLine(patch.text, 160) || entry.title;
    entry.preview = patch.text.slice(0, 6000);
    entry.raw = { ...(typeof entry.raw === 'object' && entry.raw ? entry.raw : {}), text: patch.text };
  }
}

export function recordLangfuseToolStart(projectId: string, params: {
  itemId?: string;
  name: string;
  toolName?: string;
  detail?: string;
  input?: unknown;
}): void {
  const trace = activeTracesByProject.get(projectId);
  if (!trace) return;
  const now = new Date().toISOString();
  const classified = classifyTool(params.toolName, params.detail);
  const skillMeta = classified.skillId ? listVideoSkillsWithState().find((s) => s.id === classified.skillId) : undefined;
  const spanId = params.itemId || randomUUID();
  const existing = trace.spans.find((s) => s.id === spanId);
  if (existing) {
    existing.name = params.name;
    if (params.detail && !existing.input) existing.input = params.detail;
  } else {
    const span: LangfuseSpan = {
      id: spanId,
      traceId: trace.id,
      name: params.name,
      kind: classified.kind,
      lane: classified.lane,
      status: 'running',
      startedAt: now,
      toolName: params.toolName,
      skillId: classified.skillId,
      skillTitle: skillMeta?.title,
      input: params.input ?? params.detail,
    };
    trace.spans.push(span);
  }
  if (params.toolName && !trace.toolsUsed.includes(params.toolName)) trace.toolsUsed.push(params.toolName);
  if (classified.skillId && !trace.loadedSkills.includes(classified.skillId)) trace.loadedSkills.push(classified.skillId);

  const entries = (trace.trajectoryEntries ??= []);
  const entryId = `tool-${spanId}`;
  if (!entries.some((item) => item.id === entryId)) {
    const turnIndex = activeTurnIndexByProject.get(projectId) || 1;
    const argPreview = compactOneLine(params.input ?? params.detail, 120);
    const toolDisplay = params.toolName || params.name;
    entries.push({
      id: entryId,
      turnIndex,
      role: 'tool',
      track: 'tools',
      title: argPreview ? `${toolDisplay}  ${argPreview}` : toolDisplay,
      preview: argPreview || params.name,
      source: params.toolName ? `mcp:${params.toolName}` : 'tool-call',
      status: 'running',
      startedAt: now,
      durationMs: 0,
      toolName: params.toolName || params.name,
      skillId: classified.skillId,
      skillTitle: skillMeta?.title,
      input: params.input ?? params.detail,
      raw: { tool: params.toolName, label: params.name, input: params.input ?? params.detail },
    });
  }
}

export function recordLangfuseToolEnd(projectId: string, itemId?: string, patch?: { status?: LangfuseSpanStatus; output?: unknown; detail?: string; error?: string }): void {
  const trace = activeTracesByProject.get(projectId);
  if (!trace || !itemId) return;
  const now = new Date().toISOString();
  const span = trace.spans.find((s) => s.id === itemId);
  if (span) {
    span.endedAt = now;
    span.durationMs = Math.max(0, Date.parse(now) - Date.parse(span.startedAt));
    span.status = patch?.status || 'completed';
    if (patch?.output !== undefined) span.output = patch.output;
    if (patch?.detail && !span.output) span.output = patch.detail;
    if (patch?.error) span.error = patch.error;
    const skillMatch = typeof patch?.detail === 'string' ? patch.detail.match(/builtin:\/\/([\w-]+)/i) : null;
    if (skillMatch?.[1] && !span.skillId) {
      span.skillId = skillMatch[1];
      span.lane = 'skill';
      span.kind = 'skill';
      const meta = listVideoSkillsWithState().find((s) => s.id === skillMatch[1]);
      if (meta) span.skillTitle = meta.title;
      if (!trace.loadedSkills.includes(skillMatch[1])) trace.loadedSkills.push(skillMatch[1]);
    }
  }
  const entry = trace.trajectoryEntries?.find((item) => item.id === `tool-${itemId}`);
  if (entry) {
    entry.endedAt = now;
    entry.durationMs = Math.max(0, Date.parse(now) - Date.parse(entry.startedAt));
    entry.status = patch?.status || 'completed';
    if (patch?.output !== undefined) entry.output = patch.output;
    else if (patch?.detail && entry.output === undefined) entry.output = patch.detail;
    if (patch?.error) entry.error = patch.error;
    const outSummary = compactOneLine(entry.output, 90);
    if (outSummary && !entry.title.includes('→')) {
      entry.title = `${entry.title}  →  ${outSummary}`;
    }
    entry.raw = {
      ...(typeof entry.raw === 'object' && entry.raw ? entry.raw : {}),
      output: entry.output,
      error: entry.error,
      durationMs: entry.durationMs,
    };
  }
}

export function finishLangfuseTrace(projectId: string, params: { status: LangfuseSpanStatus; output?: string; error?: string; tokenUsage?: TokenUsage }): void {
  const trace = activeTracesByProject.get(projectId);
  if (!trace) return;
  activeTracesByProject.delete(projectId);
  const now = new Date().toISOString();
  trace.status = params.status;
  trace.endedAt = now;
  trace.durationMs = Math.max(0, Date.parse(now) - Date.parse(trace.startedAt));
  if (params.output) trace.output = params.output.slice(0, 4000);
  if (params.tokenUsage) trace.tokenUsage = params.tokenUsage;
  for (const span of trace.spans) {
    if (span.status === 'running') {
      span.status = params.status;
      span.endedAt = now;
      span.durationMs = Math.max(0, Date.parse(now) - Date.parse(span.startedAt));
    }
  }
  for (const entry of trace.trajectoryEntries || []) {
    if (entry.status === 'running') {
      entry.status = params.status;
      entry.endedAt = now;
      entry.durationMs = Math.max(0, Date.parse(now) - Date.parse(entry.startedAt));
    }
  }
  persistTraces([trace, ...loadStoredTraces().filter((t) => t.id !== trace.id)]);
  void ingestTraceToLangfuse(trace);
}

function synthesizeProjectTraces(project: Project, agentState: AgentState): LangfuseTrace[] {
  const allSkills = listVideoSkillsWithState();
  const skillMap = new Map(allSkills.map((s) => [s.id, s]));
  const enabledSkills = allSkills.filter((s) => s.enabled).map((s) => s.id);
  const graph = agentState.experiment;
  const spans: LangfuseSpan[] = [];
  const toolsUsed = new Set<string>();
  const loadedSkills = new Set<string>();

  const latestUser = [...agentState.messages].reverse().find((m) => m.role === 'user');
  const firstUser = agentState.messages.find((m) => m.role === 'user');
  const traceId = `project-trace-${project.id}`;
  const startedAt = firstUser?.createdAt || project.createdAt || new Date().toISOString();

  for (const msg of agentState.messages) {
    if (msg.role !== 'user') continue;
    spans.push({
      id: `turn-${msg.id}`,
      traceId,
      name: msg.text.trim().slice(0, 48) || '用户请求',
      kind: 'turn',
      lane: 'input',
      status: msg.work?.status === 'running' ? 'running' : msg.work?.status === 'failed' ? 'failed' : 'completed',
      startedAt: msg.createdAt,
      endedAt: msg.work?.finishedAt || msg.createdAt,
      durationMs: msg.work?.finishedAt ? Math.max(0, Date.parse(msg.work.finishedAt) - Date.parse(msg.createdAt)) : undefined,
      prompt: msg.text,
    });
    for (const [idx, step] of (msg.work?.steps || []).entries()) {
      if (step.kind === 'status' || step.kind === 'think' || step.kind === 'reply') continue;
      const skillMatch = `${step.label} ${step.detail || ''}`.match(/builtin:\/\/([\w-]+)/i);
      const skillId = skillMatch?.[1];
      const nextStep = msg.work?.steps?.[idx + 1];
      const endAt = nextStep?.at || msg.work?.finishedAt || step.at;
      const dur = Math.max(0, Date.parse(endAt) - Date.parse(step.at));
      const isSkill = Boolean(skillId) || /阅读方法|寻找创作方法|Skill/i.test(step.label);
      const isGen = /生成图片|生成视频|MiniMax H3|首尾帧|分镜视频/i.test(step.label);
      const isQc = /质检|拼接|FFmpeg|预演/i.test(step.label);
      const lane: LangfuseSwimlaneLane = isSkill ? 'skill' : isGen ? 'generation' : isQc ? 'qc' : 'tool';
      const kind: LangfuseSpanKind = isSkill ? 'skill' : isGen ? 'generation' : isQc ? 'qc' : 'tool';
      if (skillId) loadedSkills.add(skillId);
      const guessedTool = isSkill
        ? (step.label.includes('寻找') ? 'discover_experiment_methods' : 'read_experiment_method')
        : step.label.includes('生成图片') ? 'generate_image'
        : step.label.includes('首尾帧') ? 'generate_first_last_frame_video'
        : step.label.includes('MiniMax') || step.label.includes('生成视频') ? 'generate_video'
        : step.label.includes('质检') ? 'inspect_artifact_quality'
        : step.label.includes('拼接') ? 'compose_video'
        : step.label.replace(/…$/, '');
      toolsUsed.add(guessedTool);
      spans.push({
        id: step.itemId || `step-${msg.id}-${idx}`,
        traceId,
        parentSpanId: `turn-${msg.id}`,
        name: step.label.replace(/…$/, ''),
        kind,
        lane,
        status: 'completed',
        startedAt: step.at,
        endedAt: endAt,
        durationMs: dur,
        toolName: guessedTool,
        skillId,
        skillTitle: skillId ? skillMap.get(skillId)?.title : undefined,
        input: step.detail,
      });
    }
  }

  for (const proposal of graph?.proposals || []) {
    for (const route of proposal.routes || []) {
      for (const source of route.sources || []) {
        if (source.kind === 'builtin-skill' && source.referenceId) {
          const sid = source.referenceId.replace(/^builtin:\/\//i, '');
          loadedSkills.add(sid);
          if (!spans.some((s) => s.skillId === sid)) {
            const meta = skillMap.get(sid);
            spans.push({
              id: `skill-${sid}`,
              traceId,
              name: meta ? `加载 Skill · ${meta.title}` : `加载 Skill · ${sid}`,
              kind: 'skill',
              lane: 'skill',
              status: 'completed',
              startedAt: proposal.createdAt || startedAt,
              endedAt: proposal.createdAt || startedAt,
              durationMs: 0,
              toolName: 'read_experiment_method',
              skillId: sid,
              skillTitle: meta?.title || sid,
              input: `builtin://${sid}`,
            });
          }
        }
      }
    }
  }

  for (const img of project.agentImages || []) {
    toolsUsed.add('generate_image');
    const refs: LangfuseReferenceItem[] = (img.referenceIds || []).map((rid) => {
      const asset = project.assets.find((a) => a.id === rid);
      return { id: rid, name: asset?.name || rid, url: asset?.url };
    });
    spans.push({
      id: `img-${img.id}`,
      traceId,
      name: img.productionSceneIndex ? `生成场景 ${img.productionSceneIndex} 关键帧` : '生成图片',
      kind: 'generation',
      lane: 'generation',
      status: img.status === 'failed' ? 'failed' : img.status === 'running' ? 'running' : 'completed',
      startedAt: img.createdAt,
      endedAt: img.createdAt,
      toolName: 'generate_image',
      model: img.model,
      resolution: img.width && img.height ? `${img.width}×${img.height}` : img.size,
      aspectRatio: img.aspectRatio,
      width: img.width,
      height: img.height,
      prompt: img.prompt,
      mediaUrl: img.url,
      mediaType: 'image',
      references: refs,
      error: img.error,
    });
  }

  for (const vid of project.generatedVideos || []) {
    const toolName = vid.model === 'h3-video-frames' ? 'generate_first_last_frame_video' : 'generate_video';
    toolsUsed.add(toolName);
    const matchingNode = graph?.nodes.find((n) => n.sourceId === vid.id);
    const qc = matchingNode?.qualityCheck;
    const refs: LangfuseReferenceItem[] = (vid.referenceMedia || []).map((ref) => ({
      id: ref.id,
      name: ref.name,
      url: ref.url,
      role: ref.role,
    }));
    const startTs = vid.startedAt || startedAt;
    const endTs = vid.finishedAt;
    const dur = vid.minimax?.details?.totalTimeMs ?? (endTs ? Math.max(0, Date.parse(endTs) - Date.parse(startTs)) : undefined);
    const sid = vid.model === 'h3-video-frames' ? 'asset-keyframe-i2v' : vid.mode === 'r2v' ? 'ingredients-r2v' : 'direct-t2v';
    spans.push({
      id: `vid-${vid.id}`,
      traceId,
      name: matchingNode?.title || `${vid.model || vid.provider} 视频生成`,
      kind: 'generation',
      lane: 'generation',
      status: vid.status === 'failed' ? 'failed' : vid.status === 'running' ? 'running' : 'completed',
      startedAt: startTs,
      endedAt: endTs,
      durationMs: dur,
      toolName,
      skillId: sid,
      skillTitle: skillMap.get(sid)?.title,
      model: vid.model || vid.provider,
      mode: vid.mode,
      resolution: vid.resolution,
      aspectRatio: vid.aspectRatio,
      width: vid.width,
      height: vid.height,
      prompt: vid.prompt,
      mediaUrl: vid.url,
      mediaType: 'video',
      references: refs,
      qc: qc ? { verdict: qc.status, score: qc.score, issues: qc.issues, suggestion: qc.suggestion } : undefined,
      metadata: {
        provider: vid.provider,
        duration: vid.duration,
        optimizePrompt: vid.minimax?.optimizePrompt,
        generateAudio: vid.minimax?.generateAudio,
      },
      error: vid.error,
    });
    if (qc) {
      toolsUsed.add('inspect_artifact_quality');
      spans.push({
        id: `qc-${vid.id}`,
        traceId,
        parentSpanId: `vid-${vid.id}`,
        name: `VLM 质检 · ${qc.status.toUpperCase()}${qc.score !== undefined ? ` (${qc.score})` : ''}`,
        kind: 'qc',
        lane: 'qc',
        status: qc.status === 'fail' ? 'failed' : 'completed',
        startedAt: qc.checkedAt || endTs || startTs,
        endedAt: qc.checkedAt || endTs || startTs,
        durationMs: 0,
        toolName: 'inspect_artifact_quality',
        qc: { verdict: qc.status, score: qc.score, issues: qc.issues, suggestion: qc.suggestion },
      });
    }
  }

  for (const comp of project.composedVideos || []) {
    toolsUsed.add('compose_video');
    spans.push({
      id: `comp-${comp.id}`,
      traceId,
      name: '成片拼接导出',
      kind: 'compose',
      lane: 'qc',
      status: 'completed',
      startedAt: comp.startedAt || startedAt,
      endedAt: comp.finishedAt || comp.startedAt || startedAt,
      durationMs: comp.startedAt && comp.finishedAt ? Math.max(0, Date.parse(comp.finishedAt) - Date.parse(comp.startedAt)) : undefined,
      toolName: 'compose_video',
      mediaUrl: comp.url,
      mediaType: 'video',
      metadata: { duration: comp.duration, clipCount: comp.sourceVideoIds?.length },
    });
  }

  if (!spans.length) return [];
  spans.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const lastEnded = spans.map((s) => s.endedAt || s.startedAt).sort().at(-1);
  const overallStatus: LangfuseSpanStatus = agentState.status === 'running'
    ? 'running'
    : agentState.status === 'failed'
      ? 'failed'
      : 'completed';
  return [
    {
      id: traceId,
      projectId: project.id,
      projectTitle: project.title,
      sessionId: project.id,
      name: latestUser?.text.trim().slice(0, 64) || project.title,
      status: overallStatus,
      startedAt,
      endedAt: overallStatus === 'running' ? undefined : lastEnded,
      durationMs: lastEnded ? Math.max(0, Date.parse(lastEnded) - Date.parse(startedAt)) : undefined,
      model: agentState.model,
      provider: agentState.provider,
      effort: agentState.effort,
      instructionsVersion: agentState.instructionsVersion,
      enabledSkills,
      loadedSkills: [...loadedSkills],
      toolsUsed: [...toolsUsed],
      input: latestUser?.text,
      spans,
      source: 'synthesized',
    },
  ];
}

function buildProjectTrajectory(project: Project, agentState: AgentState, traces: LangfuseTrace[]): ProjectTrajectory {
  const allSkills = listVideoSkillsWithState();
  const skillMap = new Map(allSkills.map((s) => [s.id, s]));
  const enabledSkills = allSkills.filter((s) => s.enabled);

  // Check if we have rich live/stored trajectory entries across recorded traces for this project.
  const recordedTraces = traces
    .filter((t) => t.source === 'live' && t.trajectoryEntries?.length)
    .slice()
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

  const recordedByTurn = new Map<number, TrajectoryEntry[]>();
  let recordedSystemEntry: TrajectoryEntry | undefined;
  for (const trace of recordedTraces) {
    for (const entry of trace.trajectoryEntries || []) {
      if (entry.turnIndex === 0 && entry.role === 'system') {
        recordedSystemEntry ??= entry;
      } else {
        const list = recordedByTurn.get(entry.turnIndex) || [];
        list.push(entry);
        recordedByTurn.set(entry.turnIndex, list);
      }
    }
  }

  const entries: TrajectoryEntry[] = [];
  const firstCreatedAt = agentState.messages[0]?.createdAt || project.createdAt || new Date().toISOString();

  // Session-level SYSTEM entry
  if (recordedSystemEntry) {
    entries.push(recordedSystemEntry);
  } else if (agentState.messages.length > 0) {
    entries.push({
      id: `sys-${project.id}`,
      turnIndex: 0,
      role: 'system',
      track: 'input',
      title: 'Initial System Prompt',
      preview: `AI Creative Lab System Prompt (${agentState.instructionsVersion || 'default'})\nModel: ${agentState.model || 'default'} · Effort: ${agentState.effort || 'default'}\nEnabled Skills: ${enabledSkills.map((s) => s.id).join(', ') || 'none'}`,
      source: `developer-instructions (${agentState.instructionsVersion || 'default'})`,
      status: 'completed',
      startedAt: firstCreatedAt,
      endedAt: firstCreatedAt,
      durationMs: 0,
      model: agentState.model,
      raw: {
        instructionsVersion: agentState.instructionsVersion,
        model: agentState.model,
        provider: agentState.provider,
        effort: agentState.effort,
        enabledSkills: enabledSkills.map((s) => s.id),
      },
    });
  }

  let turnIndex = 0;
  for (let mIdx = 0; mIdx < agentState.messages.length; mIdx++) {
    const msg = agentState.messages[mIdx];
    if (msg.role === 'event') {
      entries.push({
        id: `evt-${msg.id}`,
        turnIndex: Math.max(1, turnIndex),
        role: 'context',
        track: 'input',
        title: compactOneLine(msg.text, 160),
        preview: msg.text,
        source: 'workspace-event',
        status: 'completed',
        startedAt: msg.createdAt,
        endedAt: msg.createdAt,
        durationMs: 0,
        raw: msg,
      });
      continue;
    }

    if (msg.role === 'user') {
      turnIndex += 1;
      const recorded = recordedByTurn.get(turnIndex);
      if (recorded?.length) {
        entries.push(...recorded);
        continue;
      }

      const attachmentCount = (msg.images?.length || 0) + (msg.videos?.length || 0) + (msg.audios?.length || 0);
      if (attachmentCount > 0) {
        const names = [
          ...(msg.images || []).map((a) => `Image: ${a.name}`),
          ...(msg.videos || []).map((a) => `Video: ${a.name}`),
          ...(msg.audios || []).map((a) => `Audio: ${a.name}`),
        ];
        entries.push({
          id: `ctx-att-${msg.id}`,
          turnIndex,
          role: 'context',
          track: 'input',
          title: `Attached media (${attachmentCount}): ${names.join(', ')}`,
          preview: names.join('\n'),
          source: 'attachments-context',
          status: 'completed',
          startedAt: msg.createdAt,
          endedAt: msg.createdAt,
          durationMs: 0,
          raw: { images: msg.images, videos: msg.videos, audios: msg.audios },
        });
      }

      entries.push({
        id: `usr-${msg.id}`,
        turnIndex,
        role: 'user',
        track: 'input',
        title: attachmentCount > 0
          ? `[${attachmentCount} 附件] ${compactOneLine(msg.text, 140)}`
          : compactOneLine(msg.text, 160) || '用户消息',
        preview: msg.text,
        source: 'user-message',
        status: 'completed',
        startedAt: msg.createdAt,
        endedAt: msg.createdAt,
        durationMs: 0,
        input: msg.text,
        raw: { id: msg.id, role: 'user', text: msg.text, createdAt: msg.createdAt },
      });

      const steps = msg.work?.steps || [];
      for (let sIdx = 0; sIdx < steps.length; sIdx++) {
        const step = steps[sIdx];
        if (step.kind === 'status') continue;
        const nextAt = steps[sIdx + 1]?.at || msg.work?.finishedAt || step.at;
        const dur = Math.max(0, Date.parse(nextAt) - Date.parse(step.at));
        const cleanLabel = step.label.replace(/…$/, '').trim();

        if (step.kind === 'think' || step.kind === 'reply') {
          const text = step.detail?.trim() || cleanLabel;
          entries.push({
            id: `ast-${msg.id}-${sIdx}`,
            turnIndex,
            role: 'assistant',
            track: 'model',
            title: compactOneLine(text, 160),
            preview: text,
            source: step.kind === 'think' ? 'model-reasoning' : 'assistant-message',
            status: 'completed',
            startedAt: step.at,
            endedAt: nextAt,
            durationMs: dur,
            model: agentState.model,
            raw: step,
          });
        } else {
          const skillMatch = `${step.label} ${step.detail || ''}`.match(/builtin:\/\/([\w-]+)/i);
          const skillId = skillMatch?.[1];
          const detailLine = compactOneLine(step.detail, 110);
          entries.push({
            id: step.itemId ? `tool-${step.itemId}-${sIdx}` : `tool-${msg.id}-${sIdx}`,
            turnIndex,
            role: 'tool',
            track: 'tools',
            title: detailLine ? `${cleanLabel}  ${detailLine}` : cleanLabel,
            preview: step.detail || cleanLabel,
            source: step.kind === 'command' ? 'command-execution' : step.kind === 'search' ? 'web-search' : step.kind === 'fetch' ? 'web-fetch' : `tool:${cleanLabel}`,
            status: 'completed',
            startedAt: step.at,
            endedAt: nextAt,
            durationMs: dur,
            toolName: cleanLabel,
            skillId,
            skillTitle: skillId ? skillMap.get(skillId)?.title : undefined,
            input: step.detail,
            raw: step,
          });
        }
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const currentTurn = Math.max(1, turnIndex);
      // Avoid duplicating if already captured by recorded live trace for this turn.
      const recorded = recordedByTurn.get(currentTurn);
      const alreadyHasFinal = recorded?.some((entry) => entry.role === 'assistant' && entry.source === 'assistant-message' && entry.preview?.slice(0, 60) === msg.text.slice(0, 60));
      if (!alreadyHasFinal) {
        entries.push({
          id: `ast-msg-${msg.id}`,
          turnIndex: currentTurn,
          role: 'assistant',
          track: 'model',
          title: compactOneLine(msg.text, 160) || '(assistant reply)',
          preview: msg.text,
          source: msg.phase === 'commentary' ? 'assistant-commentary' : 'assistant-message',
          status: 'completed',
          startedAt: msg.createdAt,
          endedAt: msg.createdAt,
          durationMs: 0,
          model: agentState.model,
          output: msg.text,
          raw: { id: msg.id, phase: msg.phase, text: msg.text, createdAt: msg.createdAt },
        });
      }
    }
  }

  // Enrich with generated images/videos media previews if not already represented
  const mediaTargets = [
    ...(project.agentImages || []).map((img) => ({
      id: `media-img-${img.id}`,
      toolName: 'generate_image',
      title: `generate_image  ${compactOneLine(img.prompt, 100)}`,
      preview: img.prompt,
      startedAt: img.createdAt,
      endedAt: img.createdAt,
      durationMs: 0,
      status: (img.status === 'failed' ? 'failed' : img.status === 'running' ? 'running' : 'completed') as LangfuseSpanStatus,
      model: img.model,
      mediaUrl: img.url,
      mediaType: 'image' as const,
      error: img.error,
      raw: img,
    })),
    ...(project.generatedVideos || []).map((vid) => ({
      id: `media-vid-${vid.id}`,
      toolName: vid.model || vid.provider || 'generate_video',
      title: `${vid.model || 'generate_video'}  ${compactOneLine(vid.prompt, 100)}`,
      preview: vid.prompt,
      startedAt: vid.startedAt || firstCreatedAt,
      endedAt: vid.finishedAt,
      durationMs: vid.minimax?.details?.totalTimeMs ?? (vid.startedAt && vid.finishedAt ? Math.max(0, Date.parse(vid.finishedAt) - Date.parse(vid.startedAt)) : 0),
      status: (vid.status === 'failed' ? 'failed' : vid.status === 'running' ? 'running' : 'completed') as LangfuseSpanStatus,
      model: vid.model || vid.provider,
      mediaUrl: vid.url,
      mediaType: 'video' as const,
      error: vid.error,
      raw: vid,
    })),
  ];

  // Attach mediaUrl onto matching tool entries or append to the latest turn
  for (const media of mediaTargets) {
    const match = entries.find((e) => e.role === 'tool' && !e.mediaUrl && (e.toolName?.includes('图片') && media.mediaType === 'image' || e.toolName?.includes('视频') && media.mediaType === 'video'));
    if (match) {
      match.mediaUrl = media.mediaUrl;
      match.mediaType = media.mediaType;
      match.model = match.model || media.model;
      if (media.durationMs > match.durationMs) match.durationMs = media.durationMs;
      if (media.error && !match.error) match.error = media.error;
    } else if (turnIndex > 0) {
      entries.push({
        id: media.id,
        turnIndex,
        role: 'tool',
        track: 'tools',
        title: media.title,
        preview: media.preview,
        source: `media:${media.toolName}`,
        status: media.status,
        startedAt: media.startedAt,
        endedAt: media.endedAt,
        durationMs: media.durationMs,
        toolName: media.toolName,
        model: media.model,
        mediaUrl: media.mediaUrl,
        mediaType: media.mediaType,
        error: media.error,
        raw: media.raw,
      });
    }
  }

  const toolCallCount = entries.filter((e) => e.role === 'tool').length;
  const stepCount = entries.filter((e) => e.role === 'assistant' || e.role === 'tool').length;
  const totalDurationMs = entries.reduce((sum, e) => sum + Math.max(0, e.durationMs || 0), 0);

  return {
    turnCount: turnIndex,
    stepCount,
    toolCallCount,
    totalDurationMs,
    entries,
  };
}

export function buildProjectLangfuseSnapshot(project: Project, agentState: AgentState): ProjectLangfuseSnapshot {
  const skills = listVideoSkillsWithState();
  const adoptedSkills: AdoptedExternalSkill[] = (agentState.experiment?.assetReferences || []).map((ref) => ({
    id: ref.id,
    assetId: ref.assetId,
    releaseId: ref.releaseId,
    name: ref.name,
    workspace: ref.workspace,
  }));
  const liveActive = activeTracesByProject.get(project.id);
  const stored = loadStoredTraces().filter((t) => t.projectId === project.id);
  const synthesized = synthesizeProjectTraces(project, agentState);
  const traces: LangfuseTrace[] = [
    ...(liveActive ? [liveActive] : []),
    ...stored,
    ...synthesized,
  ];
  const liveUsages = [...(liveActive ? [liveActive] : []), ...stored].map((t) => t.tokenUsage);
  const fallbackUsages = agentState.messages
    .filter((m) => m.role === 'user')
    .map((m) => m.work?.usage);
  const rawTokenSummary = summarizeTokenUsage(liveUsages.some(Boolean) ? liveUsages : fallbackUsages);
  const tokenSummary = rawTokenSummary.turns > 0 ? rawTokenSummary : undefined;
  return {
    projectId: project.id,
    projectTitle: project.title,
    agentStatus: agentState.status,
    model: agentState.model,
    provider: agentState.provider,
    effort: agentState.effort,
    instructionsVersion: agentState.instructionsVersion,
    skills,
    adoptedSkills,
    traces,
    trajectory: buildProjectTrajectory(project, agentState, traces),
    tokenSummary,
    langfuse: langfuseConfigStatus(),
  };
}

export function buildLangfuseDevDashboard(
  projects: Project[],
  readAgentState: (id: string) => AgentState,
): LangfuseDevDashboard {
  const allTraces: LangfuseTrace[] = [];
  const seen = new Set<string>();
  for (const active of activeTracesByProject.values()) {
    allTraces.push(active);
    seen.add(active.id);
  }
  for (const stored of loadStoredTraces()) {
    if (!seen.has(stored.id)) {
      allTraces.push(stored);
      seen.add(stored.id);
    }
  }
  for (const project of projects.slice(0, 30)) {
    const state = readAgentState(project.id);
    for (const synth of synthesizeProjectTraces(project, state)) {
      if (!seen.has(synth.id)) {
        allTraces.push(synth);
        seen.add(synth.id);
      }
    }
  }
  allTraces.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const toolCounts = new Map<string, number>();
  const skillCounts = new Map<string, number>();
  let totalSpans = 0;
  let runningTraces = 0;
  let failedTraces = 0;
  let syncedTraces = 0;
  let durationSum = 0;
  let durationCount = 0;
  for (const trace of allTraces) {
    totalSpans += trace.spans.length;
    if (trace.status === 'running') runningTraces++;
    if (trace.status === 'failed') failedTraces++;
    if (trace.externalSynced) syncedTraces++;
    if (typeof trace.durationMs === 'number' && trace.durationMs > 0) {
      durationSum += trace.durationMs;
      durationCount++;
    }
    for (const tool of trace.toolsUsed) toolCounts.set(tool, (toolCounts.get(tool) || 0) + 1);
    for (const skill of trace.loadedSkills) skillCounts.set(skill, (skillCounts.get(skill) || 0) + 1);
  }
  const tokenSummary = summarizeTokenUsage(
    allTraces.filter((t) => t.source === 'live').map((t) => t.tokenUsage),
  );
  return {
    langfuse: langfuseConfigStatus(),
    stats: {
      totalTraces: allTraces.length,
      totalSpans,
      runningTraces,
      failedTraces,
      avgDurationMs: durationCount ? Math.round(durationSum / durationCount) : 0,
      syncedTraces,
      totalInputTokens: tokenSummary.totalInputTokens,
      totalCachedInputTokens: tokenSummary.totalCachedInputTokens,
      totalOutputTokens: tokenSummary.totalOutputTokens,
      cacheHitRate: tokenSummary.cacheHitRate,
      estimatedCostUsd: tokenSummary.estimatedCostUsd,
      trackedTokenTraces: tokenSummary.turns,
    },
    toolBreakdown: [...toolCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    skillBreakdown: [...skillCounts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    traces: allTraces.slice(0, 80),
  };
}
