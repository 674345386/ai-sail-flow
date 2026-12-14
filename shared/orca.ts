import { z } from 'zod';

export const AGENT_HARNESS_IDS = ['codex', 'claude-sdk', 'antigravity-sdk', 'deepseek-harness'] as const;
export type AgentHarnessId = typeof AGENT_HARNESS_IDS[number];

export const AGENT_HARNESS_LABELS: Record<AgentHarnessId, string> = {
  codex: 'Codex App Server',
  'claude-sdk': 'Claude Agent SDK',
  'antigravity-sdk': 'Antigravity SDK',
  'deepseek-harness': 'DeepSeek Harness',
};

export const ORCA_CODING_TIERS = ['tier1-browser', 'tier2-sandbox'] as const;
export type OrcaCodingTier = typeof ORCA_CODING_TIERS[number];

export interface OrcaHarnessDescriptor {
  id: AgentHarnessId;
  label: string;
  available: boolean;
  primary: boolean;
  supportsParallelRuns: boolean;
  description: string;
}

export interface OrcaBudgetSnapshot {
  activeGlobalRuns: number;
  maxGlobalConcurrent: number;
  activeProjectRuns: number;
  maxProjectConcurrent: number;
  queuedRuns: number;
  totalEstimatedCostUsd: number;
  budgetCapUsd: number;
}

export const orcaJudgeCheckSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['syntax', 'typecheck', 'test', 'runtime', 'security', 'visual']),
  status: z.enum(['pass', 'warn', 'fail']),
  summary: z.string().trim().min(1).max(400),
  details: z.string().max(4000).optional(),
});
export type OrcaJudgeCheck = z.infer<typeof orcaJudgeCheckSchema>;

export const orcaJudgeVerdictSchema = z.object({
  status: z.enum(['pass', 'warn', 'fail']),
  score: z.number().finite().min(0).max(100),
  summary: z.string().trim().min(1).max(600),
  checks: z.array(orcaJudgeCheckSchema).max(20),
  checkedAt: z.string().max(80),
  runtimeErrors: z.array(z.string().max(600)).max(20).optional(),
});
export type OrcaJudgeVerdict = z.infer<typeof orcaJudgeVerdictSchema>;

export const orcaLlmReviewSchema = z.object({
  harness: z.string().min(1).max(60),
  model: z.string().min(1).max(120),
  status: z.enum(['pass', 'warn', 'fail']),
  score: z.number().finite().min(0).max(100),
  summary: z.string().trim().min(1).max(800),
  strengths: z.array(z.string().max(300)).max(8).default([]),
  weaknesses: z.array(z.string().max(300)).max(8).default([]),
  suggestions: z.array(z.string().max(400)).max(8).default([]),
  reviewedAt: z.string().max(80),
  durationMs: z.number().finite().nonnegative().optional(),
});
export type OrcaLlmReviewVerdict = z.infer<typeof orcaLlmReviewSchema>;

export const orcaPipelineStageSchema = z.object({
  role: z.enum(['planner', 'coder', 'reviewer', 'autofix']),
  label: z.string().trim().min(1).max(80),
  harness: z.string().min(1).max(60),
  model: z.string().min(1).max(120),
  effort: z.string().max(40).optional(),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'skipped']),
  summary: z.string().max(600).optional(),
  outputPreview: z.string().max(4000).optional(),
  error: z.string().max(1000).optional(),
  durationMs: z.number().finite().nonnegative().optional(),
});
export type OrcaPipelineStage = z.infer<typeof orcaPipelineStageSchema>;

export const orcaCodeFileSchema = z.object({
  path: z.string().trim().min(1).max(240),
  language: z.string().trim().min(1).max(40).default('html'),
  content: z.string().max(200_000),
});
export type OrcaCodeFile = z.infer<typeof orcaCodeFileSchema>;

export const orcaCodingArtifactSchema = z.object({
  id: z.string().min(1).max(120),
  runId: z.string().min(1).max(120),
  stepId: z.string().max(120).optional(),
  planId: z.string().max(120).optional(),
  title: z.string().trim().min(1).max(160),
  prompt: z.string().max(8000).optional(),
  approach: z.string().max(400).optional(),
  harness: z.string().min(1).max(160),
  model: z.string().min(1).max(120),
  effort: z.string().max(40).optional(),
  tier: z.enum(ORCA_CODING_TIERS),
  status: z.enum(['running', 'completed', 'failed']),
  error: z.string().max(1000).optional(),
  workspaceRelPath: z.string().max(300).optional(),
  entryPath: z.string().max(240).default('index.html'),
  html: z.string().max(250_000).optional(),
  files: z.array(orcaCodeFileSchema).max(40).default([]),
  judge: orcaJudgeVerdictSchema.optional(),
  llmReview: orcaLlmReviewSchema.optional(),
  pipelineStages: z.array(orcaPipelineStageSchema).max(8).optional(),
  mcpMounted: z.boolean().optional(),
  estimatedCostUsd: z.number().finite().nonnegative().optional(),
  adopted: z.boolean().optional(),
  durationMs: z.number().finite().nonnegative().optional(),
  createdAt: z.string().max(80),
  updatedAt: z.string().max(80),
});
export type OrcaCodingArtifact = z.infer<typeof orcaCodingArtifactSchema>;

export interface OrcaAgentState {
  activeHarness: AgentHarnessId;
  codingRuns: OrcaCodingArtifact[];
  activeCompareRunIds?: string[];
  lastBakeoffId?: string;
  lastPipelineId?: string;
  budgetCapUsd?: number;
}

export const publishCodingPreviewInput = z.object({
  title: z.string().trim().min(1).max(160),
  stepId: z.string().regex(/^[\w-]{1,100}$/).optional(),
  runId: z.string().regex(/^[\w-]{1,100}$/).optional(),
  harness: z.string().trim().min(1).max(160).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  approach: z.string().trim().max(400).optional(),
  tier: z.enum(ORCA_CODING_TIERS).optional(),
  entryPath: z.string().trim().min(1).max(240).default('index.html'),
  html: z.string().max(250_000).optional(),
  files: z.array(orcaCodeFileSchema).max(40).default([]),
  runJudge: z.boolean().default(true),
});
export type PublishCodingPreviewInput = z.infer<typeof publishCodingPreviewInput>;

export const orcaBakeoffContenderSchema = z.object({
  harness: z.enum(AGENT_HARNESS_IDS).default('codex'),
  model: z.string().trim().min(1).max(120),
  effort: z.string().trim().max(40).optional(),
  approach: z.string().trim().max(200).optional(),
  title: z.string().trim().max(120).optional(),
});
export type OrcaBakeoffContender = z.infer<typeof orcaBakeoffContenderSchema>;

export const orcaBakeoffRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(6000),
  title: z.string().trim().max(120).optional(),
  tier: z.enum(ORCA_CODING_TIERS).optional(),
  mountMcp: z.boolean().default(true),
  runLlmReview: z.boolean().default(false),
  reviewerModel: z.string().trim().max(120).optional(),
  budgetCapUsd: z.number().finite().positive().max(100).optional(),
  contenders: z.array(orcaBakeoffContenderSchema).min(1).max(6),
});
export type OrcaBakeoffRequest = z.infer<typeof orcaBakeoffRequestSchema>;

export const orcaRoleConfigSchema = z.object({
  harness: z.enum(AGENT_HARNESS_IDS).default('codex'),
  model: z.string().trim().min(1).max(120),
  effort: z.string().trim().max(40).optional(),
});
export type OrcaRoleConfig = z.infer<typeof orcaRoleConfigSchema>;

export const orcaPipelineRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(6000),
  title: z.string().trim().max(120).optional(),
  tier: z.enum(ORCA_CODING_TIERS).optional(),
  mountMcp: z.boolean().default(true),
  autoFixOnFail: z.boolean().default(true),
  budgetCapUsd: z.number().finite().positive().max(100).optional(),
  planner: orcaRoleConfigSchema,
  coder: orcaRoleConfigSchema,
  reviewer: orcaRoleConfigSchema,
});
export type OrcaPipelineRequest = z.infer<typeof orcaPipelineRequestSchema>;

export const orcaLlmReviewRequestSchema = z.object({
  harness: z.enum(AGENT_HARNESS_IDS).default('codex'),
  model: z.string().trim().min(1).max(120).optional(),
  effort: z.string().trim().max(40).optional(),
});
export type OrcaLlmReviewRequest = z.infer<typeof orcaLlmReviewRequestSchema>;

export const orcaRuntimeReportSchema = z.object({
  errors: z.array(z.string().trim().min(1).max(600)).max(20),
});
export type OrcaRuntimeReport = z.infer<typeof orcaRuntimeReportSchema>;

export const orcaRouteProposalSchema = z.object({
  id: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(260),
  approach: z.string().trim().min(1).max(240),
  recommended: z.boolean().default(false),
});
export type OrcaRouteProposal = z.infer<typeof orcaRouteProposalSchema>;

export const orcaProposeRoutesRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(6000),
  model: z.string().trim().min(1).max(120).optional(),
  count: z.number().int().min(2).max(4).default(3),
});
export type OrcaProposeRoutesRequest = z.infer<typeof orcaProposeRoutesRequestSchema>;
