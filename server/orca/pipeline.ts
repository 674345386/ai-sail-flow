import { randomUUID } from 'node:crypto';
import type { AgentState } from '../../shared/intelligent-ui';
import type {
  AgentHarnessId,
  OrcaCodingArtifact,
  OrcaPipelineRequest,
  OrcaPipelineStage,
} from '../../shared/orca';
import { getHarnessAdapter } from './harness';
import { buildPlatformMcpConfig } from './mcp-config';
import { acquireOrcaSlot, assertOrcaBudgetAvailable, estimateOrcaTurnCostUsd, recordOrcaCost } from './budget';
import { listRunWorkspaceFiles, prepareIsolatedRunWorkspace, runWorkspaceDir, writeRunFiles } from './workspace-isolation';
import { evaluateCodingArtifact } from './judge';
import { runLlmReviewForArtifact } from './llm-judge';

const PLANNER_SYSTEM_INSTRUCTIONS = `You are the Principal Architect (Planner) in AI Creative Lab's RunMatrix Multi-Role Pipeline (Planner -> Coder -> Reviewer).
Produce a tight, concrete engineering & UX blueprint in Markdown (under 900 words) covering:
1. Core user flow & interactive state model
2. Visual hierarchy, layout structure, and design tokens
3. Edge cases & Objective Judge acceptance criteria (zero syntax/runtime errors, self-contained HTML5 + allowed CDNs only)
Do NOT write the full implementation code yet; hand off an unambiguous spec for the Coder.`;

const CODER_SYSTEM_INSTRUCTIONS = `You are the Senior Implementation Engineer (Coder) in AI Creative Lab's RunMatrix Multi-Role Pipeline.
Implement the Planner's blueprint as a complete, polished, self-contained HTML5 application inside a single \`\`\`html fenced code block (inline CSS + inline JS; external libraries only from cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com, or esm.sh).
You also have access to the shared platform_tools MCP server if you need workspace context or assets.
Ensure zero syntax errors, zero runtime exceptions, and full interactivity.`;

function extractHtmlFromText(text: string): string | undefined {
  const fenced = /```(?:html|htm)\s*\n([\s\S]*?)```/i.exec(text);
  if (fenced?.[1]?.trim()) return fenced[1].trim();
  const doc = /(<!doctype\s+html[\s\S]*<\/html>|<html\b[\s\S]*<\/html>)/i.exec(text);
  if (doc?.[1]?.trim()) return doc[1].trim();
  return undefined;
}

export async function launchOrcaPipeline(params: {
  projectId: string;
  state: AgentState;
  request: OrcaPipelineRequest;
  classifyTier: (prompt: string) => 'tier1-browser' | 'tier2-sandbox';
  ensureState: (state: AgentState) => NonNullable<AgentState['orca']>;
  issueToken?: (projectId: string) => string;
  persist: () => void;
}) {
  const { projectId, state, request, classifyTier, ensureState, issueToken, persist } = params;
  const orca = ensureState(state);
  const budgetCap = request.budgetCapUsd ?? orca.budgetCapUsd;
  assertOrcaBudgetAvailable(projectId, budgetCap);

  const roles: { key: 'planner' | 'coder' | 'reviewer'; label: string; cfg: OrcaPipelineRequest['planner'] }[] = [
    { key: 'planner', label: 'Planner · 架构拆解', cfg: request.planner },
    { key: 'coder', label: 'Coder · 代码实现', cfg: request.coder },
    { key: 'reviewer', label: 'Reviewer · LLM 评审', cfg: request.reviewer },
  ];
  for (const role of roles) {
    const adapter = getHarnessAdapter(role.cfg.harness as AgentHarnessId);
    if (!adapter || !adapter.descriptor.available) {
      throw new Error(`${role.label} 所选引擎 ${role.cfg.harness} 当前不可用，请切换为已启用的 Harness（如 codex）。`);
    }
  }

  const pipelineId = `pipe-${randomUUID().slice(0, 8)}`;
  const runId = `run-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const tier = request.tier || classifyTier(request.prompt);
  const isolated = await prepareIsolatedRunWorkspace(projectId, runId);

  const stages: OrcaPipelineStage[] = [
    { role: 'planner', label: 'Planner · 架构拆解', harness: request.planner.harness, model: request.planner.model, effort: request.planner.effort || 'medium', status: 'pending' },
    { role: 'coder', label: 'Coder · 代码实现', harness: request.coder.harness, model: request.coder.model, effort: request.coder.effort || 'medium', status: 'pending' },
    { role: 'reviewer', label: 'Reviewer · LLM 评审', harness: request.reviewer.harness, model: request.reviewer.model, effort: request.reviewer.effort || 'low', status: 'pending' },
    ...(request.autoFixOnFail
      ? [{ role: 'autofix' as const, label: 'AutoFix · 失败自动回炉', harness: request.coder.harness, model: request.coder.model, effort: request.coder.effort || 'medium', status: 'pending' as const }]
      : []),
  ];

  const artifact: OrcaCodingArtifact = {
    id: `code-${randomUUID().slice(0, 8)}`,
    runId,
    title: request.title?.trim() || `流水线 · ${request.prompt.slice(0, 24)}`,
    prompt: request.prompt,
    approach: `Pipeline: ${request.planner.model} → ${request.coder.model} → ${request.reviewer.model}`,
    harness: request.coder.harness,
    model: request.coder.model,
    effort: request.coder.effort || 'medium',
    tier,
    status: 'running',
    workspaceRelPath: isolated.relativeRunPath,
    entryPath: 'index.html',
    files: [],
    pipelineStages: stages,
    mcpMounted: Boolean(request.mountMcp && issueToken),
    estimatedCostUsd: 0,
    adopted: false,
    createdAt: now,
    updatedAt: now,
  };

  orca.codingRuns = [...orca.codingRuns.slice(-23), artifact];
  orca.lastPipelineId = pipelineId;
  if (request.budgetCapUsd) orca.budgetCapUsd = request.budgetCapUsd;
  persist();

  void (async () => {
    const pipelineStart = Date.now();
    const runDir = runWorkspaceDir(projectId, runId);
    const current = () => orca.codingRuns.find(item => item.runId === runId);
    const updateStage = (role: OrcaPipelineStage['role'], patch: Partial<OrcaPipelineStage>) => {
      const target = current();
      if (!target?.pipelineStages) return;
      const stage = target.pipelineStages.find(s => s.role === role);
      if (stage) Object.assign(stage, patch);
      target.updatedAt = new Date().toISOString();
      persist();
    };
    const addCost = (usd: number) => {
      const target = current();
      if (!target) return;
      target.estimatedCostUsd = Math.round(((target.estimatedCostUsd || 0) + usd) * 10000) / 10000;
    };

    try {
      // Stage 1: Planner
      updateStage('planner', { status: 'running', summary: '正在拆解架构与验收标准…' });
      const plannerAdapter = getHarnessAdapter(request.planner.harness as AgentHarnessId)!;
      const releasePlanner = await acquireOrcaSlot(projectId);
      let specText = '';
      try {
        const planResult = await plannerAdapter.runIsolatedTurn({
          projectId,
          runId: `${runId}-plan`,
          cwd: runDir,
          model: request.planner.model,
          effort: request.planner.effort || 'medium',
          prompt: `请为以下需求制定架构与交互实现蓝图：\n\n${request.prompt}`,
          systemInstructions: PLANNER_SYSTEM_INSTRUCTIONS,
          mountMcp: false,
          timeoutMs: 120_000,
        });
        const cost = estimateOrcaTurnCostUsd(request.planner.model, request.prompt.length, planResult.text.length);
        recordOrcaCost(projectId, cost);
        addCost(cost);
        if (planResult.status !== 'completed' || !planResult.text.trim()) {
          throw new Error(planResult.error || 'Planner 未产出有效蓝图。');
        }
        specText = planResult.text.trim();
        updateStage('planner', {
          status: 'completed',
          durationMs: planResult.durationMs,
          summary: `已完成架构蓝图（${specText.length} 字）`,
          outputPreview: specText.slice(0, 1800),
        });
      } finally {
        releasePlanner();
      }

      // Stage 2: Coder (with shared platform_tools MCP mounted)
      assertOrcaBudgetAvailable(projectId, budgetCap);
      updateStage('coder', { status: 'running', summary: '正在按蓝图实现代码并运行客观裁判…' });
      const coderAdapter = getHarnessAdapter(request.coder.harness as AgentHarnessId)!;
      const mcpServer = request.mountMcp && issueToken ? buildPlatformMcpConfig(projectId, issueToken(projectId)) : undefined;
      const coderPrompt = `原始需求：\n${request.prompt}\n\nPlanner 架构蓝图：\n${specText}\n\n请严格按蓝图交付完整可运行的单文件 HTML5 成品。`;
      const releaseCoder = await acquireOrcaSlot(projectId);
      try {
        const codeResult = await coderAdapter.runIsolatedTurn({
          projectId,
          runId,
          cwd: runDir,
          model: request.coder.model,
          effort: request.coder.effort || 'medium',
          prompt: coderPrompt,
          systemInstructions: CODER_SYSTEM_INSTRUCTIONS,
          mountMcp: Boolean(mcpServer),
          mcpServer,
          timeoutMs: 180_000,
        });
        const cost = estimateOrcaTurnCostUsd(request.coder.model, coderPrompt.length, codeResult.text.length);
        recordOrcaCost(projectId, cost);
        addCost(cost);

        let html = extractHtmlFromText(codeResult.text);
        let files = await listRunWorkspaceFiles(projectId, runId);
        if (!html) html = files.find(f => f.language === 'html')?.content;
        if (html && !files.some(f => f.path === 'index.html')) {
          await writeRunFiles(projectId, runId, [], { path: 'index.html', html });
          files = await listRunWorkspaceFiles(projectId, runId);
        }
        if (codeResult.status !== 'completed' || (!html && files.length === 0)) {
          throw new Error(codeResult.error || 'Coder 未能产出可预览的代码文件。');
        }
        const target = current();
        if (!target) return;
        target.html = html;
        target.files = files;
        target.mcpMounted = codeResult.mcpMounted;
        target.judge = await evaluateCodingArtifact({ html, files, tier: target.tier, runDir });
        updateStage('coder', {
          status: 'completed',
          durationMs: codeResult.durationMs,
          summary: `代码实现完成 · Objective Judge ${target.judge.score}/100`,
        });
      } finally {
        releaseCoder();
      }

      // Stage 3: Reviewer (LLM-as-a-Judge)
      assertOrcaBudgetAvailable(projectId, budgetCap);
      updateStage('reviewer', { status: 'running', summary: `正在由 ${request.reviewer.model} 执行独立代码与体验评审…` });
      const targetBeforeReview = current();
      if (!targetBeforeReview) return;
      const reviewRes = await runLlmReviewForArtifact({
        projectId,
        artifact: targetBeforeReview,
        harness: request.reviewer.harness as AgentHarnessId,
        model: request.reviewer.model,
        effort: request.reviewer.effort || 'low',
        specText,
        budgetCapUsd: budgetCap,
      });
      targetBeforeReview.llmReview = reviewRes.verdict;
      addCost(reviewRes.estimatedCostUsd);
      updateStage('reviewer', {
        status: 'completed',
        durationMs: reviewRes.verdict.durationMs,
        summary: `LLM 评审 ${reviewRes.verdict.score}/100（${reviewRes.verdict.status.toUpperCase()}）· ${reviewRes.verdict.summary}`,
      });

      // Stage 4 (Optional): Bounded Auto-Fix loop if Objective Judge failed or LLM Review < 70
      const needsFix = request.autoFixOnFail && (
        targetBeforeReview.judge?.status === 'fail'
        || reviewRes.verdict.status === 'fail'
        || reviewRes.verdict.score < 70
      );
      if (request.autoFixOnFail && !needsFix) {
        updateStage('autofix', { status: 'skipped', summary: '客观裁判与 LLM 评审均已达标，无需回炉修复。' });
      } else if (needsFix) {
        assertOrcaBudgetAvailable(projectId, budgetCap);
        updateStage('autofix', { status: 'running', summary: '检测到问题，正在将裁判与评审意见回炉修复…' });
        const fixPrompt = [
          '请基于以下 Objective Judge 与 Reviewer 评审诊断，一次性修复代码并输出完整更新后的单文件 HTML5：',
          `Objective Judge: ${targetBeforeReview.judge?.summary || ''}`,
          ...(targetBeforeReview.judge?.checks.filter(c => c.status !== 'pass').map(c => `- [${c.name}] ${c.summary} ${c.details || ''}`) || []),
          `Reviewer 建议：\n${reviewRes.verdict.suggestions.map(s => `- ${s}`).join('\n') || reviewRes.verdict.summary}`,
          `当前代码：\n${(targetBeforeReview.html || '').slice(0, 20_000)}`,
        ].join('\n\n');
        const releaseFix = await acquireOrcaSlot(projectId);
        try {
          const fixRes = await coderAdapter.runIsolatedTurn({
            projectId,
            runId: `${runId}-fix`,
            cwd: runDir,
            model: request.coder.model,
            effort: request.coder.effort || 'medium',
            prompt: fixPrompt,
            systemInstructions: CODER_SYSTEM_INSTRUCTIONS,
            mountMcp: Boolean(mcpServer),
            mcpServer,
            timeoutMs: 180_000,
          });
          const cost = estimateOrcaTurnCostUsd(request.coder.model, fixPrompt.length, fixRes.text.length);
          recordOrcaCost(projectId, cost);
          addCost(cost);
          const fixedHtml = extractHtmlFromText(fixRes.text);
          if (fixRes.status === 'completed' && fixedHtml) {
            await writeRunFiles(projectId, runId, [], { path: 'index.html', html: fixedHtml });
            const files = await listRunWorkspaceFiles(projectId, runId);
            targetBeforeReview.html = fixedHtml;
            targetBeforeReview.files = files;
            targetBeforeReview.judge = await evaluateCodingArtifact({ html: fixedHtml, files, tier: targetBeforeReview.tier, runDir });
            updateStage('autofix', {
              status: 'completed',
              durationMs: fixRes.durationMs,
              summary: `自动回炉完成 · 新 Objective Judge ${targetBeforeReview.judge.score}/100`,
            });
          } else {
            updateStage('autofix', {
              status: 'failed',
              durationMs: fixRes.durationMs,
              error: fixRes.error || '自动修复未产出新 HTML，保留原版本。',
            });
          }
        } finally {
          releaseFix();
        }
      }

      const finalTarget = current();
      if (finalTarget) {
        finalTarget.status = 'completed';
        finalTarget.durationMs = Date.now() - pipelineStart;
        finalTarget.updatedAt = new Date().toISOString();
        persist();
      }
    } catch (error) {
      const target = current();
      if (!target) return;
      const message = error instanceof Error ? error.message : String(error);
      const runningStage = target.pipelineStages?.find(s => s.status === 'running');
      if (runningStage) {
        runningStage.status = 'failed';
        runningStage.error = message;
      }
      target.status = 'failed';
      target.error = message;
      target.durationMs = Date.now() - pipelineStart;
      target.updatedAt = new Date().toISOString();
      persist();
    }
  })();

  return { pipelineId, run: artifact };
}
