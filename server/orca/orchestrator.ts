import { randomUUID } from 'node:crypto';
import type { AgentState } from '../../shared/intelligent-ui';
import {
  type AgentHarnessId,
  type OrcaAgentState,
  type OrcaBakeoffRequest,
  type OrcaCodeFile,
  type OrcaCodingArtifact,
  type OrcaCodingTier,
  type PublishCodingPreviewInput,
} from '../../shared/orca';
import { getHarnessAdapter, listHarnessDescriptors, registerHarnessAdapter } from './harness';
import { codexHarnessAdapter } from './codex-harness';
import { adoptRunWorkspace, listRunWorkspaceFiles, prepareIsolatedRunWorkspace, runWorkspaceDir, writeRunFiles } from './workspace-isolation';
import { evaluateCodingArtifact } from './judge';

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

export function getOrcaOverview(state: AgentState) {
  const orca = ensureOrcaState(state);
  return {
    activeHarness: orca.activeHarness,
    harnesses: listHarnessDescriptors(),
    codingRuns: orca.codingRuns,
    activeCompareRunIds: orca.activeCompareRunIds || [],
    lastBakeoffId: orca.lastBakeoffId,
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
    adopted: existingIndex >= 0 ? orca.codingRuns[existingIndex].adopted : false,
    createdAt: existingIndex >= 0 ? orca.codingRuns[existingIndex].createdAt : now,
    updatedAt: now,
  };

  if (existingIndex >= 0) {
    orca.codingRuns[existingIndex] = artifact;
  } else {
    orca.codingRuns = [...orca.codingRuns.slice(-23), artifact];
  }

  // Sync judge verdict to ExperimentGraph node if bound to a step
  if (input.stepId && judge && state.experiment) {
    const target = state.experiment.nodes.find(n => n.id === input.stepId || n.inputs.includes(input.stepId!));
    if (target) {
      target.qualityCheck = {
        status: judge.status,
        score: judge.score,
        summary: judge.summary,
        issues: judge.checks.filter(c => c.status !== 'pass').map(c => `${c.name}: ${c.summary}`),
        suggestion: judge.status === 'fail' ? '请根据客观裁判的语法/运行时诊断修复代码后重新发布预览。' : '',
        checkedAt: judge.checkedAt,
        frameUrls: [],
      };
    }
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
  for (const run of orca.codingRuns) {
    run.adopted = run.runId === runId;
  }
  target.updatedAt = new Date().toISOString();
  persist();
  return { artifact: target, copiedFiles: merged.copiedFiles };
}

const BAKEOFF_SYSTEM_INSTRUCTIONS = `You are a frontier coding contender inside AI Creative Lab's Orca Multi-Model Bake-off.
Your task is to produce a complete, polished, self-contained interactive web application or prototype as a single valid HTML5 document (inline CSS + inline JavaScript, optional CDN libraries only from cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com, or esm.sh).
Requirements:
1. Return the complete HTML inside a single \`\`\`html fenced code block.
2. Make it visually refined, responsive, immediately interactive, and bug-free with zero syntax or runtime errors.
3. Do NOT leave TODO placeholders or broken external asset links.`;

/**
 * Launches a parallel 2D (Approach x Model/Harness) Coding Bake-off.
 * Each contender executes in an isolated `runs/<runId>` directory and is scored by the same Objective Judge.
 */
export async function launchOrcaBakeoff(
  projectId: string,
  state: AgentState,
  request: OrcaBakeoffRequest,
  persist: () => void,
) {
  const orca = ensureOrcaState(state);
  const bakeoffId = `bakeoff-${randomUUID().slice(0, 8)}`;
  const tier = request.tier || classifyCodingTier(request.prompt);
  const now = new Date().toISOString();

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
      effort: contender.effort || 'medium',
      tier,
      status: 'running',
      workspaceRelPath: isolated.relativeRunPath,
      entryPath: 'index.html',
      files: [],
      adopted: false,
      createdAt: now,
      updatedAt: now,
    };
    launched.push(artifact);
  }

  orca.codingRuns = [...orca.codingRuns.slice(-(24 - launched.length)), ...launched];
  orca.activeCompareRunIds = launched.map(item => item.runId);
  orca.lastBakeoffId = bakeoffId;
  persist();

  // Execute all contenders concurrently in isolated run workspaces
  void Promise.allSettled(
    launched.map(async (artifact, idx) => {
      const contender = request.contenders[idx];
      const adapter = getHarnessAdapter(contender.harness as AgentHarnessId)!;
      const runDir = runWorkspaceDir(projectId, artifact.runId);
      const approachNote = contender.approach ? `\n\n指定方案方向：${contender.approach}` : '';
      try {
        const result = await adapter.runIsolatedTurn({
          projectId,
          runId: artifact.runId,
          cwd: runDir,
          model: contender.model,
          effort: contender.effort || 'medium',
          prompt: `${request.prompt}${approachNote}`,
          systemInstructions: BAKEOFF_SYSTEM_INSTRUCTIONS,
        });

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
        current.updatedAt = new Date().toISOString();

        if (result.status !== 'completed' || (!html && files.length === 0)) {
          current.status = 'failed';
          current.error = result.error || '未能产出可预览的代码文件，请检查模型配置后重试。';
        } else {
          current.status = 'completed';
          current.error = undefined;
          current.judge = await evaluateCodingArtifact({ html, files, tier: current.tier, runDir });
        }
        persist();
      } catch (error) {
        const current = orca.codingRuns.find(item => item.runId === artifact.runId);
        if (!current) return;
        current.status = 'failed';
        current.error = error instanceof Error ? error.message : String(error);
        current.updatedAt = new Date().toISOString();
        persist();
      }
    }),
  );

  return { bakeoffId, runs: launched };
}
