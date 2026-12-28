import assert from 'node:assert/strict';
import type { Project } from '../shared/domain';
import { emptyExperiment, normalizeExperimentGraph, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import {
  applyLiveExecutionOverlay,
  clearOptimisticRunningNodes,
  clearOrphanedRunningNodes,
  markOptimisticRunningNodes,
  resolveActionTargetStepIds,
} from '../shared/experiment-live';
import { resolveCanvasUnitTaxonomy } from '../src/experiment-taxonomy';
import { executionTurnCanvas } from '../src/experiment-turns';

function makeNode(partial: Partial<ExperimentNode> & Pick<ExperimentNode, 'id' | 'kind' | 'title'>): ExperimentNode {
  return {
    description: '',
    prompt: '',
    content: '',
    method: '',
    status: 'planned',
    inputs: [],
    revision: 1,
    inputRevisions: {},
    position: { x: 0, y: 0 },
    ...partial,
  };
}

function makeParallelTwoRoutesGraph(): ExperimentGraph {
  const base = emptyExperiment();
  return {
    ...base,
    activeProposalId: 'prop-1',
    plans: [
      { id: 'plan-1', title: 'WebGL 极光风雪暴', goal: '制作下雪动态特效 html', goalId: 'prop-1', proposalId: 'prop-1', routeId: 'route-webgl' },
      { id: 'plan-2', title: 'Canvas 电影感风雪夜', goal: '制作下雪动态特效 html', goalId: 'prop-1', proposalId: 'prop-1', routeId: 'route-canvas' },
    ],
    nodes: [
      makeNode({ id: 'asset-brief', kind: 'asset', title: '创作意图', mediaType: 'text', content: '制作下雪动态特效 html', status: 'completed' }),
      makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: '实现 WebGL 极光风雪暴特效', method: 'native-html', inputs: ['asset-brief'], routeStepIndex: 0 }),
      makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: '实现 WebGL 极光风雪暴特效 · 产物', inputs: ['step-1'] }),
      makeNode({ id: 'step-2', planId: 'plan-2', kind: 'step', title: '实现电影感多层雪花场景', method: 'native-html', inputs: ['asset-brief'], routeStepIndex: 0 }),
      makeNode({ id: 'art-2', planId: 'plan-2', kind: 'artifact', title: '实现电影感多层雪花场景 · 产物', inputs: ['step-2'] }),
    ],
  };
}

function makeSingleRouteMultiStepGraph(): ExperimentGraph {
  const base = emptyExperiment();
  return {
    ...base,
    plans: [
      { id: 'plan-1', title: '电影感风雪夜', goal: '三步生成', goalId: 'prop-1', proposalId: 'prop-1', routeId: 'route-1' },
    ],
    nodes: [
      makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: '关键帧生成', routeStepIndex: 0 }),
      makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: '关键帧 · 产物', inputs: ['step-1'], mediaType: 'image' }),
      makeNode({ id: 'step-2', planId: 'plan-1', kind: 'step', title: '图生视频', inputs: ['art-1'], routeStepIndex: 1 }),
      makeNode({ id: 'art-2', planId: 'plan-1', kind: 'artifact', title: '视频 · 产物', inputs: ['step-2'], mediaType: 'video' }),
    ],
  };
}

function makeMultiRouteMultiStepGraph(): ExperimentGraph {
  const base = emptyExperiment();
  return {
    ...base,
    plans: [
      { id: 'plan-1', title: '路线 A', goal: '对比', goalId: 'prop-1', proposalId: 'prop-1', routeId: 'route-a' },
      { id: 'plan-2', title: '路线 B', goal: '对比', goalId: 'prop-1', proposalId: 'prop-1', routeId: 'route-b' },
    ],
    nodes: [
      makeNode({ id: 'step-a1', planId: 'plan-1', kind: 'step', title: 'A-1 生图', routeStepIndex: 0 }),
      makeNode({ id: 'art-a1', planId: 'plan-1', kind: 'artifact', title: 'A-1 产物', inputs: ['step-a1'], mediaType: 'image' }),
      makeNode({ id: 'step-a2', planId: 'plan-1', kind: 'step', title: 'A-2 生视频', inputs: ['art-a1'], routeStepIndex: 1 }),
      makeNode({ id: 'step-b1', planId: 'plan-2', kind: 'step', title: 'B-1 生图', routeStepIndex: 0 }),
      makeNode({ id: 'art-b1', planId: 'plan-2', kind: 'artifact', title: 'B-1 产物', inputs: ['step-b1'], mediaType: 'image' }),
    ],
  };
}

const dummyProject = {
  id: 'proj-test',
  title: 'Test',
  revision: 1,
  assets: [],
  generatedVideos: [],
  agentImages: [],
  composedVideos: [],
} as unknown as Project;

// 1. Taxonomy verification across all 3 topologies
{
  const parallel = makeParallelTwoRoutesGraph();
  const tax = resolveCanvasUnitTaxonomy(parallel, parallel.nodes.filter(n => n.kind === 'step'));
  assert.equal(tax.mode, 'routes');
  assert.equal(tax.allLabel, '全部路线');
  assert.equal(tax.viewLabel, '路线视图');
  assert.equal(tax.listLabel, '路线列表');
  assert.equal(tax.statsText(0, 2), '已完成 0/2 条路线');
}
{
  const sequential = makeSingleRouteMultiStepGraph();
  const tax = resolveCanvasUnitTaxonomy(sequential, sequential.nodes.filter(n => n.kind === 'step'));
  assert.equal(tax.mode, 'steps');
  assert.equal(tax.allLabel, '全部步骤');
  assert.equal(tax.viewLabel, '步骤视图');
  assert.equal(tax.statsText(1, 2), '已完成 1/2 步');
}
{
  const mixed = makeMultiRouteMultiStepGraph();
  const tax = resolveCanvasUnitTaxonomy(mixed, mixed.nodes.filter(n => n.kind === 'step'));
  assert.equal(tax.mode, 'mixed');
  assert.equal(tax.allLabel, '全部任务');
  assert.equal(tax.viewLabel, '任务视图');
  assert.equal(tax.statsText(1, 3), '已完成 1/3 项');
}

// 2. Recovery of legacy optimistic running nodes
{
  const graph = makeParallelTwoRoutesGraph();
  const action = { type: 'execute-routes' as const, proposalId: 'prop-1', routeIds: ['route-webgl', 'route-canvas'] };
  const marked = markOptimisticRunningNodes(graph, action);
  assert.deepEqual(marked.nodeIds.sort(), ['art-1', 'art-2', 'step-1', 'step-2']);
  for (const id of marked.nodeIds) {
    assert.equal(marked.graph.nodes.find(n => n.id === id)?.status, 'running');
  }

  // Simulate route 1 completed before turn ends, route 2 still unfinished
  const partialCompleted: ExperimentGraph = {
    ...marked.graph,
    nodes: marked.graph.nodes.map(n =>
      n.id === 'step-1' || n.id === 'art-1'
        ? { ...n, status: 'completed', content: '<html>done</html>' }
        : n,
    ),
  };
  const cleared = clearOptimisticRunningNodes(partialCompleted, marked.nodeIds);
  assert.equal(cleared.changed, true);
  assert.equal(cleared.graph?.nodes.find(n => n.id === 'step-1')?.status, 'completed');
  assert.equal(cleared.graph?.nodes.find(n => n.id === 'art-1')?.status, 'completed');
  assert.equal(cleared.graph?.nodes.find(n => n.id === 'step-2')?.status, 'planned');
  assert.equal(cleared.graph?.nodes.find(n => n.id === 'art-2')?.status, 'planned');

  // Restart recovery clears orphaned running nodes without active runs
  const recovered = clearOrphanedRunningNodes(marked.graph);
  assert.equal(recovered.changed, true);
  assert.equal(recovered.graph?.nodes.some(n => n.status === 'running'), false);
}

// 3. Multi-step route only marks first unfinished step per route
{
  const mixed = makeMultiRouteMultiStepGraph();
  const targetSteps = resolveActionTargetStepIds(mixed, {
    kind: 'execute-routes',
    proposalId: 'prop-1',
    routeIds: ['route-a', 'route-b'],
  });
  assert.deepEqual(targetSteps.sort(), ['step-a1', 'step-b1']);
}

// 4. Frontend preparation animates without fabricating a running turn
{
  const graph = normalizeExperimentGraph(makeParallelTwoRoutesGraph());
  const action = { kind: 'execute-routes' as const, proposalId: 'prop-1', routeIds: ['route-webgl', 'route-canvas'] };
  const idleGraph = applyLiveExecutionOverlay(graph, false, action);
  assert.equal(idleGraph, graph);

  const liveGraph = applyLiveExecutionOverlay(graph, true, action);
  assert.notEqual(liveGraph, graph);
  assert.equal(liveGraph.nodes.find(n => n.id === 'art-1')?.preparing, true);
  assert.equal(liveGraph.nodes.find(n => n.id === 'art-2')?.preparing, true);
  assert.equal(liveGraph.nodes.some(n => n.status === 'running'), false);
  // Original graph remains untouched
  assert.equal(graph.nodes.find(n => n.id === 'art-1')?.status, 'planned');

  const turnCanvas = executionTurnCanvas(liveGraph, dummyProject, []);
  assert.equal(turnCanvas.turns.length, 2);
  assert.equal(turnCanvas.turns.every(turn => turn.runStatus === undefined), true);
  assert.equal(turnCanvas.edges.length > 0, true);
  assert.equal(turnCanvas.edges.every(edge => edge.animated === true), true);
}

console.log('canvas-live-taxonomy-check: all assertions passed');
