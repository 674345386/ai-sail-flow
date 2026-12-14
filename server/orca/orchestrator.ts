import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import type { AgentState } from '../../shared/intelligent-ui';
import {
  type AgentHarnessId,
  type OrcaAgentState,
  type OrcaBakeoffRequest,
  type OrcaCodeFile,
  type OrcaCodingArtifact,
  type OrcaCodingTier,
  type OrcaLlmReviewRequest,
  type OrcaPipelineRequest,
  type OrcaProposeRoutesRequest,
  type OrcaRouteProposal,
  type PublishCodingPreviewInput,
} from '../../shared/orca';
import { getHarnessAdapter, listHarnessDescriptors, registerHarnessAdapter } from './harness';
import { codexHarnessAdapter } from './codex-harness';
import { buildPlatformMcpConfig } from './mcp-config';
import { acquireOrcaSlot, assertOrcaBudgetAvailable, estimateOrcaTurnCostUsd, getOrcaBudgetSnapshot, recordOrcaCost } from './budget';
import { adoptRunWorkspace, listRunWorkspaceFiles, prepareIsolatedRunWorkspace, runWorkspaceDir, writeRunFiles } from './workspace-isolation';
import { evaluateCodingArtifact } from './judge';
import { runLlmReviewForArtifact } from './llm-judge';
import { launchOrcaPipeline as runPipeline } from './pipeline';

registerHarnessAdapter(codexHarnessAdapter);

const TIER2_SIGNAL = /\b(?:python|pytest|fastapi|flask|django|remotion|manim|ffmpeg|dockerfile|docker|sqlite|postgres|express|node\s+server|cli|scraper|crawler|bash|shell)\b|后端服务|数据库|爬虫|命令行|视频渲染脚本/i;

export function classifyCodingTier(prompt: string, files: OrcaCodeFile[] = []): OrcaCodingTier {
  if (files.some(f => f.language === 'python' || f.language === 'bash' || f.path.endsWith('package.json'))) {
    return 'tier2-sandbox';
  }
  return TIER2_SIGNAL.test(prompt) ? 'tier2-sandbox' : 'tier1-browser';
}

export function ensureOrcaState(state: AgentState): OrcaAgentState {
  if (!state.orca) {
    state.orca = {
      activeHarness: 'codex',
      codingRuns: [],
      activeCompareRunIds: [],
    };
  }
  return state.orca;
}

export function getOrcaOverview(projectId: string, state: AgentState) {
  const orca = ensureOrcaState(state);
  return {
    activeHarness: orca.activeHarness,
    harnesses: listHarnessDescriptors(),
    codingRuns: orca.codingRuns,
    activeCompareRunIds: orca.activeCompareRunIds || [],
    lastBakeoffId: orca.lastBakeoffId,
    lastPipelineId: orca.lastPipelineId,
    budget: getOrcaBudgetSnapshot(projectId, orca.budgetCapUsd),
  };
}

export function extractHtmlFromAssistantText(text: string): string | undefined {
  const fencedHtml = /```(?:html|htm)\s*\n([\s\S]*?)```/i.exec(text);
  if (fencedHtml?.[1]?.trim()) return fencedHtml[1].trim();
  const docMatch = /(<!doctype\s+html[\s\S]*<\/html>|<html\b[\s\S]*<\/html>)/i.exec(text);
  if (docMatch?.[1]?.trim()) return docMatch[1].trim();
  return undefined;
}

export async function publishCodingPreview(
  projectId: string,
  state: AgentState,
  input: PublishCodingPreviewInput,
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const now = new Date().toISOString();
  const runId = input.runId || `run-${randomUUID().slice(0, 8)}`;
  const harness = input.harness || orca.activeHarness || 'codex';
  const model = input.model || state.model || 'deepseek-flash';
  const tier = input.tier || classifyCodingTier(input.title, input.files);

  const html = input.html?.trim()
    || input.files.find(f => f.path === input.entryPath)?.content
    || input.files.find(f => f.language === 'html')?.content;

  const files: OrcaCodeFile[] = input.files.length > 0
    ? input.files
    : html
      ? [{ path: input.entryPath || 'index.html', language: 'html', content: html }]
      : [];

  const isolated = await writeRunFiles(projectId, runId, files, html ? { path: input.entryPath || 'index.html', html } : undefined);
  const judge = input.runJudge
    ? await evaluateCodingArtifact({ html, files, tier, runDir: isolated.runDir })
    : undefined;

  const existingIndex = orca.codingRuns.findIndex(item => item.runId === runId);
  const artifact: OrcaCodingArtifact = {
    id: existingIndex >= 0 ? orca.codingRuns[existingIndex].id : `code-${randomUUID().slice(0, 8)}`,
    runId,
    stepId: input.stepId,
    title: input.title,
    approach: input.approach,
    harness,
    model,
    effort: state.effort,
    tier,
    status: 'completed',
    workspaceRelPath: isolated.relativeRunPath,
    entryPath: input.entryPath || 'index.html',
    html,
    files,
    judge,
    llmReview: existingIndex >= 0 ? orca.codingRuns[existingIndex].llmReview : undefined,
    pipelineStages: existingIndex >= 0 ? orca.codingRuns[existingIndex].pipelineStages : undefined,
    mcpMounted: true,
    adopted: existingIndex >= 0 ? orca.codingRuns[existingIndex].adopted : false,
    createdAt: existingIndex >= 0 ? orca.codingRuns[existingIndex].createdAt : now,
    updatedAt: now,
  };

  if (existingIndex >= 0) {
    orca.codingRuns[existingIndex] = artifact;
  } else {
    orca.codingRuns = [...orca.codingRuns.slice(-23), artifact];
  }

  const validRunIds = new Set(orca.codingRuns.map(item => item.runId));
  const currentCompare = (orca.activeCompareRunIds || []).filter(id => validRunIds.has(id));
  if (!currentCompare.includes(runId)) {
    orca.activeCompareRunIds = [...currentCompare, runId].slice(-4);
  } else {
    orca.activeCompareRunIds = currentCompare;
  }

  if (input.stepId && state.experiment) {
    const graph = state.experiment;
    const stepNode = graph.nodes.find(n => n.id === input.stepId && n.kind === 'step');
    const artifactNodes = graph.nodes.filter(n => n.kind === 'artifact' && n.inputs.includes(input.stepId!));
    const qualityCheck = judge ? {
      status: judge.status,
      score: judge.score,
      summary: judge.summary,
      issues: judge.checks.filter(c => c.status !== 'pass').map(c => `${c.name}: ${c.summary}`),
      suggestion: judge.status === 'fail' ? '请根据客观裁判的语法/运行时诊断修复代码后重新发布预览。' : '',
      checkedAt: judge.checkedAt,
      frameUrls: [],
    } : undefined;
    const runPassed = !judge || judge.status !== 'fail';
    const nextStatus = runPassed ? 'completed' as const : 'failed' as const;
    const failureText = runPassed ? undefined : (judge?.summary || 'Objective Judge 校验未通过');

    if (stepNode) {
      stepNode.status = nextStatus;
      stepNode.runId = runId;
      stepNode.error = failureText;
      if (qualityCheck) stepNode.qualityCheck = qualityCheck;
      stepNode.revision = (stepNode.revision || 0) + 1;
    }

    const artifactSummary = [
      input.title,
      input.approach,
      judge ? `Objective Judge: ${judge.score}/100 (${judge.status}) · ${judge.summary}` : '',
      `Code Lab Run: ${isolated.relativeRunPath}/${artifact.entryPath}`,
    ].filter(Boolean).join('\n');

    for (const artNode of artifactNodes) {
      artNode.status = nextStatus;
      artNode.runId = runId;
      artNode.mediaType = 'text';
      artNode.content = artifactSummary;
      artNode.error = failureText;
      if (qualityCheck) artNode.qualityCheck = qualityCheck;
      artNode.revision = (artNode.revision || 0) + 1;
    }

    if (stepNode) {
      const plan = graph.plans?.find(pl => pl.id === stepNode.planId);
      const activeMethod = stepNode.methods?.find(m => m.id === stepNode.activeMethodId) || stepNode.methods?.[0] || {
        id: `method-${runId}`,
        title: input.title.slice(0, 120),
        description: input.approach || '',
        prompt: stepNode.prompt || '',
        inputs: stepNode.inputs || [],
        referenceIds: [],
        model,
        harness: harness.slice(0, 60),
        parameters: { tool: 'publish_coding_preview' },
      };
      const runs = graph.runs || [];
      const existingRunIdx = runs.findIndex(r => r.id === runId || (r.stepId === stepNode.id && r.workspaceRelPath === isolated.relativeRunPath));
      const runRecord = {
        id: runId,
        stepId: stepNode.id,
        planId: stepNode.planId || '',
        method: activeMethod,
        inputRevisions: { ...(stepNode.inputRevisions || {}) },
        artifactIds: artifactNodes.map(a => a.id),
        status: nextStatus,
        startedAt: artifact.createdAt,
        finishedAt: now,
        error: failureText,
        harness: harness.slice(0, 60),
        workspaceRelPath: isolated.relativeRunPath,
        proposalId: plan?.proposalId,
        routeId: plan?.routeId,
      };
      if (existingRunIdx >= 0) {
        runs[existingRunIdx] = runRecord;
      } else {
        runs.push(runRecord);
      }
      graph.runs = runs;
    }

    graph.revision = (graph.revision || 0) + 1;
    graph.updatedAt = now;
  }

  persist();
  return { artifact, judge };
}

export async function reportCodingRuntimeErrors(
  projectId: string,
  state: AgentState,
  runId: string,
  errors: string[],
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const target = orca.codingRuns.find(item => item.runId === runId);
  if (!target) throw new Error('找不到对应的 Code Lab 运行记录。');

  const mergedErrors = [...new Set([...(target.judge?.runtimeErrors || []), ...errors])].slice(0, 20);
  target.judge = await evaluateCodingArtifact({
    html: target.html,
    files: target.files,
    tier: target.tier,
    runDir: runWorkspaceDir(projectId, runId),
    runtimeErrors: mergedErrors,
  });
  target.updatedAt = new Date().toISOString();
  persist();
  return target;
}

export async function rerunCodingJudge(
  projectId: string,
  state: AgentState,
  runId: string,
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const target = orca.codingRuns.find(item => item.runId === runId);
  if (!target) throw new Error('找不到对应的 Code Lab 运行记录。');

  target.judge = await evaluateCodingArtifact({
    html: target.html,
    files: target.files,
    tier: target.tier,
    runDir: runWorkspaceDir(projectId, runId),
  });
  target.updatedAt = new Date().toISOString();
  persist();
  return target;
}

export async function reviewCodingRunWithLlm(
  projectId: string,
  state: AgentState,
  runId: string,
  request: OrcaLlmReviewRequest,
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const target = orca.codingRuns.find(item => item.runId === runId);
  if (!target) throw new Error('找不到对应的 Code Lab 运行记录。');
  if (target.status !== 'completed') throw new Error('只能对已完成的编码产物执行 LLM 评审。');

  const model = request.model?.trim() || state.model || target.model;
  const { verdict, estimatedCostUsd } = await runLlmReviewForArtifact({
    projectId,
    artifact: target,
    harness: request.harness as AgentHarnessId,
    model,
    effort: request.effort || 'low',
    budgetCapUsd: orca.budgetCapUsd,
  });
  target.llmReview = verdict;
  target.estimatedCostUsd = Math.round(((target.estimatedCostUsd || 0) + estimatedCostUsd) * 10000) / 10000;
  target.updatedAt = new Date().toISOString();
  persist();
  return target;
}

export async function adoptCodingRun(
  projectId: string,
  state: AgentState,
  runId: string,
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const target = orca.codingRuns.find(item => item.runId === runId);
  if (!target) throw new Error('找不到对应的 Code Lab 运行记录。');
  if (target.status !== 'completed') throw new Error('只能采纳已完成的编码实验产物。');

  const merged = await adoptRunWorkspace(projectId, runId);
  const now = new Date().toISOString();
  for (const run of orca.codingRuns) {
    run.adopted = run.runId === runId;
  }
  target.updatedAt = now;

  if (target.stepId && state.experiment) {
    const graph = state.experiment;
    const stepNode = graph.nodes.find(n => n.id === target.stepId);
    const artifactNode = graph.nodes.find(n => n.kind === 'artifact' && (n.runId === runId || n.inputs.includes(target.stepId!)));
    const targetPlanId = stepNode?.planId || artifactNode?.planId;
    if (targetPlanId && graph.plans?.length) {
      for (const plan of graph.plans) {
        if (plan.id === targetPlanId) {
          plan.adopted = true;
          if (artifactNode) plan.selectedArtifactId = artifactNode.id;
        } else if (plan.adopted) {
          plan.adopted = false;
        }
      }
      graph.revision = (graph.revision || 0) + 1;
      graph.updatedAt = now;
    }
  }

  persist();
  return { artifact: target, copiedFiles: merged.copiedFiles };
}

const BAKEOFF_SYSTEM_INSTRUCTIONS = `You are a frontier coding contender inside AI Creative Lab's RunMatrix Multi-Model Bake-off.
Your task is to produce a complete, polished, self-contained interactive web application or prototype as a single valid HTML5 document (inline CSS + inline JavaScript, optional CDN libraries only from cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com, or esm.sh).
You also have access to the shared platform_tools MCP server when workspace context or media assets are relevant.
Requirements:
1. Return the complete HTML inside a single \`\`\`html fenced code block.
2. Make it visually refined, responsive, immediately interactive, and bug-free with zero syntax or runtime errors.
3. Do NOT leave TODO placeholders or broken external asset links.`;

/**
 * Launches a parallel 2D (Approach x Model/Harness) Coding Bake-off,
 * gated by Orca's concurrency semaphore & budget governor, with shared platform_tools MCP pass-through.
 */
export async function launchOrcaBakeoff(
  projectId: string,
  state: AgentState,
  request: OrcaBakeoffRequest,
  persist: () => void,
  issueToken?: (projectId: string) => string,
) {
  const orca = ensureOrcaState(state);
  const budgetCap = request.budgetCapUsd ?? orca.budgetCapUsd;
  assertOrcaBudgetAvailable(projectId, budgetCap);

  const bakeoffId = `bakeoff-${randomUUID().slice(0, 8)}`;
  const tier = request.tier || classifyCodingTier(request.prompt);
  const now = new Date().toISOString();
  const shouldMountMcp = Boolean(request.mountMcp !== false && issueToken);

  const launched: OrcaCodingArtifact[] = [];
  for (const contender of request.contenders) {
    const adapter = getHarnessAdapter(contender.harness as AgentHarnessId);
    if (!adapter || !adapter.descriptor.available) {
      throw new Error(`执行引擎 ${contender.harness} 当前不可用，请先选择已启用的 Harness（如 codex）。`);
    }
    const runId = `run-${randomUUID().slice(0, 8)}`;
    const isolated = await prepareIsolatedRunWorkspace(projectId, runId);
    const artifact: OrcaCodingArtifact = {
      id: `code-${randomUUID().slice(0, 8)}`,
      runId,
      title: contender.title?.trim() || `${request.title?.trim() || request.prompt.slice(0, 28)} · ${contender.model}`,
      prompt: request.prompt,
      approach: contender.approach || `${contender.harness} / ${contender.model}`,
      harness: contender.harness,
      model: contender.model,
      effort: contender.effort || 'low',
      tier,
      status: 'running',
      workspaceRelPath: isolated.relativeRunPath,
      entryPath: 'index.html',
      files: [],
      mcpMounted: shouldMountMcp,
      estimatedCostUsd: 0,
      adopted: false,
      createdAt: now,
      updatedAt: now,
    };
    launched.push(artifact);
  }

  orca.codingRuns = [...orca.codingRuns.slice(-(24 - launched.length)), ...launched];
  orca.activeCompareRunIds = launched.map(item => item.runId);
  orca.lastBakeoffId = bakeoffId;
  if (request.budgetCapUsd) orca.budgetCapUsd = request.budgetCapUsd;
  persist();

  void Promise.allSettled(
    launched.map(async (artifact, idx) => {
      const contender = request.contenders[idx];
      const adapter = getHarnessAdapter(contender.harness as AgentHarnessId)!;
      const runDir = runWorkspaceDir(projectId, artifact.runId);
      const approachNote = contender.approach ? `\n\n指定方案方向：${contender.approach}` : '';
      const fullPrompt = `${request.prompt}${approachNote}`;
      const mcpServer = shouldMountMcp && issueToken ? buildPlatformMcpConfig(projectId, issueToken(projectId)) : undefined;

      let release: (() => void) | undefined;
      try {
        assertOrcaBudgetAvailable(projectId, budgetCap);
        release = await acquireOrcaSlot(projectId);
        const result = await adapter.runIsolatedTurn({
          projectId,
          runId: artifact.runId,
          cwd: runDir,
          model: contender.model,
          effort: contender.effort || 'low',
          prompt: fullPrompt,
          systemInstructions: BAKEOFF_SYSTEM_INSTRUCTIONS,
          mountMcp: Boolean(mcpServer),
          mcpServer,
        });
        const cost = estimateOrcaTurnCostUsd(contender.model, fullPrompt.length, result.text.length);
        recordOrcaCost(projectId, cost);

        let html = extractHtmlFromAssistantText(result.text);
        let files = await listRunWorkspaceFiles(projectId, artifact.runId);
        if (!html) {
          html = files.find(f => f.language === 'html')?.content;
        }
        if (html && !files.some(f => f.path === 'index.html')) {
          await writeRunFiles(projectId, artifact.runId, [], { path: 'index.html', html });
          files = await listRunWorkspaceFiles(projectId, artifact.runId);
        }

        const current = orca.codingRuns.find(item => item.runId === artifact.runId);
        if (!current) return;

        current.durationMs = result.durationMs;
        current.files = files;
        current.html = html;
        current.mcpMounted = result.mcpMounted;
        current.estimatedCostUsd = Math.round(((current.estimatedCostUsd || 0) + cost) * 10000) / 10000;
        current.updatedAt = new Date().toISOString();

        if (result.status !== 'completed' || (!html && files.length === 0)) {
          current.status = 'failed';
          current.error = result.error || '未能产出可预览的代码文件，请检查模型配置后重试。';
        } else {
          current.status = 'completed';
          current.error = undefined;
          current.judge = await evaluateCodingArtifact({ html, files, tier: current.tier, runDir });
          if (request.runLlmReview) {
            release();
            release = undefined;
            try {
              const reviewRes = await runLlmReviewForArtifact({
                projectId,
                artifact: current,
                harness: 'codex',
                model: request.reviewerModel?.trim() || state.model || contender.model,
                effort: 'low',
                budgetCapUsd: budgetCap,
              });
              current.llmReview = reviewRes.verdict;
              current.estimatedCostUsd = Math.round(((current.estimatedCostUsd || 0) + reviewRes.estimatedCostUsd) * 10000) / 10000;
            } catch { /* Keep Objective Judge result if optional LLM review fails. */ }
          }
        }
        persist();
      } catch (error) {
        const current = orca.codingRuns.find(item => item.runId === artifact.runId);
        if (!current) return;
        current.status = 'failed';
        current.error = error instanceof Error ? error.message : String(error);
        current.updatedAt = new Date().toISOString();
        persist();
      } finally {
        release?.();
      }
    }),
  );

  return { bakeoffId, runs: launched };
}

const PROPOSE_ROUTES_SYSTEM_INSTRUCTIONS = `You are a Principal Creative Coding Architect.
Given a user's coding/prototype goal, propose distinct, concrete, meaningfully different implementation routes/methods (for example: different rendering engines, interaction paradigms, visual aesthetics, or algorithmic architectures).
Output ONLY a strict JSON object with this exact shape (no markdown commentary outside JSON):
{
  "routes": [
    {
      "title": "简短路线名称（10-20字）",
      "summary": "该路线的核心技术选型、视觉/交互特点与适用场景（25-60字）",
      "approach": "给编码 Agent 的明确实现约束与技术方向（30-100字）",
      "recommended": true
    }
  ]
}
Use Chinese for all text fields. Make every route genuinely differentiated, practical, and directly buildable in a self-contained HTML5 prototype.`;

function defaultFallbackRoutes(prompt: string, count: number): OrcaRouteProposal[] {
  const snippet = prompt.trim().slice(0, 24) || '当前交互原型';
  const base: OrcaRouteProposal[] = [
    {
      id: 'route-a',
      title: '极简高交互原理解构',
      summary: `围绕「${snippet}」优先保证核心交互响应、参数可调与结构清晰，零冗余装饰。`,
      approach: '极简高交互原理解构：纯 Canvas 2D / 原生 DOM，强调低延迟交互控制面板与清晰视觉层级。',
      recommended: true,
    },
    {
      id: 'route-b',
      title: '视觉表现力与动效优先',
      summary: `围绕「${snippet}」突出光影、层次感、物理缓动与沉浸式氛围表现。`,
      approach: '视觉表现力与动效优先：强化光影层次、细腻微动效、景深与沉浸式画廊质感。',
      recommended: true,
    },
    {
      id: 'route-c',
      title: '实验性架构与差异化表达',
      summary: `围绕「${snippet}」采用非常规视角、程序化生成或模块化实验画布做差异化探索。`,
      approach: '实验性架构与差异化表达：尝试程序化视觉、多视图联动或数据驱动参数化构图。',
      recommended: false,
    },
    {
      id: 'route-d',
      title: '工程化仪表盘与可观测性',
      summary: `围绕「${snippet}」结合实时指标 HUD、状态预设与可复现导出能力。`,
      approach: '工程化仪表盘与可观测性：内置实时 FPS/参数 HUD、预设方案切换与状态重置。',
      recommended: false,
    },
  ];
  return base.slice(0, Math.max(2, Math.min(4, count)));
}

export function parseProposedRoutesJson(text: string, fallbackPrompt: string, count = 3): OrcaRouteProposal[] {
  const cleaned = text.trim();
  const candidates: string[] = [];
  const fenced = /```(?:json)?\s*\n([\s\S]*?)```/i.exec(cleaned);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }
  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    candidates.push(cleaned.slice(firstBracket, lastBracket + 1));
  }

  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { routes?: unknown }).routes))
          ? (parsed as { routes: unknown[] }).routes
          : null;
      if (!list || list.length === 0) continue;
      const routes: OrcaRouteProposal[] = [];
      for (let i = 0; i < list.length && routes.length < 4; i++) {
        const item = list[i] as Record<string, unknown>;
        const title = typeof item?.title === 'string' ? item.title.trim() : '';
        if (!title) continue;
        const summary = typeof item?.summary === 'string' && item.summary.trim()
          ? item.summary.trim().slice(0, 260)
          : title;
        const approach = typeof item?.approach === 'string' && item.approach.trim()
          ? item.approach.trim().slice(0, 240)
          : `${title}：${summary}`.slice(0, 240);
        routes.push({
          id: `route-${String.fromCharCode(97 + routes.length)}`,
          title: title.slice(0, 120),
          summary,
          approach,
          recommended: typeof item?.recommended === 'boolean' ? item.recommended : routes.length < 2,
        });
      }
      if (routes.length >= 2) return routes;
    } catch {
      /* Try next JSON candidate. */
    }
  }
  return defaultFallbackRoutes(fallbackPrompt, count);
}

/**
 * Proposes differentiated coding routes/methods for the current task without executing them,
 * enabling a "Propose -> Multi-Select -> Execute" workflow similar to the Experiment Workbench.
 */
export async function proposeOrcaRoutes(
  projectId: string,
  state: AgentState,
  request: OrcaProposeRoutesRequest,
) {
  const orca = ensureOrcaState(state);
  const model = request.model?.trim() || state.model || 'deepseek-flash';
  const count = request.count ?? 3;
  const adapter = getHarnessAdapter('codex');
  if (!adapter || !adapter.descriptor.available) {
    return { routes: defaultFallbackRoutes(request.prompt, count), model, source: 'fallback' as const };
  }

  const runId = `proposal-${randomUUID().slice(0, 8)}`;
  const runDir = runWorkspaceDir(projectId, runId);
  await fs.mkdir(runDir, { recursive: true, mode: 0o700 });
  const promptText = `当前编码/交互原型需求：\n${request.prompt}\n\n请给出 ${count} 条差异化、可并行对照实验的实现路线/方法（严格输出 JSON）。`;

  let release: (() => void) | undefined;
  try {
    assertOrcaBudgetAvailable(projectId, orca.budgetCapUsd);
    release = await acquireOrcaSlot(projectId);
    const result = await adapter.runIsolatedTurn({
      projectId,
      runId,
      cwd: runDir,
      model,
      effort: 'low',
      prompt: promptText,
      systemInstructions: PROPOSE_ROUTES_SYSTEM_INSTRUCTIONS,
      mountMcp: false,
      timeoutMs: 45_000,
    });
    const cost = estimateOrcaTurnCostUsd(model, promptText.length, result.text.length);
    recordOrcaCost(projectId, cost);
    if (result.status !== 'completed' || !result.text.trim()) {
      return { routes: defaultFallbackRoutes(request.prompt, count), model, source: 'fallback' as const };
    }
    const routes = parseProposedRoutesJson(result.text, request.prompt, count);
    return { routes, model, source: 'ai' as const, durationMs: result.durationMs };
  } catch {
    return { routes: defaultFallbackRoutes(request.prompt, count), model, source: 'fallback' as const };
  } finally {
    release?.();
    await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function launchOrcaPipeline(
  projectId: string,
  state: AgentState,
  request: OrcaPipelineRequest,
  persist: () => void,
  issueToken?: (projectId: string) => string,
) {
  return runPipeline({
    projectId,
    state,
    request,
    classifyTier: prompt => classifyCodingTier(prompt),
    ensureState: ensureOrcaState,
    issueToken,
    persist,
  });
}
