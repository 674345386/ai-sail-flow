import type { AgentHarnessId, OrcaCodingArtifact, OrcaLlmReviewVerdict } from '../../shared/orca';
import { getHarnessAdapter } from './harness';
import { acquireOrcaSlot, assertOrcaBudgetAvailable, estimateOrcaTurnCostUsd, recordOrcaCost } from './budget';
import { runWorkspaceDir } from './workspace-isolation';

const LLM_REVIEW_SYSTEM_INSTRUCTIONS = `You are an impartial, high-bar Staff Engineer & Design Reviewer acting as an LLM-as-a-Judge inside AI Creative Lab's RunMatrix Orchestrator.
Evaluate the submitted coding artifact against:
1. Functional completeness & fidelity to the user prompt
2. Visual craft, layout hierarchy, and interactive responsiveness
3. Code quality, edge-case handling, and alignment with the Objective Judge diagnostics

Return ONLY a valid JSON object matching this exact schema (no markdown fences, no extra prose):
{
  "score": 0-100,
  "status": "pass" | "warn" | "fail",
  "summary": "1-2 sentence Chinese verdict",
  "strengths": ["short Chinese bullet", ...],
  "weaknesses": ["short Chinese bullet", ...],
  "suggestions": ["concrete actionable Chinese fix", ...]
}`;

export function parseLlmReviewJson(rawText: string, harness: string, model: string, durationMs: number): OrcaLlmReviewVerdict {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  let parsed: Record<string, unknown> | null = null;
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  const rawScore = typeof parsed?.score === 'number' && Number.isFinite(parsed.score)
    ? Math.max(0, Math.min(100, Math.round(parsed.score)))
    : 75;
  const rawStatus = parsed?.status === 'pass' || parsed?.status === 'warn' || parsed?.status === 'fail'
    ? parsed.status
    : rawScore >= 80 ? 'pass' : rawScore >= 60 ? 'warn' : 'fail';
  const toStringList = (val: unknown, max: number) => Array.isArray(val)
    ? val.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(item => item.trim().slice(0, 300)).slice(0, max)
    : [];

  return {
    harness,
    model,
    status: rawStatus,
    score: rawScore,
    summary: typeof parsed?.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 800)
      : (cleaned.slice(0, 300) || `LLM 评审完成（${rawScore}/100）。`),
    strengths: toStringList(parsed?.strengths, 6),
    weaknesses: toStringList(parsed?.weaknesses, 6),
    suggestions: toStringList(parsed?.suggestions, 6),
    reviewedAt: new Date().toISOString(),
    durationMs,
  };
}

export async function runLlmReviewForArtifact(params: {
  projectId: string;
  artifact: OrcaCodingArtifact;
  harness: AgentHarnessId;
  model: string;
  effort?: string;
  specText?: string;
  budgetCapUsd?: number;
}): Promise<{ verdict: OrcaLlmReviewVerdict; estimatedCostUsd: number }> {
  assertOrcaBudgetAvailable(params.projectId, params.budgetCapUsd);
  const adapter = getHarnessAdapter(params.harness);
  if (!adapter || !adapter.descriptor.available) {
    throw new Error(`LLM 评审引擎 ${params.harness} 当前不可用。`);
  }

  const codeExcerpt = (params.artifact.html || params.artifact.files.map(f => `// ${f.path}\n${f.content}`).join('\n\n')).slice(0, 18_000);
  const judgeBlock = params.artifact.judge
    ? `Objective Judge Verdict: ${params.artifact.judge.status} (${params.artifact.judge.score}/100)\nSummary: ${params.artifact.judge.summary}\nChecks:\n${params.artifact.judge.checks.map(c => `- [${c.status}] ${c.name}: ${c.summary}`).join('\n')}`
    : 'Objective Judge Verdict: Not yet run';

  const reviewPrompt = [
    `# User Task\n${params.artifact.prompt || params.artifact.title}`,
    params.specText ? `# Planner Spec\n${params.specText.slice(0, 4000)}` : '',
    `# Objective Judge Diagnostics\n${judgeBlock}`,
    `# Submitted Code (${params.artifact.entryPath})\n${codeExcerpt}`,
    'Please evaluate rigorously and return ONLY the JSON verdict.',
  ].filter(Boolean).join('\n\n');

  const release = await acquireOrcaSlot(params.projectId);
  try {
    const result = await adapter.runIsolatedTurn({
      projectId: params.projectId,
      runId: `${params.artifact.runId}-review`,
      cwd: runWorkspaceDir(params.projectId, params.artifact.runId),
      model: params.model,
      effort: params.effort || 'low',
      prompt: reviewPrompt,
      systemInstructions: LLM_REVIEW_SYSTEM_INSTRUCTIONS,
      mountMcp: false,
      timeoutMs: 90_000,
    });
    const estimatedCostUsd = estimateOrcaTurnCostUsd(params.model, reviewPrompt.length, result.text.length);
    recordOrcaCost(params.projectId, estimatedCostUsd);
    if (result.status !== 'completed' || !result.text.trim()) {
      throw new Error(result.error || 'LLM 评审未能返回有效结果。');
    }
    const verdict = parseLlmReviewJson(result.text, params.harness, params.model, result.durationMs);
    return { verdict, estimatedCostUsd };
  } finally {
    release();
  }
}
