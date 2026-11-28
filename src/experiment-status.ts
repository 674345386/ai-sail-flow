import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import type { GeneratedVideo } from '../shared/domain';
import { minimaxVideoRecoverable, VIDEO_GENERATION_FAILED, VIDEO_STATUS_UNCONFIRMED } from '../shared/minimax-video';

export type ExperimentNodePresentation = { label: string; hint?: string; completedArtifactId?: string; awaitingConfirmation?: boolean };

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
  const label = experimentStatusLabels[node.status];
  if (node.kind === 'artifact' && node.status === 'failed' && video) {
    if (minimaxVideoRecoverable(video)) return { label: VIDEO_STATUS_UNCONFIRMED, hint: '稍后查看进度。', awaitingConfirmation: true };
    return { label, hint: VIDEO_GENERATION_FAILED };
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
