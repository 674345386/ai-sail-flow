import type { ExperimentGraph, ExperimentMethod, ExperimentNode, ExperimentRun } from './experiment';

export type NodeDeletionBlockReason = 'not-found' | 'running' | 'has-dependents';

export type NodeDeletionDecision =
  | {
      deletable: true;
      targetId: string;
      cascadeNodeIds: string[];
      pruneRunIds: string[];
    }
  | {
      deletable: false;
      targetId: string;
      reasonCode: NodeDeletionBlockReason;
      reason: string;
      dependentNodeIds: string[];
      dependentRunIds: string[];
    };

export type NodeDeletionOptions = {
  /** When deleting a terminal leaf artifact, also remove its producer step if that step has no other runs/outputs/dependents. */
  pruneEmptyStep?: boolean;
};

function methodUsesSourceId(method: ExperimentMethod, sourceId: string): boolean {
  if (method.referenceIds.includes(sourceId)) return true;
  if (method.parameters?.firstFrameId === sourceId) return true;
  if (method.parameters?.lastFrameId === sourceId) return true;
  return false;
}

function sameMethodCore(a: ExperimentMethod, b: ExperimentMethod): boolean {
  return a.id === b.id && a.prompt.trim() === b.prompt.trim();
}

/**
 * Single Source of Truth for node deletion eligibility & atomic leaf-pruning scope.
 *
 * A node (including an executed artifact or step with run history) is deletable if and only if:
 * 1. Neither the node nor any run/artifact in its atomic deletion scope is currently `running`.
 * 2. Zero surviving nodes, methods (inputs / referenceIds / firstFrameId / lastFrameId), or
 *    surviving historical runs depend on any node in the deletion scope.
 */
export function evaluateExperimentNodeDeletion(
  graph: ExperimentGraph,
  nodeId: string,
  options: NodeDeletionOptions = {},
): NodeDeletionDecision {
  const nodes = graph.nodes || [];
  const runs = graph.runs || [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  const target = byId.get(nodeId);

  if (!target) {
    return {
      deletable: false,
      targetId: nodeId,
      reasonCode: 'not-found',
      reason: '找不到这个节点，请刷新实验台。',
      dependentNodeIds: [],
      dependentRunIds: [],
    };
  }

  const scopeNodeIds = new Set<string>([target.id]);
  const pruneRunIds = new Set<string>();

  if (target.status === 'running') {
    return {
      deletable: false,
      targetId: nodeId,
      reasonCode: 'running',
      reason: '节点正在执行中，请等待结束后再删除。',
      dependentNodeIds: [],
      dependentRunIds: [],
    };
  }

  if (target.kind === 'artifact') {
    const owningRuns = runs.filter(run => run.artifactIds.includes(target.id));
    if (owningRuns.some(run => run.status === 'running')) {
      return {
        deletable: false,
        targetId: nodeId,
        reasonCode: 'running',
        reason: '该产物所属任务仍在执行中，请等待结束后再删除。',
        dependentNodeIds: [],
        dependentRunIds: [],
      };
    }

    for (const run of owningRuns) {
      const remainingArtifacts = run.artifactIds.filter(id => id !== target.id && byId.has(id));
      if (remainingArtifacts.length === 0) {
        pruneRunIds.add(run.id);
      }
    }

    // If removing this artifact empties its producing run, also prune folded in-place failed retry runs
    // for the same step + method so deleting a retried Turn doesn't resurrect a superseded failed Turn.
    if (pruneRunIds.size > 0) {
      for (const prunedRunId of [...pruneRunIds]) {
        const prunedRun = runs.find(r => r.id === prunedRunId);
        if (!prunedRun) continue;
        for (const candidate of runs) {
          if (pruneRunIds.has(candidate.id)) continue;
          if (candidate.stepId !== prunedRun.stepId || candidate.status !== 'failed') continue;
          if (!sameMethodCore(candidate.method, prunedRun.method)) continue;
          const failedArtifacts = candidate.artifactIds
            .map(id => byId.get(id))
            .filter((n): n is ExperimentNode => !!n);
          if (failedArtifacts.some(n => n.status === 'running')) continue;
          pruneRunIds.add(candidate.id);
          for (const fa of failedArtifacts) {
            scopeNodeIds.add(fa.id);
          }
        }
      }
    }

    if (options.pruneEmptyStep) {
      const producerStep = nodes.find(n => n.kind === 'step' && target.inputs.includes(n.id));
      if (producerStep && producerStep.status !== 'running') {
        const stepHasRunningRun = runs.some(r => r.stepId === producerStep.id && r.status === 'running');
        const stepHasOtherArtifacts = nodes.some(
          n => n.kind === 'artifact' && !scopeNodeIds.has(n.id) && n.inputs.includes(producerStep.id),
        );
        const stepHasOtherRuns = runs.some(
          r => r.stepId === producerStep.id && !pruneRunIds.has(r.id),
        );
        if (!stepHasRunningRun && !stepHasOtherArtifacts && !stepHasOtherRuns) {
          const stepDependents = findExternalDependents(nodes, runs, new Set([...scopeNodeIds, producerStep.id]), pruneRunIds);
          if (stepDependents.nodeIds.length === 0 && stepDependents.runIds.length === 0) {
            scopeNodeIds.add(producerStep.id);
          }
        }
      }
    }
  } else if (target.kind === 'step') {
    const stepRuns = runs.filter(r => r.stepId === target.id);
    if (stepRuns.some(r => r.status === 'running')) {
      return {
        deletable: false,
        targetId: nodeId,
        reasonCode: 'running',
        reason: '该步骤正在执行中，请等待结束后再删除。',
        dependentNodeIds: [],
        dependentRunIds: [],
      };
    }
    const ownedArtifacts = nodes.filter(n => n.kind === 'artifact' && n.inputs.includes(target.id));
    if (ownedArtifacts.some(a => a.status === 'running')) {
      return {
        deletable: false,
        targetId: nodeId,
        reasonCode: 'running',
        reason: '该步骤有产物正在生成中，请等待结束后再删除。',
        dependentNodeIds: [],
        dependentRunIds: [],
      };
    }
    for (const artifact of ownedArtifacts) {
      scopeNodeIds.add(artifact.id);
    }
    for (const run of stepRuns) {
      pruneRunIds.add(run.id);
    }
  }

  const dependents = findExternalDependents(nodes, runs, scopeNodeIds, pruneRunIds);
  if (dependents.nodeIds.length > 0 || dependents.runIds.length > 0) {
    return {
      deletable: false,
      targetId: nodeId,
      reasonCode: 'has-dependents',
      reason: '已被下游节点或历史执行引用，保留以追溯产物',
      dependentNodeIds: dependents.nodeIds,
      dependentRunIds: dependents.runIds,
    };
  }

  return {
    deletable: true,
    targetId: nodeId,
    cascadeNodeIds: [...scopeNodeIds],
    pruneRunIds: [...pruneRunIds],
  };
}

function findExternalDependents(
  nodes: ExperimentNode[],
  runs: ExperimentRun[],
  scopeNodeIds: Set<string>,
  pruneRunIds: Set<string>,
): { nodeIds: string[]; runIds: string[] } {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const dependentNodeIds = new Set<string>();
  const dependentRunIds = new Set<string>();

  // Source IDs that exist ONLY inside the deletion scope (no surviving node carries the same sourceId).
  const survivingSourceIds = new Set<string>();
  for (const node of nodes) {
    if (!scopeNodeIds.has(node.id) && node.sourceId) {
      survivingSourceIds.add(node.sourceId);
    }
  }
  const uniqueScopeSourceIds = new Set<string>();
  for (const id of scopeNodeIds) {
    const sourceId = byId.get(id)?.sourceId;
    if (sourceId && !survivingSourceIds.has(sourceId)) {
      uniqueScopeSourceIds.add(sourceId);
    }
  }

  for (const node of nodes) {
    if (scopeNodeIds.has(node.id)) continue;
    if (node.inputs.some(id => scopeNodeIds.has(id))) {
      dependentNodeIds.add(node.id);
      continue;
    }
    if (
      node.methods?.some(
        method =>
          method.inputs.some(id => scopeNodeIds.has(id)) ||
          [...uniqueScopeSourceIds].some(sourceId => methodUsesSourceId(method, sourceId)),
      )
    ) {
      dependentNodeIds.add(node.id);
    }
  }

  for (const run of runs) {
    if (pruneRunIds.has(run.id)) continue;
    if (
      run.method.inputs.some(id => scopeNodeIds.has(id)) ||
      [...uniqueScopeSourceIds].some(sourceId => methodUsesSourceId(run.method, sourceId))
    ) {
      dependentRunIds.add(run.id);
    }
  }

  return {
    nodeIds: [...dependentNodeIds],
    runIds: [...dependentRunIds],
  };
}
