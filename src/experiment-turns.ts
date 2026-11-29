import type { Project } from '../shared/domain';
import { minimaxVideoRecoverable, VIDEO_STATUS_UNCONFIRMED } from '../shared/minimax-video';
import { activeExperimentMethod, type ExperimentGraph, type ExperimentMethod, type ExperimentNode, type ExperimentRun } from '../shared/experiment';
import type { WorkbenchSource } from './ExperimentPlans';
import { canvasNodeRatio, canvasOutputKind } from './experiment-canvas-model';

export type TurnPosition = { x: number; y: number; width?: number; ratio?: number };
export type TurnCanvasItem = {
  id: string; turnId: string; stepId: string; canonicalId?: string;
  role: 'input' | 'output' | 'heading'; inputKind?: 'reference' | 'upstream'; item: ExperimentNode;
  position: { x: number; y: number }; width: number; ratio: number;
  retryAttempt?: number; retryOfTurnIndex?: number;
};
export type CanvasTurn = {
  id: string; title: string; index: number; stepId: string; runId?: string; nodeIds: string[]; method: ExperimentMethod;
  retryAttempt?: number; retryOfTurnIndex?: number; runStatus?: ExperimentRun['status'];
};

const AUTO_RETRY_FINISHED_GAP_MS = 180_000;
const AUTO_RETRY_STARTED_GAP_MS = 300_000;

function methodSignature(method: ExperimentMethod) {
  const parameters = Object.keys(method.parameters || {}).sort().map(key => [key, method.parameters[key]]);
  return JSON.stringify([method.id, method.prompt.trim(), method.inputs, method.referenceIds, method.model, parameters]);
}

function isAutoRetryAttempt(
  prev: { step: ExperimentNode; method: ExperimentMethod; run?: ExperimentRun } | undefined,
  current: { step: ExperimentNode; method: ExperimentMethod; run?: ExperimentRun },
) {
  if (!prev?.run || !current.run) return false;
  if (prev.step.id !== current.step.id) return false;
  if (prev.run.status !== 'failed') return false;
  if (methodSignature(prev.method) !== methodSignature(current.method)) return false;
  const prevTimestamp = Date.parse(prev.run.finishedAt || prev.run.startedAt);
  const currentTimestamp = Date.parse(current.run.startedAt);
  if (!Number.isFinite(prevTimestamp) || !Number.isFinite(currentTimestamp)) return true;
  const gap = currentTimestamp - prevTimestamp;
  const maxGap = prev.run.finishedAt ? AUTO_RETRY_FINISHED_GAP_MS : AUTO_RETRY_STARTED_GAP_MS;
  return gap >= -5_000 && gap <= maxGap;
}

/** View instances only. Nothing here is written back as a project node or media file. */
export function executionTurnCanvas(graph: ExperimentGraph, project: Project, sources: WorkbenchSource[], natural: Record<string, number> = {}, saved: Record<string, TurnPosition> = {}) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const unconfirmedVideos = new Set(project.generatedVideos.filter(minimaxVideoRecoverable).map(video => video.id));
  const items: TurnCanvasItem[] = [], turns: CanvasTurn[] = [], edges: { id: string; source: string; target: string; animated: boolean; dashed?: boolean }[] = [];
  const counts = new Map<string, number>();
  let y = 120;
  const sameMethod = (a: ExperimentMethod, b: ExperimentMethod) => methodSignature(a) === methodSignature(b);
  const attempts: { step: ExperimentNode; method: ExperimentMethod; run?: ExperimentRun; outputs: ExperimentNode[] }[] = (graph.runs || []).flatMap(run => {
    const step = byId.get(run.stepId);
    return step ? [{ step, method: run.method, run, outputs: run.artifactIds.map(id => byId.get(id)).filter((node): node is ExperimentNode => !!node) }] : [];
  });
  for (const step of graph.nodes.filter(node => node.kind === 'step')) {
    const method = activeExperimentMethod(step);
    if (method && !attempts.some(attempt => attempt.step.id === step.id && sameMethod(attempt.method, method))) attempts.push({ step, method, run: undefined, outputs: graph.nodes.filter(node => node.kind === 'artifact' && !node.runId && node.inputs.includes(step.id)) });
  }
  for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex++) {
    const attempt = attempts[attemptIndex];
    const previousAttempt = attemptIndex > 0 ? attempts[attemptIndex - 1] : undefined;
    const previousTurn = attemptIndex > 0 ? turns[attemptIndex - 1] : undefined;
    const autoRetry = isAutoRetryAttempt(previousAttempt, attempt);
    const retryAttempt = autoRetry ? (previousTurn?.retryAttempt || 0) + 1 : undefined;
    const retryOfTurnIndex = autoRetry ? (previousTurn?.retryOfTurnIndex ?? previousTurn?.index) : undefined;
    const { step, method, run } = attempt;
    const ordinal = (counts.get(step.id) || 0) + 1; counts.set(step.id, ordinal);
    // The ordinal remains stable when a draft becomes a real run.
    const turnId = `turn:${step.id}:${ordinal}`;
    const turn: CanvasTurn = { id: turnId, title: step.title, index: turns.length + 1, stepId: step.id, runId: run?.id, nodeIds: [], method, retryAttempt, retryOfTurnIndex, runStatus: run?.status };
    turns.push(turn);
    const inputs: { item: ExperimentNode; canonicalId?: string; inputKind: 'reference' | 'upstream' }[] = [];
    const used = new Set<string>();
    const addInput = (item: ExperimentNode, inputKind: 'reference' | 'upstream', canonicalId?: string) => {
      const key = item.sourceId || canonicalId || item.id;
      if (!used.has(key)) { used.add(key); inputs.push({ item, canonicalId, inputKind }); }
    };
    for (const sourceId of method.referenceIds) {
      const existing = graph.nodes.find(node => node.sourceId === sourceId);
      const source = sources.find(source => source.id === sourceId);
      if (existing) addInput(existing, 'reference', existing.id);
      else addInput({ id: sourceId, sourceId, kind: 'asset', title: source?.title || '参考素材不可用', url: source?.url, mediaType: source?.mediaType, status: source ? 'completed' : 'stale', content: '', prompt: '', method: '', description: '', inputs: [], position: { x: 0, y: 0 }, revision: 1, inputRevisions: {} }, 'reference');
    }
    const upstreamIds = method.inputs.length ? method.inputs : step.inputs;
    for (const id of upstreamIds) {
      const input = byId.get(id);
      if (!input) continue;
      // When explicit model references exist, keep turn inputs focused on those references + non-media upstream context;
      // for steps without referenceIds (e.g. compose/animatic/programmatic), keep upstream media inputs visible.
      if ((input.mediaType === 'image' || input.mediaType === 'video') && method.referenceIds.length > 0) continue;
      addInput(input, 'upstream', id);
    }
    const add = (item: ExperimentNode, role: TurnCanvasItem['role'], id: string, x: number, top: number, canonicalId?: string, inputKind?: 'reference' | 'upstream') => {
      const override = saved[id];
      const ratio = override?.ratio || canvasNodeRatio(item, graph, project, natural[id] || natural[item.sourceId || item.id]);
      const media = item.mediaType === 'image' || item.mediaType === 'video';
      const width = override?.width || (media ? ratio > 1.3 ? 280 : 200 : 250);
      const entry: TurnCanvasItem = {
        id, turnId, stepId: step.id, canonicalId, role, ...(inputKind ? { inputKind } : {}), item,
        position: override ? { x: override.x, y: override.y } : { x, y: top }, width, ratio,
        ...(role !== 'input' && retryAttempt ? { retryAttempt, retryOfTurnIndex } : {}),
      };
      items.push(entry); turn.nodeIds.push(id);
      return { entry, height: media ? width / ratio + 78 : 296 };
    };
    const failedOutputs = attempt.outputs.filter(output => output.status === 'failed');
    const awaitingConfirmation = failedOutputs.length > 0 && failedOutputs.every(output => output.sourceId && unconfirmedVideos.has(output.sourceId));
    const runStateText = !run ? '待执行' : run.status === 'running' ? '执行中' : run.status === 'failed' ? awaitingConfirmation ? VIDEO_STATUS_UNCONFIRMED : '执行失败' : '已执行';
    const retryText = retryAttempt ? ` · 系统自动重试（第 ${retryAttempt} 次，承接 Turn ${retryOfTurnIndex}）` : '';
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
      const added = add(input.item, 'input', `${turnId}:input:${input.item.sourceId || input.item.id}`, column * 340, inputBottoms[column], input.canonicalId, input.inputKind);
      inputEntries.push({ id: added.entry.id, inputKind: input.inputKind }); inputBottoms[column] += added.height + 44; inputBottom = Math.max(...inputBottoms);
    });
    const outputs = attempt.outputs.length ? attempt.outputs : [{ ...step, kind: 'artifact' as const, status: run?.status || step.status, title: `输出 · ${step.title}`, content: '', prompt: '', method: '', mediaType: canvasOutputKind(graph, step), inputs: [step.id], sourceId: undefined, url: undefined, runId: undefined }];
    // Outputs use a compact grid; source nodes never have to connect across turns.
    const outputStartX = inputs.length === 0 ? 0 : inputColumns === 2 ? 780 : 440;
    const columnBottoms = [y, y, y];
    outputs.forEach((output, index) => {
      const column = index % 3;
      const added = add(output, 'output', `${turnId}:output:${index}`, outputStartX + column * 330, columnBottoms[column], byId.has(output.id) ? output.id : undefined);
      columnBottoms[column] += added.height + 30;
      outputBottom = Math.max(outputBottom, columnBottoms[column]);
      for (const inputEntry of inputEntries) edges.push({ id: `${inputEntry.id}->${added.entry.id}`, source: inputEntry.id, target: added.entry.id, animated: run?.status === 'running' || output.status === 'running', dashed: inputEntry.inputKind === 'upstream' });
    });
    y = Math.max(inputBottom, outputBottom, y + 360) + 130;
  }
  return { items, turns, edges };
}
