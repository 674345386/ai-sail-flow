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
  approach: z.string().max(200).optional(),
  harness: z.string().min(1).max(60),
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
}

export const publishCodingPreviewInput = z.object({
  title: z.string().trim().min(1).max(160),
  stepId: z.string().regex(/^[\w-]{1,100}$/).optional(),
  runId: z.string().regex(/^[\w-]{1,100}$/).optional(),
  harness: z.string().trim().min(1).max(60).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  approach: z.string().trim().max(200).optional(),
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
  contenders: z.array(orcaBakeoffContenderSchema).min(1).max(4),
});
export type OrcaBakeoffRequest = z.infer<typeof orcaBakeoffRequestSchema>;

export const orcaRuntimeReportSchema = z.object({
  errors: z.array(z.string().trim().min(1).max(600)).max(20),
});
export type OrcaRuntimeReport = z.infer<typeof orcaRuntimeReportSchema>;
