import type { TokenUsage, TokenUsageSummary } from './token-usage';

export type LangfuseSpanKind = 'turn' | 'skill' | 'tool' | 'generation' | 'qc' | 'compose' | 'status';

export type LangfuseSwimlaneLane = 'input' | 'skill' | 'tool' | 'generation' | 'qc';

export type LangfuseSpanStatus = 'running' | 'completed' | 'failed' | 'interrupted';

export type TrajectoryRole = 'system' | 'context' | 'user' | 'assistant' | 'tool';

export type TrajectoryTrack = 'input' | 'model' | 'tools';

export interface LangfuseReferenceItem {
  id: string;
  name?: string;
  url?: string;
  width?: number;
  height?: number;
  role?: string;
}

export interface LangfuseQcInfo {
  verdict: 'pass' | 'warn' | 'fail';
  score?: number;
  issues?: string[];
  suggestion?: string;
}

export interface TrajectoryEntry {
  id: string;
  turnIndex: number;
  role: TrajectoryRole;
  track: TrajectoryTrack;
  title: string;
  preview?: string;
  source: string;
  status: LangfuseSpanStatus;
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  toolName?: string;
  skillId?: string;
  skillTitle?: string;
  model?: string;
  input?: unknown;
  output?: unknown;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  references?: LangfuseReferenceItem[];
  qc?: LangfuseQcInfo;
  raw?: unknown;
  error?: string;
}

export interface ProjectTrajectory {
  turnCount: number;
  stepCount: number;
  toolCallCount: number;
  totalDurationMs: number;
  entries: TrajectoryEntry[];
}

export interface LangfuseSpan {
  id: string;
  traceId: string;
  parentSpanId?: string;
  name: string;
  kind: LangfuseSpanKind;
  lane: LangfuseSwimlaneLane;
  status: LangfuseSpanStatus;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  toolName?: string;
  skillId?: string;
  skillTitle?: string;
  model?: string;
  mode?: string;
  resolution?: string;
  aspectRatio?: string;
  width?: number;
  height?: number;
  prompt?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  references?: LangfuseReferenceItem[];
  qc?: LangfuseQcInfo;
  input?: unknown;
  output?: unknown;
  metadata?: Record<string, unknown>;
  error?: string;
}

export interface LangfuseTrace {
  id: string;
  projectId: string;
  projectTitle: string;
  sessionId?: string;
  name: string;
  status: LangfuseSpanStatus;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  model?: string;
  provider?: string;
  effort?: string;
  instructionsVersion?: string;
  enabledSkills: string[];
  loadedSkills: string[];
  toolsUsed: string[];
  input?: string;
  output?: string;
  spans: LangfuseSpan[];
  trajectoryEntries?: TrajectoryEntry[];
  tokenUsage?: TokenUsage;
  source: 'live' | 'synthesized';
  externalSynced?: boolean;
  externalUrl?: string;
  syncError?: string;
}

export interface VideoSkillItem {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  tools: string[];
  url: string;
  enabled: boolean;
  content: string;
  updatedAt?: string;
}

export interface AdoptedExternalSkill {
  id: string;
  assetId: string;
  releaseId: string;
  name: string;
  workspace?: string;
}

export interface LangfuseConfigStatus {
  configured: boolean;
  enabled: boolean;
  baseUrl: string;
  publicKeyMasked: string;
  hasSecretKey: boolean;
  lastSyncAt?: string;
  lastSyncError?: string;
  syncedCount: number;
}

export interface ProjectLangfuseSnapshot {
  projectId: string;
  projectTitle: string;
  agentStatus: string;
  model?: string;
  provider?: string;
  effort?: string;
  instructionsVersion?: string;
  skills: VideoSkillItem[];
  adoptedSkills: AdoptedExternalSkill[];
  traces: LangfuseTrace[];
  trajectory?: ProjectTrajectory;
  tokenSummary?: TokenUsageSummary;
  langfuse: LangfuseConfigStatus;
}

export interface LangfuseDevDashboard {
  langfuse: LangfuseConfigStatus;
  stats: {
    totalTraces: number;
    totalSpans: number;
    runningTraces: number;
    failedTraces: number;
    avgDurationMs: number;
    syncedTraces: number;
    totalInputTokens: number;
    totalCachedInputTokens: number;
    totalOutputTokens: number;
    cacheHitRate: number | null;
    estimatedCostUsd: number;
    trackedTokenTraces: number;
  };
  toolBreakdown: { name: string; count: number }[];
  skillBreakdown: { id: string; count: number }[];
  traces: LangfuseTrace[];
}
