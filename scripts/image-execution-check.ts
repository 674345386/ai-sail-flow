// Exercise the actual workbench, store, generation adapter and FFmpeg in an isolated account.
// No network: only the explicit fake provider endpoints below are accepted.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate as nextTick } from 'node:timers/promises';
import { applyExperimentOperation, emptyExperiment, experimentOperation, type ExperimentGraph } from '../shared/experiment';
import type { AgentTurnAction } from '../shared/experiment-planning';
import { generatedImagePreview } from '../src/agentMediaTimeline';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sop-image-check-'));
Object.assign(process.env, {
  SOP_DATA_DIR: root, SOP_AGENT_ENABLED: 'false', SOP_REQUIRE_AUTH: 'false', SOP_AGENT_PREWARM: 'false',
  SOP_AGENT_PROVIDER: 'offline', SOP_AGENT_BASE_URL: 'https://offline.invalid/v1', SOP_AGENT_MODEL: 'offline-vision',
  SOP_AGENT_API_KEY_ENV: 'TEST_IMAGE_QC_KEY', TEST_IMAGE_QC_KEY: 'test', SOP_LANGFUSE_PUBLIC_KEY: '', SOP_LANGFUSE_SECRET_KEY: '',
  SOP_IMAGE_API_KEY: 'test', SOP_IMAGE_BASE_URL: 'https://offline.invalid/v1', SOP_IMAGE_MODEL: 'gpt-image-2.6-flare',
  SOP_PROJECT_IMAGE_CONCURRENCY: '2',
});
const originalFetch = globalThis.fetch;
const pending: { form: FormData; resolve: (response: Response) => void; at: number }[] = [];
const textOnly: { body: unknown; resolve: (response: Response) => void }[] = [];
const quality: string[] = [];
let beforeVerdict: (() => void) | undefined;
const verdict = { status: 'warn', score: 82, issues: ['字距'], suggestion: '检查字距', summary: '测试报告' };
globalThis.fetch = async (input, init) => {
  if (String(input) === 'https://offline.invalid/v1/images/generations') {
    const body = JSON.parse(String(init?.body));
    return new Promise<Response>(resolve => textOnly.push({ body, resolve }));
  }
  if (String(input) === 'https://offline.invalid/v1/images/edits') {
    assert(init?.body instanceof FormData);
    const form = init.body;
    return new Promise<Response>(resolve => pending.push({ form, resolve, at: performance.now() }));
  }
  if (String(input) === 'https://offline.invalid/v1/responses') {
    quality.push(String(init?.body));
    beforeVerdict?.();
    return Response.json({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(verdict) }] }] });
  }
  throw new Error('unexpected offline request');
};

try {
  const { createProject, getProject, subscribeProject } = await import('../server/store');
  const { workspaceUploadPath } = await import('../server/workspace-storage');
  const { getAgentState, setAgentExperiment, startAgentTurn, subscribeAgent, interruptAgentTurn, toolCompletionStatus, mutateAgentExperiment } = await import('../server/creative-agent');
  const { checkImageQuality, assertImageReviewRequested } = await import('../server/image-quality');
  const { planImageExecution } = await import('../server/experiment-executor');
  const { ensureMediaThumbnail } = await import('../server/media');
  const { configureGenerationConcurrency } = await import('../server/generation-concurrency');
  const { listImageAttempts } = await import('../server/image-generation');
  const png = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=2144x896', '-frames:v', '1', '-threads', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { maxBuffer: 8e6 });
  const ok = () => Response.json({ data: [{ b64_json: png.toString('base64') }] });
  const photo = { id: 'photo', name: '原图.png', filename: 'a'.repeat(32), mime: 'image/png', url: '/media/' + 'a'.repeat(32) };
  fs.writeFileSync(workspaceUploadPath(photo.filename), png);
  const make = (routeIds = ['A', 'D']) => {
    const p = createProject();
    const state = getAgentState(p.id);
    state.messages.push({ id: 'user', role: 'user', text: 'private-history-sentinel', createdAt: new Date().toISOString(), images: [photo] });
    const proposal = experimentOperation.parse({ op: 'propose-routes', brief: { goal: '制作海报', originalPrompt: '海报' }, families: [{ id: 'f', title: '海报' }],
      routes: ['A', 'B', 'C', 'D'].map(id => ({ id, title: id, familyId: 'f', expectedOutcome: '图片', readiness: 'ready', readinessReason: '齐备', description: '说明',
        steps: [{ tool: 'generate_image', model: id === 'C' ? 'gpt-image-2.6-sunburst' : 'gpt-image-2.6-flare', title: '海报 ' + id, description: '保留说明', prompt: '原始提示词 ' + id, referenceIds: id === 'C' ? [] : ['photo'], parameters: { size: '2144x896', quality: 'high' } }] })) });
    const graph = applyExperimentOperation(emptyExperiment(), proposal, randomUUID);
    const proposalId = graph.activeProposalId!;
    const selected = applyExperimentOperation(graph, { op: 'select-routes', proposalId, routeIds }, randomUUID);
    setAgentExperiment(p.id, selected);
    const read = () => getAgentState(p.id).experiment!;
    const action: AgentTurnAction = { type: 'execute-routes', proposalId, routeIds, expectedRevision: read().revision };
    const start = (request: AgentTurnAction = action) => startAgentTurn(p.id, '', [], [], [], [], undefined, false, request);
    return { p, state, action, start, read };
  };

  const { p, state, action, start, read } = make();
  const graph = read(), step = graph.nodes.find(n => n.kind === 'step')!;
  const patch = (changes: object) => applyExperimentOperation(graph, experimentOperation.parse({ op: 'patch', id: step.id, changes }), randomUUID).nodes.find(n => n.id === step.id)!;
  for (const changes of [{ status: 'planned' }, { title: '新标题' }, { prompt: '新提示词' }]) {
    const updated = patch(changes);
    assert.deepEqual(updated.inputs, step.inputs);
    assert.equal(updated.prompt, changes.prompt || step.prompt);
    assert.equal(updated.description, step.description);
    assert.equal(updated.methods?.[0].prompt, updated.prompt);
  }
  assert.deepEqual(patch({ inputs: [] }).inputs, []);
  assert.equal(graph.nodes.find(n => n.kind === 'asset')?.status, 'completed');
  assert.throws(() => planImageExecution(p, graph, { ...action, routeIds: ['A', 'B'] }, [photo]), /路线选择/);
  const mixed: ExperimentGraph = structuredClone(graph);
  mixed.proposals![0].routes[3].steps[0].tool = 'generate_video';
  assert.equal(planImageExecution(p, mixed, action, [photo]), undefined);
  const outputs: string[] = [];
  const statuses: string[] = [];
  const stopProject = subscribeProject(p.id, project => outputs.push(project.agentImages!.map(i => i.status).join('/')));
  const stopAgent = subscribeAgent(p.id, session => {
    if (!session.experiment?.runs?.length) assert.equal(session.experiment?.nodes.some(node => node.status === 'running'), false);
    statuses.push(session.status);
  });
  const now = performance.now();
  const turn = start();
  assert.equal(pending.length, 2);
  assert.deepEqual(pending.map(request => request.form.get('prompt')), ['原始提示词 A', '原始提示词 D']);
  for (const { form } of pending) {
    assert.equal(form.get('size'), '2144x896');
    assert.equal(form.get('quality'), 'high');
    assert.equal(form.get('model'), 'gpt-image-2.6-flare');
    assert.deepEqual(Buffer.from(await (form.get('image[]') as File).arrayBuffer()), png);
  }
  assert.equal(read().runs?.length, 2);
  assert.equal(read().nodes.filter(n => n.kind === 'artifact').length, 2);
  await assert.rejects(start(), /正在执行/);
  pending[1].resolve(ok());
  await nextTick();
  assert(outputs.includes('running/completed'));
  assert.equal(read().runs?.[1].status, 'completed');
  assert.equal(state.status, 'running');
  pending[0].resolve(ok());
  await turn;
  const elapsed = performance.now() - now;
  stopProject(); stopAgent();
  assert.equal(statuses.at(-1), 'idle');
  assert.equal(state.messages[1].work?.usage, undefined);
  assert.equal(quality.length, 0);
  assert.equal(listImageAttempts().length, 2);
  assert(read().runs?.every(run => run.status === 'completed' && run.artifactIds.length === 1));
  assert.equal(read().nodes.some(node => node.status === 'stale'), false);
  await assert.rejects(start(), /实验台已更新/);
  await assert.rejects(start({ ...action, expectedRevision: read().revision }), /已生成/);
  assert.equal(pending.length, 2);

  const artifact = read().nodes.find(node => node.kind === 'artifact')!;
  const qcInput = { nodeId: artifact.id, revision: artifact.revision, sourceId: artifact.sourceId!, runId: artifact.runId };
  const source = getProject(p.id)!.agentImages!.find(i => i.id === artifact.sourceId)!;
  assert.throws(() => assertImageReviewRequested(getProject(p.id)!, state, qcInput), /默认不自动/);
  const requestReview = (text: string) => assertImageReviewRequested(getProject(p.id)!, {
    ...state, messages: [...state.messages, { id: 'review-test', role: 'user', text, createdAt: new Date().toISOString() }],
  }, qcInput);
  for (const text of ['要比较明亮的高对比度图片', '不要做图片质检', 'No quality check please']) {
    assert.throws(() => requestReview(text), /默认不自动/);
  }
  for (const text of ['请给这张图打分', '对比一下这两张图片', '请质检']) assert.doesNotThrow(() => requestReview(text));
  assert.equal(generatedImagePreview(artifact.url!), artifact.url + '?preview=1');
  const preview = (await ensureMediaThumbnail(source.filename!, undefined, 1024))!;
  const modified = fs.statSync(preview).mtimeMs;
  const checking = checkImageQuality(getProject(p.id)!, state, qcInput, read);
  await assert.rejects(checkImageQuality(getProject(p.id)!, state, qcInput, read), /正在质检/);
  assert.equal(state.status, 'idle');
  const check = await checking;
  assert.equal(check.score, 82);
  assert.equal(quality.length, 1);
  assert(!quality[0].includes('private-history-sentinel') && quality[0].includes('data:image/jpeg;base64,'));
  assert.equal(fs.statSync(preview).mtimeMs, modified);
  assert.deepEqual(fs.readFileSync(workspaceUploadPath(source.filename!)), png);
  const meta = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', preview], { encoding: 'utf8' })).streams[0];
  assert.equal(meta.width, 1024);
  assert(meta.height < 896);
  beforeVerdict = () => mutateAgentExperiment(p.id, { op: 'quality-check', nodeId: artifact.id, check });
  await assert.rejects(checkImageQuality(getProject(p.id)!, state, qcInput, read), /已更新/);
  assert.equal(read().nodes.find(n => n.id === artifact.id)?.qualityCheck?.score, 82);
  assert.equal(pending.length, 2);

  const missing = make(['A']);
  fs.unlinkSync(workspaceUploadPath(photo.filename));
  assert.equal(missing.read().nodes.find(node => node.kind === 'asset')?.status, 'stale');
  await assert.rejects(missing.start({ ...missing.action, expectedRevision: missing.read().revision }), /参考素材/);
  fs.writeFileSync(workspaceUploadPath(photo.filename), png);
  assert.equal(missing.read().nodes.find(node => node.kind === 'asset')?.status, 'completed');
  const unknown = missing.start({ ...missing.action, expectedRevision: missing.read().revision });
  pending[2].resolve(Response.json({}, { status: 503 }));
  await unknown;
  assert.equal(missing.state.status, 'failed');
  await assert.rejects(missing.start({ type: 'execute-step', stepId: missing.read().runs![0].stepId, retry: true }), /结果待核对/);
  assert.equal(pending.length, 3);

  const partial = make();
  const batch = partial.start();
  pending[3].resolve(ok());
  pending[4].resolve(Response.json({}, { status: 429 }));
  await batch;
  const failedStep = partial.read().runs!.find(run => run.status === 'failed')!.stepId;
  await assert.rejects(partial.start({ type: 'execute-step', stepId: failedStep }), /明确重试/);
  const retry = partial.start({ type: 'execute-step', stepId: failedStep, retry: true });
  assert.equal(pending[5].form.get('prompt'), '原始提示词 D');
  pending[5].resolve(ok());
  await retry;
  assert.equal(partial.read().runs?.filter(run => run.status === 'completed').length, 2);
  configureGenerationConcurrency({ projectImageConcurrency: 1 });
  const interrupted = make();
  const active = interrupted.start();
  assert.equal(pending.length, 7);
  await interruptAgentTurn(interrupted.p.id);
  assert.equal(interrupted.state.status, 'idle');
  pending[6].resolve(ok());
  await active;
  assert.equal(pending.length, 7);
  assert.equal(interrupted.read().runs?.[0].status, 'completed');
  assert.equal(interrupted.state.messages[1].work?.status, 'interrupted');
  const regenerate: AgentTurnAction = { type: 'execute-step', stepId: step.id, regenerate: true, expectedRevision: read().revision };
  const redraw = start(regenerate);
  assert.equal(pending.length, 8);
  assert.equal(pending[7].form.get('prompt'), '原始提示词 A');
  pending[7].resolve(ok());
  await redraw;
  const versions = read().nodes.filter(n => n.kind === 'artifact' && n.inputs.includes(step.id));
  assert.equal(versions.length, 2);
  assert(versions.every(n => n.status === 'completed'));
  assert.equal(new Set(versions.map(n => n.sourceId)).size, 2);
  assert.equal(versions.find(n => n.id === artifact.id)?.qualityCheck?.score, 82);
  await assert.rejects(start(regenerate), /实验台已更新/);
  const textImage = make(['C']);
  const generation = textImage.start();
  assert.equal(textOnly.length, 1);
  assert.deepEqual(textOnly[0].body, { model: 'gpt-image-2.6-sunburst', prompt: '原始提示词 C', size: '2144x896', n: 1, quality: 'high', output_format: 'png' });
  textOnly[0].resolve(ok());
  await generation;
  assert.equal(textImage.read().runs?.[0].status, 'completed');
  assert.equal(pending.length, 8);
  assert.equal(quality.length, 2);
  assert.equal(toolCompletionStatus({ status: 'completed', result: { isError: true } }), 'failed');
  assert.equal(toolCompletionStatus({ exitCode: 1 }), 'failed');
  assert.equal(toolCompletionStatus({ status: 'completed' }), 'completed');
  console.log('PASS · simulated image batch', { firstSubmitMs: Math.round(pending[0].at - now), batchMs: Math.round(elapsed), autoChecks: 0, preview: [meta.width, meta.height], originalBytes: png.length, previewBytes: fs.statSync(preview).size });
  console.log('PASS · patch, historical reference, selection/revision, concurrency, events, no duplicate, retry, stop, regenerate, manual QC and stale verdict');
} finally {
  globalThis.fetch = originalFetch;
  fs.rmSync(root, { recursive: true, force: true });
}
