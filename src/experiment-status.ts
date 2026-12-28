import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode, type ExperimentRun } from '../shared/experiment';
import type { GeneratedVideo } from '../shared/domain';
import { diagnoseFailureReason } from '../shared/failure-diagnostics';
import { minimaxVideoRecoverable, VIDEO_GENERATION_FAILED, VIDEO_STATUS_UNCONFIRMED } from '../shared/minimax-video';

export type ExperimentNodePresentation = { label: string; hint?: string; completedArtifactId?: string; awaitingConfirmation?: boolean };

/**
 * Removes earlier failed runs for any step that subsequently achieved a completed run.
 * Preserves failed runs when no later completed run exists (so errors remain visible for retry).
 */
export function pruneSupersededFailedRuns(runs: ExperimentRun[] = []): ExperimentRun[] {
  const lastCompletedIdxByStep = new Map<string, number>();
  runs.forEach((run, idx) => {
    if (run.status === 'completed') lastCompletedIdxByStep.set(run.stepId, idx);
  });
  return runs.filter((run, idx) => {
    if (run.status !== 'failed') return true;
    const lastCompleted = lastCompletedIdxByStep.get(run.stepId);
    return lastCompleted === undefined || idx > lastCompleted;
  });
}

/**
 * Removes earlier failed artifacts for a step once a subsequent completed artifact (or run) exists.
 * Preserves failed artifacts if the step has no later success.
 */
export function pruneSupersededFailedArtifacts(artifacts: ExperimentNode[], stepRuns: ExperimentRun[] = []): ExperimentNode[] {
  let lastCompletedArtifactIdx = -1;
  artifacts.forEach((artifact, idx) => {
    if (artifact.status === 'completed') lastCompletedArtifactIdx = idx;
  });
  const keptRunIds = stepRuns.length ? new Set(pruneSupersededFailedRuns(stepRuns).map(run => run.id)) : null;
  return artifacts.filter((artifact, idx) => {
    if (artifact.status !== 'failed') return true;
    if (lastCompletedArtifactIdx >= 0 && idx < lastCompletedArtifactIdx) return false;
    if (keptRunIds && artifact.runId && !keptRunIds.has(artifact.runId)) return false;
    return true;
  });
}

/**
 * Returns sourceIds of failed artifacts that have been superseded by a later completed artifact
 * on the same step, so auxiliary sidebars (e.g. 素材与产物) stay consistent with the canvas.
 */
export function supersededFailedSourceIds(graph?: ExperimentGraph): Set<string> {
  const suppressed = new Set<string>();
  if (!graph) return suppressed;
  for (const step of graph.nodes.filter(node => node.kind === 'step')) {
    const rawArtifacts = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
    if (!rawArtifacts.some(a => a.status === 'failed')) continue;
    const stepRuns = (graph.runs || []).filter(run => run.stepId === step.id);
    const keptIds = new Set(pruneSupersededFailedArtifacts(rawArtifacts, stepRuns).map(a => a.id));
    for (const artifact of rawArtifacts) {
      if (artifact.status === 'failed' && !keptIds.has(artifact.id) && artifact.sourceId) {
        suppressed.add(artifact.sourceId);
      }
    }
  }
  return suppressed;
}

export function completedPlanArtifact(graph: ExperimentGraph, planId?: string, includeOriginal = false): ExperimentNode | undefined {
  const seen = new Set<string>();
  while (planId && !seen.has(planId)) {
    seen.add(planId);
    const artifact = graph.nodes.filter(node => node.planId === planId && node.kind === 'artifact' && node.status === 'completed' && (node.sourceId || node.content.trim())).at(-1);
    if (artifact) return artifact;
    planId = includeOriginal ? graph.plans?.find(plan => plan.id === planId)?.basedOn : undefined;
  }
  return undefined;
}

/** Describe the selected method and empty alternatives without changing execution evidence. */
export function experimentNodePresentation(node: ExperimentNode, graph: ExperimentGraph, video?: GeneratedVideo): ExperimentNodePresentation {
  if (node.preparing) return { label: '准备中', hint: '尚未提交生成请求。' };
  if (node.status === 'failed' && node.error?.includes('结果待核对')) return { label: '结果待核对', hint: '请先查看原任务，避免重复扣费。', awaitingConfirmation: true };
  const label = experimentStatusLabels[node.status];
  if (node.kind === 'artifact' && node.status === 'failed' && video) {
    if (minimaxVideoRecoverable(video)) return { label: VIDEO_STATUS_UNCONFIRMED, hint: '稍后查看进度。', awaitingConfirmation: true };
    const diag = diagnoseFailureReason(node.error);
    return { label, hint: node.error ? `${diag.title}：${diag.explanation}` : VIDEO_GENERATION_FAILED };
  }
  if (node.status === 'failed') {
    const sourceRun = node.runId ? graph.runs?.find(run => run.id === node.runId) : undefined;
    const rawError = node.error || sourceRun?.error;
    const diag = diagnoseFailureReason(rawError);
    return { label, hint: `${diag.title}：${diag.explanation}` };
  }
  if (node.status !== 'planned') return { label };
  const plan = graph.plans?.find(item => item.id === node.planId);
  const untouchedAlternative = !!plan?.basedOn && !graph.runs?.some(run => run.planId === plan.id);
  const originalOutput = untouchedAlternative ? completedPlanArtifact(graph, plan?.basedOn, true) : undefined;
  if (node.kind === 'artifact' && !node.runId && !node.sourceId && !node.content.trim()) return {
    label: '待生成', hint: untouchedAlternative ? '这条备选方案尚未生成，点击生成后将在这里呈现结果。' : '点击生成后将在这里呈现结果。', completedArtifactId: originalOutput?.id,
  };
  if (node.kind !== 'step') return { label };
  if (untouchedAlternative) return { label: '待生成', hint: originalOutput ? '原方案已有完成结果，这条备选尚未生成。' : '这是一条独立备选，尚未生成结果。', completedArtifactId: originalOutput?.id };
  const method = activeExperimentMethod(node);
  const runs = graph.runs?.filter(run => run.stepId === node.id) || [];
  if (runs.length && !runs.some(run => run.method.id === method?.id)) {
    const outputIds = new Set(runs.filter(run => run.status === 'completed').flatMap(run => run.artifactIds));
    const completed = graph.nodes.filter(item => outputIds.has(item.id) && item.status === 'completed').at(-1);
    return { label: '新版待生成', hint: completed ? `当前修改（${method?.title || '新版'}）尚未生成，旧版结果仍保留。` : `当前修改（${method?.title || '新版'}）尚未生成。`, completedArtifactId: completed?.id };
  }
  return { label };
}
