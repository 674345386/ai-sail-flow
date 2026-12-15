import type { AgentMessageAction } from './agent-message';
import type { ExperimentGraph, ExperimentNode } from './experiment';
import type { AgentTurnAction } from './experiment-planning';

export type LiveExecutionTarget =
  | AgentTurnAction
  | Pick<AgentMessageAction, 'kind' | 'proposalId' | 'routeIds' | 'stepId'>;

/**
 * Resolves the step node IDs targeted by an execute-routes or execute-step action.
 * For multi-step routes, selects only the first unfinished step per route so sequential
 * pipelines do not prematurely highlight downstream steps as running.
 */
export function resolveActionTargetStepIds(
  graph: ExperimentGraph | undefined,
  action: LiveExecutionTarget | undefined,
): string[] {
  if (!graph || !action) return [];
  if ('type' in action) {
    if (action.type === 'execute-step') {
      const stepId = action.stepId;
      if (!stepId) return [];
      return graph.nodes.some(node => node.id === stepId && node.kind === 'step') ? [stepId] : [];
    }
    if (action.type === 'execute-routes') {
      return resolveRouteTargetStepIds(graph, action.proposalId, action.routeIds || []);
    }
    return [];
  }
  if (action.kind === 'execute-step') {
    const stepId = action.stepId;
    if (!stepId) return [];
    return graph.nodes.some(node => node.id === stepId && node.kind === 'step') ? [stepId] : [];
  }
  if (action.kind === 'execute-routes') {
    return resolveRouteTargetStepIds(graph, action.proposalId, action.routeIds || []);
  }
  return [];
}

function resolveRouteTargetStepIds(
  graph: ExperimentGraph,
  proposalId: string | undefined,
  routeIds: string[],
): string[] {
  if (!routeIds.length) return [];
  const routeSet = new Set(routeIds);
  const planIds = (graph.plans || [])
    .filter(plan => (!proposalId || plan.proposalId === proposalId) && !!plan.routeId && routeSet.has(plan.routeId))
    .map(plan => plan.id);
  if (!planIds.length) return [];
  const stepIds: string[] = [];
  for (const planId of planIds) {
    const planSteps = graph.nodes
      .filter(node => node.kind === 'step' && node.planId === planId)
      .sort((a, b) => (a.routeStepIndex ?? 0) - (b.routeStepIndex ?? 0));
    const pending = planSteps.find(step => step.status !== 'completed');
    if (pending) stepIds.push(pending.id);
  }
  return stepIds;
}

function isEmptyPendingArtifact(node: ExperimentNode, targetStepIds: ReadonlySet<string>) {
  return node.kind === 'artifact'
    && node.inputs.some(inputId => targetStepIds.has(inputId))
    && !node.url
    && !node.content
    && node.status !== 'completed';
}

function fallbackNodeStatus(node: ExperimentNode): ExperimentNode['status'] {
  if (node.url || node.content) return 'completed';
  if (node.error) return 'failed';
  return 'planned';
}

function hasActiveRunForNode(graph: ExperimentGraph, node: ExperimentNode) {
  return (graph.runs || []).some(
    run => run.status === 'running' && (run.stepId === node.id || run.artifactIds.includes(node.id)),
  );
}

/**
 * Optimistically marks targeted step and empty artifact nodes as `running` when
 * an execute-routes or execute-step agent turn starts.
 */
export function markOptimisticRunningNodes(
  graph: ExperimentGraph,
  action: LiveExecutionTarget | undefined,
): { graph: ExperimentGraph; nodeIds: string[] } {
  const stepIds = resolveActionTargetStepIds(graph, action);
  if (!stepIds.length) return { graph, nodeIds: [] };
  const stepSet = new Set(stepIds);
  const changedIds: string[] = [];
  const nextNodes = graph.nodes.map(node => {
    const shouldMarkStep = node.kind === 'step' && stepSet.has(node.id) && node.status !== 'running';
    const shouldMarkArtifact = isEmptyPendingArtifact(node, stepSet) && node.status !== 'running';
    if (!shouldMarkStep && !shouldMarkArtifact) return node;
    changedIds.push(node.id);
    return { ...node, status: 'running' as const };
  });
  if (!changedIds.length) return { graph, nodeIds: [] };
  return {
    graph: { ...graph, nodes: nextNodes, updatedAt: new Date().toISOString() },
    nodeIds: changedIds,
  };
}

/**
 * Reverts any still-`running` optimistic nodes that were not completed or backed
 * by an active ExperimentRun when a turn finishes, fails, or is interrupted.
 */
export function clearOptimisticRunningNodes(
  graph: ExperimentGraph | undefined,
  nodeIds: Iterable<string>,
): { graph: ExperimentGraph | undefined; changed: boolean } {
  if (!graph) return { graph, changed: false };
  const tracked = new Set(nodeIds);
  if (!tracked.size) return { graph, changed: false };
  let changed = false;
  const nextNodes = graph.nodes.map(node => {
    if (!tracked.has(node.id) || node.status !== 'running' || hasActiveRunForNode(graph, node)) return node;
    changed = true;
    return { ...node, status: fallbackNodeStatus(node) };
  });
  if (!changed) return { graph, changed: false };
  return {
    graph: { ...graph, nodes: nextNodes, updatedAt: new Date().toISOString() },
    changed: true,
  };
}

/**
 * Restart-recovery helper: clears any orphaned `running` nodes that have no
 * active running ExperimentRun when an agent session was interrupted by restart.
 */
export function clearOrphanedRunningNodes(
  graph: ExperimentGraph | undefined,
): { graph: ExperimentGraph | undefined; changed: boolean } {
  if (!graph) return { graph, changed: false };
  let changed = false;
  const nextNodes = graph.nodes.map(node => {
    if (node.status !== 'running' || hasActiveRunForNode(graph, node)) return node;
    changed = true;
    return { ...node, status: fallbackNodeStatus(node) };
  });
  if (!changed) return { graph, changed: false };
  return {
    graph: { ...graph, nodes: nextNodes, updatedAt: new Date().toISOString() },
    changed: true,
  };
}

/**
 * Non-mutating frontend overlay so in-flight turns (including sessions started
 * before optimistic server persistence) immediately reflect live running motion
 * on the targeted step and output cards.
 */
export function applyLiveExecutionOverlay(
  graph: ExperimentGraph,
  agentRunning: boolean | undefined,
  activeAction: LiveExecutionTarget | undefined,
): ExperimentGraph {
  if (!agentRunning || !activeAction) return graph;
  const stepIds = resolveActionTargetStepIds(graph, activeAction);
  if (!stepIds.length) return graph;
  const stepSet = new Set(stepIds);
  let changed = false;
  const nextNodes = graph.nodes.map(node => {
    const shouldMarkStep = node.kind === 'step' && stepSet.has(node.id) && node.status !== 'running';
    const shouldMarkArtifact = isEmptyPendingArtifact(node, stepSet) && node.status !== 'running';
    if (!shouldMarkStep && !shouldMarkArtifact) return node;
    changed = true;
    return { ...node, status: 'running' as const };
  });
  return changed ? { ...graph, nodes: nextNodes } : graph;
}
