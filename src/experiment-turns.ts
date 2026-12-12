import type { Project } from '../shared/domain';
import { MAX_IN_PLACE_RETRIES } from '../shared/failure-diagnostics';
import { minimaxVideoRecoverable, VIDEO_STATUS_UNCONFIRMED } from '../shared/minimax-video';
import { activeExperimentMethod, type ExperimentGraph, type ExperimentMethod, type ExperimentNode, type ExperimentRun } from '../shared/experiment';
import type { WorkbenchSource } from './ExperimentPlans';
import { canvasNodeRatio, canvasOutputKind } from './experiment-canvas-model';
import { pruneSupersededFailedArtifacts } from './experiment-status';

export type TurnPosition = { x: number; y: number; width?: number; ratio?: number };
export type TurnCanvasItem = {
  id: string; turnId: string; stepId: string; canonicalId?: string;
  role: 'input' | 'output' | 'heading'; inputKind?: 'reference' | 'upstream'; inputRole?: 'first_frame' | 'last_frame'; item: ExperimentNode;
  position: { x: number; y: number }; width: number; ratio: number;
  retryAttempt?: number; retryOfTurnIndex?: number;
};
export type CanvasTurn = {
  id: string; title: string; index: number; stepId: string; runId?: string; nodeIds: string[]; method: ExperimentMethod;
  retryAttempt?: number; retryOfTurnIndex?: number; runStatus?: ExperimentRun['status'];
};

function methodSignature(method: ExperimentMethod) {
  const parameters = Object.keys(method.parameters || {}).sort().map(key => [key, method.parameters[key]]);
  return JSON.stringify([method.id, method.prompt.trim(), method.inputs, method.referenceIds, method.model, parameters]);
}

function sameMethodCore(a: ExperimentMethod, b: ExperimentMethod) {
  return methodSignature(a) === methodSignature(b)
    || (a.id === b.id && a.prompt.trim() === b.prompt.trim());
}

/** View instances only. Nothing here is written back as a project node or media file. */
export function executionTurnCanvas(graph: ExperimentGraph, project: Project, sources: WorkbenchSource[], natural: Record<string, number> = {}, saved: Record<string, TurnPosition> = {}) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const unconfirmedVideos = new Set(project.generatedVideos.filter(minimaxVideoRecoverable).map(video => video.id));
  const items: TurnCanvasItem[] = [], turns: CanvasTurn[] = [], edges: { id: string; source: string; target: string; animated: boolean; dashed?: boolean }[] = [];
  const counts = new Map<string, number>();
  let y = 120;
  const sameMethod = (a: ExperimentMethod, b: ExperimentMethod) => methodSignature(a) === methodSignature(b);
  const pruneOutputs = (list: ExperimentNode[]) => {
    const withoutSupersededFailed = pruneSupersededFailedArtifacts(list);
    const hasRealOutput = withoutSupersededFailed.some(node => node.status === 'completed' || node.status === 'running' || !!node.url);
    return hasRealOutput
      ? withoutSupersededFailed.filter(node => !(node.status === 'planned' && !node.runId && !node.url))
      : withoutSupersededFailed;
  };

  // Fold in-place retries of the same step into a single Turn instead of spawning new Turn canvases.
  const attempts: { step: ExperimentNode; method: ExperimentMethod; run?: ExperimentRun; outputs: ExperimentNode[]; retryCount: number }[] = [];
  for (const run of graph.runs || []) {
    const step = byId.get(run.stepId);
    if (!step) continue;
    const rawOutputs = run.artifactIds.map(id => byId.get(id)).filter((node): node is ExperimentNode => !!node);
    const outputs = pruneOutputs(rawOutputs);
    // Find the most recent unresolved/failed Turn for this exact step & method so retries update it in-place.
    let targetIdx = -1;
    for (let i = attempts.length - 1; i >= 0; i--) {
      const candidate = attempts[i];
      if (candidate.step.id !== step.id) continue;
      if (candidate.run?.status === 'failed' && sameMethodCore(candidate.method, run.method)) {
        targetIdx = i;
      }
      break;
    }
    if (targetIdx >= 0) {
      const previous = attempts[targetIdx];
      attempts[targetIdx] = {
        step,
        method: run.method,
        run,
        outputs,
        retryCount: previous.retryCount + 1,
      };
    } else {
      attempts.push({ step, method: run.method, run, outputs, retryCount: 0 });
    }
  }

  for (const step of graph.nodes.filter(node => node.kind === 'step')) {
    const method = activeExperimentMethod(step);
    const alreadyCovered = method && attempts.some(attempt =>
      attempt.step.id === step.id && (
        sameMethod(attempt.method, method)
        || ((attempt.run?.status === 'completed' || attempt.run?.status === 'running') && attempt.method.id === method.id && attempt.method.prompt.trim() === method.prompt.trim())
      ),
    );
    if (method && !alreadyCovered) {
      const rawDraftOutputs = graph.nodes.filter(node => node.kind === 'artifact' && !node.runId && node.inputs.includes(step.id));
      attempts.push({ step, method, run: undefined, outputs: pruneOutputs(rawDraftOutputs), retryCount: 0 });
    }
  }
  for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex++) {
    const attempt = attempts[attemptIndex];
    const retryAttempt = attempt.retryCount > 0 ? attempt.retryCount : undefined;
    const retryOfTurnIndex = retryAttempt ? attemptIndex + 1 : undefined;
    const { step, method, run } = attempt;
    const ordinal = (counts.get(step.id) || 0) + 1; counts.set(step.id, ordinal);
    // The ordinal remains stable when a draft becomes a real run or retries in-place.
    const turnId = `turn:${step.id}:${ordinal}`;
    const turn: CanvasTurn = { id: turnId, title: step.title, index: turns.length + 1, stepId: step.id, runId: run?.id, nodeIds: [], method, retryAttempt, retryOfTurnIndex, runStatus: run?.status };
    turns.push(turn);
    const inputs: { item: ExperimentNode; canonicalId?: string; inputKind: 'reference' | 'upstream'; inputRole?: 'first_frame' | 'last_frame' }[] = [];
    const used = new Set<string>();
    const addInput = (item: ExperimentNode, inputKind: 'reference' | 'upstream', canonicalId?: string, inputRole?: 'first_frame' | 'last_frame') => {
      const key = item.sourceId || canonicalId || item.id;
      if (!used.has(key)) { used.add(key); inputs.push({ item, canonicalId, inputKind, ...(inputRole ? { inputRole } : {}) }); }
    };
    const pushReferenceSource = (sourceId: string, inputRole?: 'first_frame' | 'last_frame') => {
      const existing = graph.nodes.find(node => node.sourceId === sourceId);
      const source = sources.find(source => source.id === sourceId);
      if (existing) addInput(existing, 'reference', existing.id, inputRole);
      else addInput({ id: sourceId, sourceId, kind: 'asset', title: source?.title || '参考素材不可用', url: source?.url, mediaType: source?.mediaType, status: source ? 'completed' : 'stale', content: '', prompt: '', method: '', description: '', inputs: [], position: { x: 0, y: 0 }, revision: 1, inputRevisions: {} }, 'reference', undefined, inputRole);
    };
    const firstFrameId = typeof method.parameters?.firstFrameId === 'string' && method.parameters.firstFrameId ? method.parameters.firstFrameId : undefined;
    const lastFrameId = typeof method.parameters?.lastFrameId === 'string' && method.parameters.lastFrameId ? method.parameters.lastFrameId : undefined;
    if (firstFrameId) pushReferenceSource(firstFrameId, 'first_frame');
    if (lastFrameId) pushReferenceSource(lastFrameId, 'last_frame');
    for (const sourceId of method.referenceIds) pushReferenceSource(sourceId);
    const hasExplicitMediaRefs = method.referenceIds.length > 0 || !!firstFrameId || !!lastFrameId;
    const upstreamIds = method.inputs.length ? method.inputs : step.inputs;
    for (const id of upstreamIds) {
      const input = byId.get(id);
      if (!input) continue;
      // When explicit model references or first/last frames exist, keep turn inputs focused on those references + non-media upstream context;
      // for steps without explicit media references (e.g. compose/animatic/programmatic), keep upstream media inputs visible.
      if ((input.mediaType === 'image' || input.mediaType === 'video') && hasExplicitMediaRefs) continue;
      addInput(input, 'upstream', id);
    }
    const add = (item: ExperimentNode, role: TurnCanvasItem['role'], id: string, x: number, top: number, canonicalId?: string, inputKind?: 'reference' | 'upstream', inputRole?: 'first_frame' | 'last_frame') => {
      const override = saved[id];
      const ratio = override?.ratio || canvasNodeRatio(item, graph, project, natural[id] || natural[item.sourceId || item.id]);
      const media = item.mediaType === 'image' || item.mediaType === 'video';
      const width = override?.width || (media ? ratio > 1.3 ? 280 : 200 : 250);
      const entry: TurnCanvasItem = {
        id, turnId, stepId: step.id, canonicalId, role, ...(inputKind ? { inputKind } : {}), ...(inputRole ? { inputRole } : {}), item,
        position: override ? { x: override.x, y: override.y } : { x, y: top }, width, ratio,
        ...(role !== 'input' && retryAttempt ? { retryAttempt, retryOfTurnIndex } : {}),
      };
      items.push(entry); turn.nodeIds.push(id);
      return { entry, height: media ? width / ratio + 78 : 296 };
    };
    const failedOutputs = attempt.outputs.filter(output => output.status === 'failed');
    const awaitingConfirmation = failedOutputs.length > 0 && failedOutputs.every(output => output.sourceId && unconfirmedVideos.has(output.sourceId));
    const runStateText = !run ? '待执行' : run.status === 'running' ? '执行中' : run.status === 'failed' ? awaitingConfirmation ? VIDEO_STATUS_UNCONFIRMED : '执行失败' : '已执行';
    const retryText = retryAttempt
      ? run?.status === 'failed' && retryAttempt >= MAX_IN_PLACE_RETRIES
        ? ` · 已达原地重试上限（${retryAttempt}/${MAX_IN_PLACE_RETRIES} 次）`
        : ` · 本节点原地重试 ${retryAttempt}/${MAX_IN_PLACE_RETRIES} 次`
      : '';
    const refItems = inputs.filter(item => item.inputKind === 'reference');
    const refVideoCount = refItems.filter(item => item.item.mediaType === 'video').length;
    const refImageCount = refItems.length - refVideoCount;
    const upstreamCount = inputs.length - refItems.length;
    const refSummary = [refImageCount > 0 && `${refImageCount} 张参考图`, refVideoCount > 0 && `${refVideoCount} 条参考视频`].filter(Boolean).join(' · ');
    const inputSummary = refSummary && upstreamCount > 0
      ? `${refSummary} · ${upstreamCount} 个上游输入`
      : refSummary
        ? refSummary
        : inputs.length > 0
          ? `${inputs.length} 个输入`
          : '纯文本生成';
    const heading: ExperimentNode = { ...step, title: `Turn ${turn.index} · ${step.title}`, description: `${inputSummary} → ${attempt.outputs.length || 1} 个输出 · ${runStateText}${retryText}`, content: run?.status === 'failed' ? '' : method.model || method.title, inputs: [], position: { x: 0, y }, status: run?.status || step.status };
    const header = add(heading, 'heading', `${turnId}:heading`, 0, y - 108, step.id);
    header.entry.width = 1200;
    let inputBottom = y, outputBottom = y;
    const inputColumns = inputs.length > 2 ? 2 : 1, inputBottoms = [y, y];
    const inputEntries: { id: string; inputKind: 'reference' | 'upstream' }[] = [];
    inputs.forEach((input, index) => {
      const column = index % inputColumns;
      const added = add(input.item, 'input', `${turnId}:input:${input.item.sourceId || input.item.id}`, column * 360, inputBottoms[column], input.canonicalId, input.inputKind, input.inputRole);
      inputEntries.push({ id: added.entry.id, inputKind: input.inputKind }); inputBottoms[column] += added.height + 48; inputBottom = Math.max(...inputBottoms);
    });
    const outputs = attempt.outputs.length ? attempt.outputs : [{ ...step, kind: 'artifact' as const, status: run?.status || step.status, title: `输出 · ${step.title}`, content: '', prompt: '', method: '', mediaType: canvasOutputKind(graph, step), inputs: [step.id], sourceId: undefined, url: undefined, runId: undefined }];
    // Outputs use a non-overlapping grid with generous stride (380px) so wide 16:9 cards never collide.
    const outputStartX = inputs.length === 0 ? 0 : inputColumns === 2 ? 820 : 460;
    const columnBottoms = [y, y, y];
    outputs.forEach((output, index) => {
      const column = index % 3;
      const added = add(output, 'output', `${turnId}:output:${index}`, outputStartX + column * 380, columnBottoms[column], byId.has(output.id) ? output.id : undefined);
      columnBottoms[column] += added.height + 36;
      outputBottom = Math.max(outputBottom, columnBottoms[column]);
      for (const inputEntry of inputEntries) edges.push({ id: `${inputEntry.id}->${added.entry.id}`, source: inputEntry.id, target: added.entry.id, animated: run?.status === 'running' || output.status === 'running', dashed: inputEntry.inputKind === 'upstream' });
    });
    y = Math.max(inputBottom, outputBottom, y + 360) + 140;
  }
  return { items, turns, edges };
}
