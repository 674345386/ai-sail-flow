import assert from 'node:assert/strict';
import type { Project } from '../shared/domain';
import { emptyExperiment, experimentNodeInput, normalizeExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { orcaCodingArtifactSchema } from '../shared/orca';
import { codePreviewHtml, codeThumbnail, withCodingResults } from '../src/experiment-code-runs';
import { executionTurnCanvas, filterTurnCanvas } from '../src/experiment-turns';

const node = (id: string, kind: ExperimentNode['kind'], inputs: string[]): ExperimentNode => ({
  ...experimentNodeInput.parse({ id, kind, inputs, title: id, description: 'Expected outcome' }),
  revision: 1, position: { x: 0, y: 0 }, inputRevisions: {},
});
const graph = normalizeExperimentGraph({ ...emptyExperiment(), nodes: [
  { ...node('brief', 'asset', []), status: 'completed' },
  ...['a', 'b', 'c', 'd'].flatMap(id => [node(id, 'step', ['brief']), node(id + '-out', 'artifact', [id])]),
] });
const code = orcaCodingArtifactSchema.parse({
  id: 'code-a', stepId: 'a', runId: 'page-a', title: 'Page A', harness: 'test', model: 'test',
  tier: 'tier1-browser', status: 'completed', createdAt: '2026-12-01', updatedAt: '2026-12-01',
  html: '<html><body>Page A<script>void 0</script></body></html>',
});
const project = { assets: [], generatedVideos: [] } as unknown as Project;
const result = withCodingResults(graph, [
  code,
  { ...code, stepId: 'b', runId: 'page-b', status: 'running', html: undefined },
  { ...code, stepId: 'c', runId: 'page-c', judge: { status: 'fail', summary: 'error', checks: [], score: 0, checkedAt: '2026-12-01' } },
  { ...code, stepId: 'd', runId: 'page-d', html: undefined },
]);
const canvas = executionTurnCanvas(result, project, []);
const crafts = new Map([['a', 'programmatic' as const], ['b', 'programmatic' as const]]);
const statuses = ['completed', 'running', 'failed', 'planned'];
for (const kind of ['step', 'artifact']) assert.deepEqual(result.nodes.filter(n => n.kind === kind).map(n => n.status), statuses);
for (const role of ['heading', 'output']) assert.deepEqual(canvas.items.filter(i => i.role === role).map(i => i.item.status), statuses);
assert.equal(graph.runs?.length, 0);
assert.equal(withCodingResults(result, [code]), result);
assert.equal(withCodingResults(graph, [{ ...code, stepId: undefined }]), graph);
const edited = { ...graph, nodes: graph.nodes.map(n => n.id === 'a' ? { ...n, revision: 2 } : n) };
assert.equal(withCodingResults(edited, [code]), edited);
assert.doesNotMatch(codeThumbnail(codePreviewHtml(code))!, /<script/i);
assert.equal(codeThumbnail('<body><script>void 0</script></body>'), undefined);
assert.equal(filterTurnCanvas(canvas, { craft: 'programmatic' }, crafts).turns.length, 2);
const one = filterTurnCanvas(canvas, { stepId: 'a' }, crafts);
assert.deepEqual(one.turns.map(turn => turn.runId), ['page-a']);
assert.equal(one.edges.length, 1);
assert.equal(one.items[0].width, Math.max(...one.items.slice(1).map(i => i.position.x + i.width)));
assert.equal(filterTurnCanvas(canvas, null, crafts).turns.length, 4);
console.log('PASS · Code Lab results, draft protection, thumbnail, turn layout and filtering');
