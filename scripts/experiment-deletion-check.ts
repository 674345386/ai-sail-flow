import assert from 'node:assert/strict';
import {
  applyExperimentOperation,
  emptyExperiment,
  evaluateExperimentNodeDeletion,
  ExperimentError,
  type ExperimentGraph,
  type ExperimentMethod,
  type ExperimentNode,
  type ExperimentRun,
} from '../shared/experiment';
import { buildNodeContextMenuSpec } from '../src/experiment-node-menu';
import { executionTurnCanvas } from '../src/experiment-turns';
import type { Project } from '../shared/domain';

let seq = 0;
const uid = () => `id-${++seq}`;

function makeMethod(overrides: Partial<ExperimentMethod> & Pick<ExperimentMethod, 'id' | 'title'>): ExperimentMethod {
  return {
    description: '',
    prompt: 'test prompt',
    inputs: [],
    referenceIds: [],
    model: 'gpt-image-2.6-flare',
    parameters: {},
    ...overrides,
  };
}

function makeNode(overrides: Partial<ExperimentNode> & Pick<ExperimentNode, 'id' | 'kind' | 'title'>): ExperimentNode {
  return {
    method: '',
    description: '',
    prompt: '',
    content: '',
    status: 'completed',
    inputs: [],
    inputRevisions: {},
    position: { x: 0, y: 0 },
    revision: 1,
    ...overrides,
  };
}

function makeRun(overrides: Partial<ExperimentRun> & Pick<ExperimentRun, 'id' | 'stepId' | 'method'>): ExperimentRun {
  return {
    planId: 'plan-1',
    inputRevisions: {},
    artifactIds: [],
    status: 'completed',
    startedAt: '2026-12-12T00:00:00Z',
    ...overrides,
  };
}

const dummyProject = {
  id: 'proj-1',
  title: 'Test',
  assets: [],
  generatedVideos: [],
  market: { aspectRatio: '9:16' },
} as unknown as Project;

// Scenario 1: Terminal leaf executed artifact with in-place retry (mirrors screenshot Turn 10!)
// Deleting it with pruneEmptyStep: true must remove the artifact, both the completed run and the
// folded failed retry run (plus failed artifact), and the now-empty producer step — leaving 0 ghost turns.
{
  const refAsset = makeNode({ id: 'asset-ref', kind: 'asset', title: '参考图', sourceId: 'src-ref', mediaType: 'image', url: '/media/ref.png' });
  const m10 = makeMethod({ id: 'm-10', title: 'v1', prompt: 'pose', inputs: ['asset-ref'], referenceIds: ['src-ref'] });
  const step10 = makeNode({
    id: 'step-10', planId: 'plan-1', kind: 'step', title: 'Turn 10',
    inputs: ['asset-ref'], methods: [m10], activeMethodId: 'm-10', method: 'v1', prompt: 'pose',
  });
  const art10Fail = makeNode({
    id: 'art-10-fail', planId: 'plan-1', kind: 'artifact', title: '失败产物',
    inputs: ['step-10'], runId: 'run-10-fail', status: 'failed', mediaType: 'image',
  });
  const art10Ok = makeNode({
    id: 'art-10-ok', planId: 'plan-1', kind: 'artifact', title: '成功产物',
    inputs: ['step-10'], runId: 'run-10-ok', status: 'completed', sourceId: 'src-10-ok', mediaType: 'image', url: '/media/10.png',
  });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1', adopted: true, selectedArtifactId: 'art-10-ok' }],
    nodes: [refAsset, step10, art10Fail, art10Ok],
    runs: [
      makeRun({ id: 'run-10-fail', stepId: 'step-10', method: m10, artifactIds: ['art-10-fail'], status: 'failed' }),
      makeRun({ id: 'run-10-ok', stepId: 'step-10', method: m10, artifactIds: ['art-10-ok'], status: 'completed' }),
    ],
  };

  // Before deletion: Turn 10 renders with retryAttempt = 1
  const beforeTurns = executionTurnCanvas(graph, dummyProject, []);
  assert.equal(beforeTurns.turns.length, 1);
  assert.equal(beforeTurns.turns[0].retryAttempt, 1);

  // Reference asset IS depended on by step-10 -> must NOT be deletable
  const refDecision = evaluateExperimentNodeDeletion(graph, 'asset-ref');
  assert.equal(refDecision.deletable, false);
  assert.equal(refDecision.reasonCode, 'has-dependents');

  // Terminal leaf artifact art-10-ok MUST be deletable
  const leafDecision = evaluateExperimentNodeDeletion(graph, 'art-10-ok', { pruneEmptyStep: true });
  assert.equal(leafDecision.deletable, true);
  assert.deepEqual(new Set(leafDecision.cascadeNodeIds), new Set(['art-10-ok', 'art-10-fail', 'step-10']));
  assert.deepEqual(new Set(leafDecision.pruneRunIds), new Set(['run-10-ok', 'run-10-fail']));

  // Menu UI parity check
  const outputEntry = beforeTurns.items.find(i => i.role === 'output')!;
  const menuSpec = buildNodeContextMenuSpec({
    graph,
    canonicalId: 'art-10-ok',
    turnEntry: outputEntry,
    ownerTurn: beforeTurns.turns[0],
    bracketMode: false,
    busy: false,
    hasVideoContext: false,
    models: [{ kind: 'image' }],
  });
  const deleteMenuItem = menuSpec.items.find(i => i.kind === 'item' && i.id === 'delete-node');
  assert.ok(deleteMenuItem && deleteMenuItem.kind === 'item');
  assert.equal(deleteMenuItem.disabled, false);

  // Execute atomic removal
  const after = applyExperimentOperation(graph, { op: 'remove', id: 'art-10-ok', pruneEmptyStep: true }, uid);
  assert.deepEqual(after.nodes.map(n => n.id), ['asset-ref']);
  assert.equal(after.runs?.length, 0);
  assert.equal(after.plans?.[0].adopted, false);
  assert.equal(after.plans?.[0].selectedArtifactId, undefined);

  // Zero ghost turns left on canvas!
  const afterTurns = executionTurnCanvas(after, dummyProject, []);
  assert.equal(afterTurns.turns.length, 0);
}

// Scenario 2: Non-leaf artifact referenced ONLY via downstream method.referenceIds (sourceId)
// MUST be blocked even when downstream step.inputs does NOT list the artifact's node ID!
{
  const m1 = makeMethod({ id: 'm-1', title: 'v1' });
  const step1 = makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: 'S1', methods: [m1], activeMethodId: 'm-1', method: 'v1', prompt: 'test prompt' });
  const art1 = makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: 'A1', inputs: ['step-1'], runId: 'run-1', sourceId: 'img-src-1', mediaType: 'image', url: '/media/1.png' });
  const m2 = makeMethod({ id: 'm-2', title: 'v1', referenceIds: ['img-src-1'] });
  const step2 = makeNode({ id: 'step-2', planId: 'plan-1', kind: 'step', title: 'S2', methods: [m2], activeMethodId: 'm-2', method: 'v1', prompt: 'test prompt', status: 'planned' });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1' }],
    nodes: [step1, art1, step2],
    runs: [makeRun({ id: 'run-1', stepId: 'step-1', method: m1, artifactIds: ['art-1'] })],
  };

  const decision = evaluateExperimentNodeDeletion(graph, 'art-1', { pruneEmptyStep: true });
  assert.equal(decision.deletable, false);
  assert.equal(decision.reasonCode, 'has-dependents');
  assert.deepEqual(decision.dependentNodeIds, ['step-2']);
  assert.throws(() => applyExperimentOperation(graph, { op: 'remove', id: 'art-1', pruneEmptyStep: true }, uid), ExperimentError);
}

// Scenario 3: Non-leaf artifact referenced via downstream firstFrameId / lastFrameId in parameters
{
  const m1 = makeMethod({ id: 'm-1', title: 'v1' });
  const step1 = makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: 'S1', methods: [m1], activeMethodId: 'm-1', method: 'v1', prompt: 'test prompt' });
  const art1 = makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: 'A1', inputs: ['step-1'], runId: 'run-1', sourceId: 'frame-1', mediaType: 'image', url: '/media/f1.png' });
  const m2 = makeMethod({ id: 'm-2', title: 'v1', parameters: { firstFrameId: 'frame-1' } });
  const step2 = makeNode({ id: 'step-2', planId: 'plan-1', kind: 'step', title: 'S2', methods: [m2], activeMethodId: 'm-2', method: 'v1', prompt: 'test prompt', status: 'planned' });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1' }],
    nodes: [step1, art1, step2],
    runs: [makeRun({ id: 'run-1', stepId: 'step-1', method: m1, artifactIds: ['art-1'] })],
  };

  const decision = evaluateExperimentNodeDeletion(graph, 'art-1');
  assert.equal(decision.deletable, false);
  assert.equal(decision.reasonCode, 'has-dependents');
}

// Scenario 4: Non-leaf artifact referenced ONLY by a historical downstream Run (even after downstream step switched methods)
{
  const m1 = makeMethod({ id: 'm-1', title: 'v1' });
  const step1 = makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: 'S1', methods: [m1], activeMethodId: 'm-1', method: 'v1', prompt: 'test prompt' });
  const art1 = makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: 'A1', inputs: ['step-1'], runId: 'run-1', sourceId: 'src-1', mediaType: 'image', url: '/media/1.png' });
  const m2Old = makeMethod({ id: 'm-2-old', title: 'v1', referenceIds: ['src-1'] });
  const m2New = makeMethod({ id: 'm-2-new', title: 'v2', referenceIds: [] });
  const step2 = makeNode({ id: 'step-2', planId: 'plan-1', kind: 'step', title: 'S2', methods: [m2New], activeMethodId: 'm-2-new', method: 'v2', prompt: 'test prompt' });
  const art2 = makeNode({ id: 'art-2', planId: 'plan-1', kind: 'artifact', title: 'A2', inputs: ['step-2'], runId: 'run-2', sourceId: 'src-2', mediaType: 'image', url: '/media/2.png' });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1' }],
    nodes: [step1, art1, step2, art2],
    runs: [
      makeRun({ id: 'run-1', stepId: 'step-1', method: m1, artifactIds: ['art-1'] }),
      makeRun({ id: 'run-2', stepId: 'step-2', method: m2Old, artifactIds: ['art-2'] }),
    ],
  };

  // art-1 is still referenced by run-2 -> BLOCKED
  const d1 = evaluateExperimentNodeDeletion(graph, 'art-1');
  assert.equal(d1.deletable, false);
  assert.deepEqual(d1.dependentRunIds, ['run-2']);

  // art-2 IS a terminal leaf -> DELETABLE, and once art-2 + step-2 + run-2 are deleted, art-1 BECOMES a terminal leaf!
  const afterDelete2 = applyExperimentOperation(graph, { op: 'remove', id: 'art-2', pruneEmptyStep: true }, uid);
  assert.deepEqual(afterDelete2.nodes.map(n => n.id), ['step-1', 'art-1']);
  assert.equal(evaluateExperimentNodeDeletion(afterDelete2, 'art-1', { pruneEmptyStep: true }).deletable, true);
}

// Scenario 5: Running node MUST be blocked even if it is a terminal leaf
{
  const m1 = makeMethod({ id: 'm-1', title: 'v1' });
  const step1 = makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: 'S1', status: 'running', methods: [m1], activeMethodId: 'm-1', method: 'v1', prompt: 'test prompt' });
  const art1 = makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: 'A1', status: 'running', inputs: ['step-1'], runId: 'run-1' });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1' }],
    nodes: [step1, art1],
    runs: [makeRun({ id: 'run-1', stepId: 'step-1', method: m1, artifactIds: ['art-1'], status: 'running' })],
  };

  const dArt = evaluateExperimentNodeDeletion(graph, 'art-1', { pruneEmptyStep: true });
  assert.equal(dArt.deletable, false);
  assert.equal(dArt.reasonCode, 'running');
  const dStep = evaluateExperimentNodeDeletion(graph, 'step-1');
  assert.equal(dStep.deletable, false);
  assert.equal(dStep.reasonCode, 'running');
}

// Scenario 6: Step with 2 sibling runs (v1 & v2). Deleting leaf v2 keeps step + v1 intact!
{
  const m1 = makeMethod({ id: 'm-1', title: 'v1', prompt: 'p1' });
  const m2 = makeMethod({ id: 'm-2', title: 'v2', prompt: 'p2' });
  const step1 = makeNode({ id: 'step-1', planId: 'plan-1', kind: 'step', title: 'S1', methods: [m1, m2], activeMethodId: 'm-2', method: 'v2', prompt: 'p2' });
  const art1 = makeNode({ id: 'art-1', planId: 'plan-1', kind: 'artifact', title: 'A1', inputs: ['step-1'], runId: 'run-1', sourceId: 'src-1' });
  const art2 = makeNode({ id: 'art-2', planId: 'plan-1', kind: 'artifact', title: 'A2', inputs: ['step-1'], runId: 'run-2', sourceId: 'src-2' });
  const graph: ExperimentGraph = {
    ...emptyExperiment(),
    plans: [{ id: 'plan-1', title: 'P1', goal: 'G1', goalId: 'plan-1' }],
    nodes: [step1, art1, art2],
    runs: [
      makeRun({ id: 'run-1', stepId: 'step-1', method: m1, artifactIds: ['art-1'] }),
      makeRun({ id: 'run-2', stepId: 'step-1', method: m2, artifactIds: ['art-2'] }),
    ],
  };

  const after = applyExperimentOperation(graph, { op: 'remove', id: 'art-2', pruneEmptyStep: true }, uid);
  assert.deepEqual(after.nodes.map(n => n.id), ['step-1', 'art-1']);
  assert.deepEqual(after.runs?.map(r => r.id), ['run-1']);
  // Active method was m2 (whose run was just deleted), so step-1 status reconciles to 'planned'
  assert.equal(after.nodes.find(n => n.id === 'step-1')?.status, 'planned');
}

console.log('PASS: experiment leaf-node deletion invariants verified (6 adversarial scenarios).');
