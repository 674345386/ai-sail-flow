import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildNodeContextMenuSpec } from '../src/experiment-node-menu';
import { emptyExperiment, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';

const FORBIDDEN_IDS = new Set(['open-composer', 'qc-node', 'focus-node', 'open-inspector']);
const FORBIDDEN_LABELS = ['在创作面板中编辑', '发起 VLM 画面质检', '重新 VLM 画面质检', '聚焦该节点', '节点详情与参数'];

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

function assertCleanSpec(label: string, spec: ReturnType<typeof buildNodeContextMenuSpec>) {
  const seenIds = new Set<string>();
  for (let i = 0; i < spec.items.length; i += 1) {
    const entry = spec.items[i];
    assert.ok(!seenIds.has(entry.id), `[${label}] duplicate entry id: ${entry.id}`);
    seenIds.add(entry.id);
    if (entry.kind === 'divider') {
      assert.ok(i > 0, `[${label}] leading divider`);
      assert.ok(i < spec.items.length - 1, `[${label}] trailing divider`);
      assert.notEqual(spec.items[i - 1].kind, 'divider', `[${label}] consecutive dividers`);
      continue;
    }
    assert.ok(!FORBIDDEN_IDS.has(entry.id), `[${label}] forbidden id still present: ${entry.id}`);
    for (const forbidden of FORBIDDEN_LABELS) {
      assert.ok(!entry.label.includes(forbidden), `[${label}] forbidden label still present: ${entry.label}`);
    }
  }
}

const stepNode = makeNode({
  id: 'step-1',
  kind: 'step',
  title: '强光比电影夜景 · 16:9',
  status: 'completed',
});

const imageArtifact = makeNode({
  id: 'art-img-1',
  kind: 'artifact',
  title: '强光比电影夜景 · 16:9 · 产物',
  mediaType: 'image',
  url: '/media/night.png',
  inputs: ['step-1'],
  runId: 'run-1',
  status: 'completed',
});

const videoArtifact = makeNode({
  id: 'art-vid-1',
  kind: 'artifact',
  title: '夜景运镜 · 成片',
  mediaType: 'video',
  url: '/media/night.mp4',
  inputs: ['step-1'],
  runId: 'run-2',
  status: 'completed',
});

const assetNode = makeNode({
  id: 'asset-1',
  kind: 'asset',
  title: '参考剧照',
  mediaType: 'image',
  url: '/media/ref.png',
  status: 'completed',
});

const graph: ExperimentGraph = {
  ...emptyExperiment(),
  nodes: [stepNode, imageArtifact, videoArtifact, assetNode],
  runs: [
    {
      id: 'run-1',
      planId: '',
      stepId: 'step-1',
      method: { id: 'm-1', title: 'v1', description: '', prompt: 'night', inputs: [], referenceIds: [], model: 'gpt-image-2.6-flare', parameters: {} },
      inputRevisions: {},
      status: 'completed',
      startedAt: '2026-12-11T00:00:00Z',
      artifactIds: ['art-img-1'],
    },
    {
      id: 'run-2',
      planId: '',
      stepId: 'step-1',
      method: { id: 'm-2', title: 'v2', description: '', prompt: 'video', inputs: [], referenceIds: [], model: 'h3-video', parameters: {} },
      inputRevisions: {},
      status: 'completed',
      startedAt: '2026-12-11T00:05:00Z',
      artifactIds: ['art-vid-1'],
    },
  ],
};

const allModels = [{ kind: 'image' as const }, { kind: 'video' as const }];

// 1. Completed terminal leaf image in the turn canvas (must be deletable even with run history)
const imgSpec = buildNodeContextMenuSpec({
  graph,
  canonicalId: imageArtifact.id,
  turnEntry: {
    id: 'turn-1-output', turnId: 'turn-1', stepId: stepNode.id, canonicalId: imageArtifact.id,
    role: 'output', item: imageArtifact, position: imageArtifact.position, width: 180, ratio: 9 / 16,
  },
  ownerTurn: {
    id: 'turn-1', title: stepNode.title, index: 1, stepId: stepNode.id, runId: imageArtifact.runId,
    nodeIds: ['turn-1-output'], method: graph.runs![0].method,
  },
  bracketMode: false,
  busy: false,
  hasVideoContext: true,
  models: allModels,
});
assertCleanSpec('image-artifact', imgSpec);
const imgItemIds = imgSpec.items.filter(e => e.kind === 'item').map(e => e.id);
assert.deepEqual(imgItemIds, [
  'preview-node',
  'open-side-chat',
  'regen-branch',
  'next-image',
  'next-video',
  'propose-from',
  'duplicate-node',
  'toggle-pin',
  'delete-node',
]);
const regenItem = imgSpec.items.find(e => e.kind === 'item' && e.id === 'regen-branch');
assert.ok(regenItem && regenItem.kind === 'item');
assert.equal(regenItem.hint, '沿用原输入再生成一版，保留当前结果');
const nextImgItem = imgSpec.items.find(e => e.kind === 'item' && e.id === 'next-image');
assert.ok(nextImgItem && nextImgItem.kind === 'item');
assert.equal(nextImgItem.label, '基于此编辑 / 继续创作图片');
assert.equal(nextImgItem.hint, '基于当前结果继续修改或二次创作');
const imgDeleteItem = imgSpec.items.find(e => e.kind === 'item' && e.id === 'delete-node');
assert.ok(imgDeleteItem && imgDeleteItem.kind === 'item');
assert.equal(imgDeleteItem.disabled, false, 'terminal leaf output with execution record must be deletable');
assert.equal(imgDeleteItem.disabledReason, undefined);

// 2. Completed video artifact: edit intent attaches to video option
const vidSpec = buildNodeContextMenuSpec({
  graph,
  canonicalId: videoArtifact.id,
  bracketMode: false,
  busy: false,
  hasVideoContext: true,
  models: allModels,
});
assertCleanSpec('video-artifact', vidSpec);
const nextVidItem = vidSpec.items.find(e => e.kind === 'item' && e.id === 'next-video');
assert.ok(nextVidItem && nextVidItem.kind === 'item');
assert.equal(nextVidItem.label, '基于此编辑 / 制作视频');
assert.equal(nextVidItem.hint, '基于当前结果继续修改或二次创作');

// 3. Standalone asset node without producer step or media models: fallback regen + edit-step still work
const assetNoModelsSpec = buildNodeContextMenuSpec({
  graph,
  canonicalId: assetNode.id,
  bracketMode: false,
  busy: false,
  hasVideoContext: false,
  models: [],
});
assertCleanSpec('asset-no-models', assetNoModelsSpec);
const assetIds = assetNoModelsSpec.items.filter(e => e.kind === 'item').map(e => e.id);
assert.ok(assetIds.includes('regen-branch'), 'standalone asset keeps regen-branch fallback');
assert.ok(assetIds.includes('next-step-edit'), 'fallback edit item appears when no media models exist');
assert.ok(!assetIds.includes('next-image') && !assetIds.includes('next-video'));

// 4. Bracket mode
const bracketSpec = buildNodeContextMenuSpec({
  graph,
  canonicalId: imageArtifact.id,
  bracketMode: true,
  busy: false,
  hasVideoContext: true,
  models: allModels,
});
assertCleanSpec('bracket-mode', bracketSpec);
assert.ok(bracketSpec.items.some(entry => entry.id === 'bracket-to-turns'));

// 5. Static source audit: zero leftover nextMenu or .lab-next-menu dead code
const workbenchSrc = readFileSync(resolve('src/ExperimentWorkbench.tsx'), 'utf8');
assert.ok(!workbenchSrc.includes('nextMenu'), 'ExperimentWorkbench.tsx must not contain nextMenu state');
assert.ok(!workbenchSrc.includes('lab-next-menu'), 'ExperimentWorkbench.tsx must not render .lab-next-menu');
assert.ok(!workbenchSrc.includes('在创作面板中编辑'), 'ExperimentWorkbench.tsx must not contain deleted composer menu item');
assert.ok(!workbenchSrc.includes('聚焦该节点'), 'ExperimentWorkbench.tsx must not contain deleted focus-node menu item');
for (const removed of ['添加制作路径（配方）', '新建制作方案', '打开创作面板', 'lab-open-composer']) {
  assert.ok(!workbenchSrc.includes(removed), `Removed canvas entry still present: ${removed}`);
}
assert.ok(workbenchSrc.includes("id: 'open-skill', label: '导入 GitHub Skill'"), 'Canvas menu keeps GitHub Skill import');

const v2Css = readFileSync(resolve('src/experiment-canvas-v2.css'), 'utf8');
assert.ok(!v2Css.includes('.lab-open-composer'), 'Removed composer button must have no leftover styles');
assert.ok(!v2Css.includes('.lab-next-menu'), 'experiment-canvas-v2.css must not contain dead .lab-next-menu rules');

const themeCss = readFileSync(resolve('src/experiment-theme.css'), 'utf8');
assert.ok(!themeCss.includes('.lab-next-menu'), 'experiment-theme.css must not contain dead .lab-next-menu selectors');

console.log('PASS: unified node menu invariants verified (4 scenarios + static dead-code audit).');
