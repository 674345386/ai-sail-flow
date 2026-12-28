import { pageZoom } from './pageZoom';
import { useEffect, useMemo, useRef, useState, type ClipboardEvent as ReactClipboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Film, GripHorizontal, Image, LoaderCircle, Maximize2, MoreHorizontal, Plus, RefreshCw, Save, Search, ShieldCheck, Sparkles, Star, Upload, X, XCircle } from 'lucide-react';
import { activeExperimentMethod, experimentMethodInput, experimentStatusLabels, type ExperimentGraph, type ExperimentMethod, type ExperimentNode, type ExperimentOperation } from '../shared/experiment';
import { diagnoseFailureReason, MAX_IN_PLACE_RETRIES } from '../shared/failure-diagnostics';
import { imageRequestSize } from '../shared/image-generation-options';
import { MINIMAX_DEFAULT_RESOLUTION, MINIMAX_RESOLUTIONS, minimaxResolution } from '../shared/minimax-video';
import { addCanvasReference, canvasOutputKind, canvasReference, parseCanvasDuration, validateCanvasMethod, CANVAS_REFERENCE_MIME, type CanvasModel } from './experiment-canvas-model';
import { generatedImagePreview } from './agentMediaTimeline';
import { pruneSupersededFailedArtifacts } from './experiment-status';
import type { WorkbenchSource } from './ExperimentPlans';
import type { PreviewMedia } from './MediaPreviewDialog';

type DraftRecord = { baseline: string; method: ExperimentMethod };
type Mutate = (operation: ExperimentOperation) => Promise<ExperimentGraph | undefined>;

export default function ExperimentCanvasComposer({ projectId, selected, step, graph, sources, models, busy, dropped, mutate, onExecute, onDetails, onPreview, onPreviewReference, onClose, onNext, onUpload, onReplaceAsset, onSelectArtifact, onImageQualityCheck, imageChecking, onRepairQualityCheck, onDirty }: {
  projectId: string; selected: ExperimentNode; step?: ExperimentNode; graph: ExperimentGraph; sources: WorkbenchSource[]; models: CanvasModel[]; busy: boolean;
  dropped?: { nodeId: string; at: number }; mutate: Mutate; onExecute: (id: string, graph: ExperimentGraph) => void; onDetails: () => void; onPreview?: () => void; onClose: () => void;
  onPreviewReference: (media: PreviewMedia) => void;
  onNext: (id: string, kind: 'image' | 'video' | 'step') => void;
  onUpload?: (file: File) => Promise<WorkbenchSource | undefined>;
  onReplaceAsset?: (assetNodeId: string, file: File) => Promise<void>;
  onSelectArtifact?: (artifactId: string) => void;
  onImageQualityCheck?: (node: ExperimentNode) => void;
  imageChecking?: boolean;
  onRepairQualityCheck?: (node: ExperimentNode) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const storageKey = `sail-canvas-method-drafts:${projectId}`;
  const cache = useRef<Record<string, DraftRecord>>({});
  const loaded = useRef(false);
  if (!loaded.current) {
    loaded.current = true;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      for (const [k, value] of Object.entries(saved).slice(-160)) {
        const record = value as DraftRecord;
        const parsed = experimentMethodInput.safeParse(record?.method);
        if (parsed.success && typeof record.baseline === 'string') cache.current[k] = { baseline: record.baseline, method: parsed.data };
      }
    } catch { /* Invalid drafts cannot replace saved methods. */ }
  }

  // Artifact-as-Editable-Recipe: clicking a generated artifact prefills the exact run.method that produced it
  const sourceRun = selected.runId ? graph.runs?.find(run => run.id === selected.runId) : undefined;
  const isArtifactOrigin = selected.kind === 'artifact' && (!!selected.runId || !!selected.sourceId || !!selected.content.trim() || selected.status === 'failed');
  const activeMethod = step && activeExperimentMethod(step);
  const originMethod = (isArtifactOrigin && sourceRun?.method) || activeMethod;
  const key = originMethod && step ? `${step.id}:${isArtifactOrigin ? selected.id : 'step'}:${originMethod.id}` : '';

  const [draft, setDraft] = useState<ExperimentMethod | null>(() => originMethod ? structuredClone(cache.current[key]?.method || originMethod) : null);
  const [baseline, setBaseline] = useState(() => originMethod ? cache.current[key]?.baseline || JSON.stringify(originMethod) : '');
  const [collapsed, setCollapsed] = useState(false), [picker, setPicker] = useState(false), [query, setQuery] = useState('');
  const [error, setError] = useState(''), [savedHint, setSavedHint] = useState('');
  const [uploading, setUploading] = useState(false), [dragOver, setDragOver] = useState(false);
  const [localSources, setLocalSources] = useState<WorkbenchSource[]>([]);
  const [offset, setOffset] = useState<{ left: number; top: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), replaceFile = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const execution = useRef(false);
  const persist = () => { try { localStorage.setItem(storageKey, JSON.stringify(cache.current)); } catch { /* In-memory recovery remains available. */ } };

  useEffect(() => {
    setError(''); setSavedHint(''); setPicker(false); setQuery('');
    if (!originMethod || !key) { setDraft(null); setBaseline(''); return; }
    const saved = cache.current[key];
    setDraft(structuredClone(saved?.method || originMethod));
    setBaseline(saved?.baseline || JSON.stringify(originMethod));
  }, [key, selected.id]);

  const dirty = !!draft && JSON.stringify(draft) !== baseline;
  const conflict = !isArtifactOrigin && !!activeMethod && !!baseline && JSON.stringify(activeMethod) !== baseline;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { const timer = setTimeout(persist, 250); return () => { clearTimeout(timer); persist(); }; }, [draft, storageKey]);
  useEffect(() => {
    const element = panel.current, parent = element?.parentElement; if (!element || !parent) return;
    const observer = new ResizeObserver(() => setOffset(previous => {
      if (!previous) return previous;
      const next = { left: Math.max(8, Math.min(parent.clientWidth - element.offsetWidth - 8, previous.left)), top: Math.max(8, Math.min(parent.clientHeight - element.offsetHeight - 8, previous.top)) };
      return next.left === previous.left && next.top === previous.top ? previous : next;
    }));
    observer.observe(element); observer.observe(parent); return () => observer.disconnect();
  }, []);

  // Sibling versions (v1 / v2 / v3) for this step
  const siblingArtifacts = useMemo(() => {
    if (!step) return [];
    const raw = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id) && (!!node.runId || !!node.sourceId || !!node.content.trim() || node.status === 'failed'));
    const stepRuns = (graph.runs || []).filter(run => run.stepId === step.id);
    return pruneSupersededFailedArtifacts(raw, stepRuns);
  }, [graph.nodes, graph.runs, step?.id]);

  const currentVersionIndex = isArtifactOrigin ? siblingArtifacts.findIndex(item => item.id === selected.id) : -1;
  const currentVersionNumber = currentVersionIndex >= 0 ? currentVersionIndex + 1 : Math.max(1, siblingArtifacts.length);
  const nextVersionNumber = siblingArtifacts.length + 1;

  const update = (next: ExperimentMethod) => {
    if (!key) return;
    cache.current[key] = { baseline, method: next }; setDraft(next); setSavedHint(''); setError('');
  };
  const availableSources = useMemo(() => [...localSources, ...sources].filter((item, index, all) => all.findIndex(source => source.id === item.id) === index), [sources, localSources]);
  const pictures = availableSources.filter(source => source.mediaType === 'image' && source.referenceAvailable !== false && source.url);
  const addReference = (source: WorkbenchSource, node?: ExperimentNode) => {
    if (!draft) return;
    try { update(addCanvasReference(draft, { source, node }).method); setPicker(false); setQuery(''); requestAnimationFrame(() => input.current?.focus()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '引用失败。'); }
  };
  useEffect(() => {
    if (!dropped || !draft) return;
    const reference = canvasReference(graph, dropped.nodeId, availableSources);
    if (reference) addReference(reference.source, reference.node); else setError('请选择已经完成的图片；视频需要先提取画面。');
  }, [dropped?.at]);

  // Detect newer upstream versions for any referenceIds coming from an earlier step's artifact
  const upstreamUpdates = useMemo(() => {
    if (!draft) return new Map<string, { oldRefId: string; oldNodeId: string; newArtifact: ExperimentNode; version: number; stepTitle: string; isAdopted: boolean }>();
    const updates = new Map<string, { oldRefId: string; oldNodeId: string; newArtifact: ExperimentNode; version: number; stepTitle: string; isAdopted: boolean }>();
    for (const refId of draft.referenceIds) {
      const refNode = graph.nodes.find(node => node.kind === 'artifact' && node.sourceId === refId);
      if (!refNode) continue;
      const producerStep = graph.nodes.find(node => node.kind === 'step' && refNode.inputs.includes(node.id));
      if (!producerStep) continue;
      const siblings = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(producerStep.id) && node.status === 'completed' && node.mediaType === 'image' && !!node.sourceId);
      if (siblings.length < 2) continue;
      const adoptedId = graph.plans?.find(plan => plan.id === producerStep.planId && plan.adopted)?.selectedArtifactId;
      const preferred = (adoptedId && siblings.find(item => item.id === adoptedId)) || siblings.at(-1);
      if (!preferred || !preferred.sourceId || preferred.sourceId === refId) continue;
      const version = siblings.findIndex(item => item.id === preferred.id) + 1;
      updates.set(refId, {
        oldRefId: refId,
        oldNodeId: refNode.id,
        newArtifact: preferred,
        version,
        stepTitle: producerStep.title,
        isAdopted: preferred.id === adoptedId,
      });
    }
    return updates;
  }, [draft, graph.nodes, graph.plans]);

  const syncUpstreamReference = (oldRefId: string) => {
    if (!draft) return;
    const info = upstreamUpdates.get(oldRefId);
    if (!info || !info.newArtifact.sourceId) return;
    const nextRefs = draft.referenceIds.map(id => id === oldRefId ? info.newArtifact.sourceId! : id);
    const dedupRefs = [...new Set(nextRefs)];
    const nextInputs = draft.inputs.includes(info.oldNodeId)
      ? [...new Set(draft.inputs.map(id => id === info.oldNodeId ? info.newArtifact.id : id))]
      : [...new Set([...draft.inputs, info.newArtifact.id])];
    update({ ...draft, referenceIds: dedupRefs, inputs: nextInputs });
    setSavedHint(`已同步到 v${info.version}`);
  };

  const kind = step ? canvasOutputKind(graph, step) : undefined;
  const model = models.find(item => item.id === draft?.model);
  const choices = models.filter(item => !kind || item.kind === kind);
  const actualKind = model?.kind || kind;
  const parameters = draft?.parameters || {};
  const isOmni = model?.tool === 'generate_video' || draft?.model.startsWith('omni_');
  const h3Resolution = parameters.resolution === undefined ? MINIMAX_DEFAULT_RESOLUTION : minimaxResolution.safeParse(parameters.resolution).data;
  const videoResolution = isOmni ? String(parameters.resolution || '720p') : h3Resolution ?? '';
  const videoResolutions = isOmni ? [...new Set(['720p', '1080p', videoResolution])] : MINIMAX_RESOLUTIONS;
  const ratios = actualKind === 'video' ? isOmni ? ['16:9', '9:16'] : ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'] : ['1:1', '16:9', '9:16', '4:5', '3:2', '2:3', '4:3', '3:4'];
  const setParameter = (field: string, value: string | number | undefined) => {
    if (!draft) return;
    const next = { ...draft.parameters };
    if (value === undefined || value === '') delete next[field]; else next[field] = value;
    if (field === 'aspectRatio' && actualKind === 'image') { if (value) next.size = imageRequestSize(String(value)); else delete next.size; }
    update({ ...draft, parameters: next });
  };

  const save = async (execute = false) => {
    if (execute && awaitingImage) return;
    if (!draft || !step || busy || execution.current) return;
    if (conflict) { setError('当前步骤已在别处更新，请先读取最新版本。'); return; }
    if (execute && !draft.prompt.trim()) { setError('请先写下这次想生成的内容。'); input.current?.focus(); return; }
    if (execute && actualKind === 'video' && !videoResolution) { setError('请重新选择 H3 视频清晰度。'); return; }
    const normalizedDuration = actualKind === 'video' && typeof draft.parameters?.duration === 'string' ? parseCanvasDuration(draft.parameters.duration) : undefined;
    const normalizedDraft = normalizedDuration !== undefined ? { ...draft, parameters: { ...draft.parameters, duration: normalizedDuration } } : draft;
    if (execute) { try { validateCanvasMethod(normalizedDraft, models); } catch (failure) { setError(failure instanceof Error ? failure.message : '模型参数无效。'); return; } }
    const parsed = experimentMethodInput.safeParse(normalizedDraft);
    if (!parsed.success) { setError('提示词或参数超出限制，请检查后重试。'); return; }
    const missing = normalizedDraft.referenceIds.find(id => !availableSources.some(source => source.id === id && source.referenceAvailable !== false && !!source.url && (source.mediaType === 'image' || source.mediaType === 'video')));
    if (missing) { setError('有参考素材尚未完成或已不可用，请移除后再试。'); return; }
    execution.current = true; setError('');
    try {
      // Copy-on-Edit: editing an existing artifact spawns a new versioned method so old artifacts stay untouched
      const shouldSpawnVersion = isArtifactOrigin && (dirty || normalizedDraft !== draft || activeMethod?.id !== parsed.data.id);
      const methodToSave: ExperimentMethod = shouldSpawnVersion
        ? { ...parsed.data, id: crypto.randomUUID(), title: `v${nextVersionNumber}` }
        : parsed.data;
      const needsSave = shouldSpawnVersion || dirty || normalizedDraft !== draft;
      const updated = needsSave ? await mutate({ op: 'method', stepId: step.id, method: methodToSave }) : graph;
      if (!updated) { setError('保存失败，当前修改已保留。'); return; }
      const node = updated.nodes.find(item => item.id === step.id), method = node && activeExperimentMethod(node);
      if (!method) return;
      delete cache.current[key]; persist();
      if (!shouldSpawnVersion) {
        setBaseline(JSON.stringify(method));
        setDraft(structuredClone(method));
      }
      setSavedHint(shouldSpawnVersion ? `已创建 v${nextVersionNumber}` : '已保存');
      if (execute) onExecute(step.id, updated);
    } finally { execution.current = false; }
  };

  const reset = () => {
    if (!originMethod || !key) return;
    delete cache.current[key]; persist();
    setDraft(structuredClone(originMethod));
    setBaseline(JSON.stringify(originMethod));
    setError(''); setSavedHint('已还原');
  };

  const isSupportedImage = (candidate: File) => /^(image\/(png|jpeg|jpg|webp))$/i.test(candidate.type) || (!candidate.type && /\.(png|jpe?g|webp)$/i.test(candidate.name));

  const uploadFiles = async (incoming: FileList | File[]) => {
    if (!onUpload || !draft || uploading) return;
    const list = Array.from(incoming);
    if (!list.length) return;
    const invalid = list.find(candidate => !isSupportedImage(candidate) || candidate.size > 10 * 1024 * 1024);
    if (invalid) { setError('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片。'); return; }
    setUploading(true);
    setError('');
    try {
      let currentDraft = draft;
      let uploadedCount = 0;
      for (const selectedFile of list) {
        const source = await onUpload(selectedFile);
        if (!source) continue;
        setLocalSources(previous => [source, ...previous.filter(item => item.id !== source.id)]);
        currentDraft = addCanvasReference(currentDraft, { source }).method;
        update(currentDraft);
        uploadedCount++;
      }
      if (uploadedCount > 0) {
        setPicker(false);
        setQuery('');
        setSavedHint(uploadedCount > 1 ? `已上传 ${uploadedCount} 张参考图` : '已上传参考图');
        requestAnimationFrame(() => input.current?.focus());
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '图片上传失败，请重试。');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (event: ReactClipboardEvent<HTMLElement>) => {
    if (!onUpload || !draft || uploading) return;
    const files = Array.from(event.clipboardData?.files || []).filter(isSupportedImage);
    if (!files.length) return;
    if (!event.clipboardData.getData('text/plain')) event.preventDefault();
    void uploadFiles(files);
  };

  const replaceCurrentAsset = async (selectedFile: File) => {
    if (!onReplaceAsset || uploading) return;
    if (!isSupportedImage(selectedFile) || selectedFile.size > 10 * 1024 * 1024) { setError('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片。'); return; }
    setUploading(true);
    setError('');
    try {
      await onReplaceAsset(selected.id, selectedFile);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '替换图片失败，请重试。');
    } finally {
      setUploading(false);
    }
  };

  const applyDiagnosticSuggestion = () => {
    if (!draft || !selected.qualityCheck) return;
    const fixNote = selected.qualityCheck.suggestion || selected.qualityCheck.issues.join('；');
    if (!fixNote) return;
    const addition = `[修正要求] ${fixNote}`;
    const nextPrompt = draft.prompt.includes(fixNote) ? draft.prompt : `${draft.prompt.trim()}\n${addition}`;
    update({ ...draft, prompt: nextPrompt });
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(nextPrompt.length, nextPrompt.length);
    });
  };

  const moveStart = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const bounds = panel.current?.getBoundingClientRect(), parent = panel.current?.parentElement?.getBoundingClientRect();
    if (!bounds || !parent) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: bounds.left - parent.left, top: bounds.top - parent.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePanel = (event: ReactPointerEvent<HTMLElement>) => {
    const start = drag.current, bounds = panel.current?.getBoundingClientRect(), parent = panel.current?.parentElement?.getBoundingClientRect();
    if (!start || start.id !== event.pointerId || !bounds || !parent) return;
    const zoom = pageZoom();
    setOffset({
      left: Math.max(8, Math.min((parent.width - bounds.width) / zoom - 8, (start.left + event.clientX - start.x) / zoom)),
      top: Math.max(8, Math.min((parent.height - bounds.height) / zoom - 8, (start.top + event.clientY - start.y) / zoom)),
    });
  };
  const finishMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.id === event.pointerId) { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }
  };

  const upstreamInputs = useMemo(() => {
    if (!draft) return [];
    const refSet = new Set(draft.referenceIds);
    return draft.inputs
      .map(id => graph.nodes.find(node => node.id === id))
      .filter((node): node is ExperimentNode => !!node && (!node.sourceId || !refSet.has(node.sourceId)) && node.mediaType !== 'image' && node.mediaType !== 'video');
  }, [draft, graph.nodes]);

  const sourcePrompt = (sourceRun?.method.prompt || selected.prompt || selected.content || selected.description || '').trim();
  const sourceAdopted = !!graph.plans?.some(plan => plan.adopted && plan.selectedArtifactId === selected.id);
  const canAdopt = isArtifactOrigin && !!selected.planId && selected.status === 'completed' && (!!selected.sourceId || !!selected.content.trim());
  const canContinueImage = !busy && models.some(item => item.kind === 'image') && selected.mediaType !== 'video';
  const canMakeVideo = !busy && models.some(item => item.kind === 'video');
  const isSourceCard = !(step && draft);

  const hasFailureDiagnostic = isArtifactOrigin && (selected.status === 'failed' || sourceRun?.status === 'failed');
  const hasQcDiagnostic = isArtifactOrigin && !!selected.qualityCheck && selected.qualityCheck.status !== 'pass';
  const failureDiagnostic = hasFailureDiagnostic ? diagnoseFailureReason(selected.error || sourceRun?.error) : undefined;
  const stepConsecutiveFailures = useMemo(() => {
    if (!step) return 0;
    const runs = (graph.runs || []).filter(run => run.stepId === step.id);
    let count = 0;
    for (let i = runs.length - 1; i >= 0; i--) {
      if (runs[i].status === 'failed') count++;
      else if (runs[i].status === 'completed') break;
    }
    return count;
  }, [graph.runs, step?.id]);
  const retryUsed = Math.max(0, stepConsecutiveFailures - 1);

  const awaitingImage = selected.mediaType === 'image' && !!failureDiagnostic?.raw?.includes('结果待核对');
  const primaryActionLabel = awaitingImage ? '结果待核对' : busy
    ? '处理中'
    : isArtifactOrigin
      ? dirty
        ? `重新生成 v${nextVersionNumber}`
        : '再生成一版'
      : '生成';

  const headerStatusText = isSourceCard
    ? experimentStatusLabels[selected.status]
    : isArtifactOrigin && dirty
      ? `基于 v${currentVersionNumber} 修改 · 保留原图`
      : dirty
        ? '已修改'
        : savedHint;

  return <div className={`lab-floating-composer${collapsed ? ' is-collapsed' : ''}${isSourceCard ? ' is-source-card' : ''}${dragOver ? ' is-drag-over' : ''}`} ref={panel} data-composer-step={step?.id} role="region" aria-label={isSourceCard ? '素材快捷面板' : '画布创作面板'}
    style={offset ? { left: offset.left, top: offset.top, right: 'auto', bottom: 'auto' } : undefined}
    onPaste={handlePaste}
    onDragOver={event => { if (step && (event.dataTransfer.types.includes(CANVAS_REFERENCE_MIME) || event.dataTransfer.types.includes('Files'))) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragOver(true); } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
    onDrop={event => { event.preventDefault(); event.stopPropagation(); setDragOver(false); const nodeId = event.dataTransfer.getData(CANVAS_REFERENCE_MIME); if (nodeId) { const reference = canvasReference(graph, nodeId, availableSources); if (reference) addReference(reference.source, reference.node); else setError('只能引用已完成的图片。'); } else if (event.dataTransfer.files.length) void uploadFiles(event.dataTransfer.files); }}>
    <header onPointerDown={moveStart} onPointerMove={movePanel} onPointerUp={finishMove} onPointerCancel={finishMove} onLostPointerCapture={() => { drag.current = null; }}>
      <GripHorizontal size={15} /><strong>{step ? step.title : selected.title}</strong>
      {headerStatusText && <span className={`lab-composer-save-state${isSourceCard ? ` is-status-${selected.status}` : dirty && isArtifactOrigin ? ' is-branching' : ''}`}>{headerStatusText}</span>}
      <button type="button" title={collapsed ? '展开面板' : '收起面板'} aria-label={collapsed ? '展开面板' : '收起面板'} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
      <button type="button" title="关闭面板" aria-label="关闭面板" onClick={onClose}><X size={15} /></button>
    </header>
    {!collapsed && (step && draft ? <>
      {/* Artifact Context Strip: Version switcher (v1/v2/v3) + Adopt + Downstream quick actions */}
      {(isArtifactOrigin || siblingArtifacts.length > 0) && (
        <div className="lab-composer-artifact-bar">
          <div className="lab-composer-artifact-left">
            {isArtifactOrigin && selected.url && selected.mediaType === 'image' && (
              <button type="button" className="lab-composer-mini-thumb" onClick={onPreview} disabled={!onPreview} title="放大预览当前产物">
                <img src={generatedImagePreview(selected.url)} alt={selected.title} />
              </button>
            )}
            {siblingArtifacts.length > 0 && (
              <div className="lab-composer-versions" role="group" aria-label="产物版本切换">
                {siblingArtifacts.map((art, idx) => {
                  const isCurrent = art.id === selected.id;
                  const isAdopted = !!graph.plans?.some(plan => plan.adopted && plan.selectedArtifactId === art.id);
                  return (
                    <button
                      type="button"
                      key={art.id}
                      className={`lab-version-pill${isCurrent ? ' is-active' : ''}${isAdopted ? ' is-adopted' : ''}`}
                      title={`切换到 v${idx + 1}${isAdopted ? '（已采用）' : ''}${art.qualityCheck ? ` · 质检 ${Math.round(art.qualityCheck.score)}` : ''}`}
                      onClick={() => onSelectArtifact?.(art.id)}
                    >
                      {isAdopted && <Star size={9} fill="currentColor" />}
                      <span>v{idx + 1}</span>
                      {art.qualityCheck && <i className={`lab-version-qc is-${art.qualityCheck.status}`} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {isArtifactOrigin && (
            <div className="lab-composer-artifact-actions">
              {canAdopt && (
                <button
                  type="button"
                  className={sourceAdopted ? 'is-adopted' : ''}
                  disabled={busy || sourceAdopted}
                  title={sourceAdopted ? '已采用为主产物' : '采用此产物作为当前方案主结果'}
                  onClick={() => { if (selected.planId) void mutate({ op: 'adopt-artifact', planId: selected.planId, artifactId: selected.id }); }}
                >
                  <Check size={11} />{sourceAdopted ? '已采用' : '采用'}
                </button>
              )}
              {selected.mediaType === 'image' && selected.status === 'completed' && selected.sourceId && onImageQualityCheck && (
                <button type="button" disabled={imageChecking || (!selected.qualityCheck && busy)}
                  title={selected.qualityCheck ? '查看报告或重新质检' : '使用当前模型单独检查这张图片'}
                  onClick={() => selected.qualityCheck ? onDetails() : onImageQualityCheck(selected)}>
                  {imageChecking ? <LoaderCircle size={11} className="lab-spin" /> : <ShieldCheck size={11} />}
                  {imageChecking ? '质检中…' : selected.qualityCheck ? `质检 ${Math.round(selected.qualityCheck.score)} 分` : '图片质检'}
                </button>
              )}
              {onPreview && <button type="button" title="放大预览" onClick={onPreview}><Maximize2 size={11} />放大</button>}
            </div>
          )}
        </div>
      )}

      <small className="lab-composer-reference-hint">支持上传、粘贴或拖入图片，输入 @ 引用</small>
      {!!draft.referenceIds.length && <div className="lab-composer-references" aria-label="本次生成的输入参考素材">
        {draft.referenceIds.map((id, index) => {
          const source = availableSources.find(item => item.id === id);
          const url = source?.url;
          const isVideo = source?.mediaType === 'video' || /\.(?:mp4|mov|webm)(?:$|\?)/i.test(url || '');
          const title = source?.title || '素材不可用';
          const updateInfo = upstreamUpdates.get(id);
          const slotLabel = isVideo ? `视频 ${index + 1}` : `图 ${index + 1}`;
          return <div key={`ref:${id}`} className={updateInfo ? 'has-upstream-update' : undefined} title={updateInfo ? `${slotLabel} · 上游「${updateInfo.stepTitle}」已有新版 v${updateInfo.version}，点击同步` : `输入参考 · ${slotLabel} · ${title}`}>
            {url ? <button type="button" className="lab-composer-reference-preview" title={`放大查看 ${slotLabel} · ${title}`} aria-label={`放大查看 ${slotLabel} · ${title}`} aria-haspopup="dialog"
              onClick={() => onPreviewReference({ kind: isVideo ? 'video' : 'image', url, title })}>
              {isVideo ? <video src={url} poster={`${url}.jpg`} muted playsInline preload="metadata" /> : <img src={url} alt="" draggable={false} />}
            </button> : isVideo ? <Film size={19} /> : <Image size={19} />}
            {updateInfo ? (
              <button type="button" className="lab-ref-sync-badge" disabled={busy} title={`同步为上游新版 v${updateInfo.version}`} onClick={() => syncUpstreamReference(id)}>
                <RefreshCw size={9} />v{updateInfo.version}
              </button>
            ) : (
              <em className="lab-composer-ref-index">{slotLabel}</em>
            )}
            <span>{title}</span>
            <button type="button" disabled={uploading} aria-label={`移除 ${slotLabel} ${source?.title || id}`} onClick={() => update({ ...draft, referenceIds: draft.referenceIds.filter(value => value !== id) })}><X size={10} /></button>
          </div>;
        })}
      </div>}
      {!!upstreamInputs.length && <div className="lab-composer-upstream-strip" aria-label="画布上游文本依赖（不作为参考图发送）">
        <span className="lab-composer-upstream-label">上游节点（非参考图）：</span>
        {upstreamInputs.map(node => {
          const promotable = canvasReference(graph, node.id, availableSources);
          return <span key={`up:${node.id}`} className="lab-composer-upstream-pill" title={`画布上游依赖：${node.title}（不会作为参考图发送给生图模型）`}>
            <span>{node.title}</span>
            {promotable && <button type="button" disabled={busy} title="加入为本次生成的参考图" aria-label={`将 ${node.title} 加入参考图`} onClick={() => addReference(promotable.source, promotable.node)}><Plus size={10} /></button>}
          </span>;
        })}
      </div>}

      {/* Upstream update banner when an upstream step has a newer/adopted version */}
      {upstreamUpdates.size > 0 && (
        <div className="lab-composer-sync-banner" role="status">
          {[...upstreamUpdates.values()].map(info => (
            <div key={info.oldRefId} className="lab-composer-sync-row">
              <span>上游「{info.stepTitle}」已有{info.isAdopted ? '已采用' : '最新'}版本 <strong>v{info.version}</strong></span>
              <button type="button" disabled={busy} onClick={() => syncUpstreamReference(info.oldRefId)}><RefreshCw size={11} />同步新版</button>
            </div>
          ))}
        </div>
      )}

      {picker && <div className="lab-composer-reference-picker"><label><Search size={13} /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索当前创意里的参考图片" /></label><div>{pictures.filter(source => source.title.toLowerCase().includes(query.toLowerCase())).map(source => <button type="button" key={source.id} disabled={uploading || draft.referenceIds.includes(source.id)} onClick={() => addReference(source, graph.nodes.find(node => node.sourceId === source.id && node.mediaType === 'image' && node.status === 'completed'))}><img src={source.url} alt="" loading="lazy" /><span>{source.title}</span>{draft.referenceIds.includes(source.id) && <Check size={12} />}</button>)}{!pictures.length && <p>暂无可引用图片，可直接点击下方上传本地图片。</p>}</div><div className="lab-composer-picker-footer">{onUpload && <button type="button" disabled={uploading} onClick={() => file.current?.click()}><Upload size={12} />{uploading ? '上传中…' : '上传本地图片'}</button>}<button type="button" className="lab-composer-picker-close" onClick={() => setPicker(false)}>关闭</button></div></div>}

      {/* Diagnostic / QC Repair Strip right above the Prompt box */}
      {(hasFailureDiagnostic || hasQcDiagnostic) && (
        <div className={`lab-composer-diagnostic ${hasFailureDiagnostic || selected.qualityCheck?.status === 'fail' ? 'is-fail' : 'is-warn'}`} role="status">
          <div className="lab-composer-diagnostic-head">
            {hasFailureDiagnostic || selected.qualityCheck?.status === 'fail' ? <XCircle size={13} /> : <AlertTriangle size={13} />}
            <strong>{hasFailureDiagnostic ? `上次生成失败 · ${failureDiagnostic!.title}${retryUsed > 0 ? `（已原地重试 ${Math.min(retryUsed, MAX_IN_PLACE_RETRIES)}/${MAX_IN_PLACE_RETRIES} 次）` : ''}` : `VLM 质检 ${Math.round(selected.qualityCheck!.score)} 分 · 建议修正`}</strong>
          </div>
          {hasFailureDiagnostic ? (
            <>
              <p>{failureDiagnostic!.explanation}</p>
              <p><strong>排查建议：</strong>{failureDiagnostic!.suggestion}</p>
              {failureDiagnostic!.raw && failureDiagnostic!.raw !== failureDiagnostic!.explanation && (
                <p style={{ opacity: 0.72, fontSize: '0.82em', marginTop: 2 }}>原始报错：{failureDiagnostic!.raw}</p>
              )}
            </>
          ) : (
            <p>{selected.qualityCheck!.issues.join('；') || selected.qualityCheck!.summary}</p>
          )}
          {hasQcDiagnostic && (
            <div className="lab-composer-diagnostic-actions">
              {(selected.qualityCheck!.suggestion || selected.qualityCheck!.issues.length > 0) && (
                <button type="button" disabled={busy} onClick={applyDiagnosticSuggestion}><Sparkles size={11} />按建议微调 Prompt</button>
              )}
              {onRepairQualityCheck && (
                <button type="button" disabled={busy} onClick={() => onRepairQualityCheck(selected)}>交给 Agent 定向修复</button>
              )}
            </div>
          )}
        </div>
      )}

      <textarea ref={input} className="lab-composer-prompt" aria-label="当前步骤的创作要求" rows={4} maxLength={16000} value={draft.prompt} placeholder="描述你想生成的画面内容，输入 @ 引用素材，或直接粘贴图片…" onChange={event => update({ ...draft, prompt: event.target.value })} onKeyDown={event => {
        if (event.key === '@' && !event.nativeEvent.isComposing) { event.preventDefault(); setPicker(true); setQuery(''); }
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !busy && !uploading) { event.preventDefault(); void save(true); }
      }} />
      {conflict && <p className="lab-composer-conflict">步骤已在其他位置更新，当前修改仍保留。<button type="button" onClick={reset}>读取最新版本</button></p>}
      {error && <p className="lab-composer-error" role="alert">{error}</p>}
      <div className="lab-composer-options"><label><span>模型</span><select disabled={uploading} aria-label="创作模型" value={draft.model} onChange={event => {
        if (!event.target.value) { update({ ...draft, model: '' }); return; }
        const nextModel = models.find(item => item.id === event.target.value); if (!nextModel) return;
        const next = { ...draft.parameters };
        if (nextModel.kind === 'video') { delete next.size; delete next.quality; next.duration = nextModel.tool === 'generate_video' ? 10 : 6; next.resolution = nextModel.tool === 'generate_video' ? '720p' : MINIMAX_DEFAULT_RESOLUTION; }
        update({ ...draft, model: nextModel.id, parameters: next });
      }}><option value="">按路线选择</option>{draft.model && !choices.some(item => item.id === draft.model) && <option value={draft.model}>{draft.model}</option>}{choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label><span>比例</span><select aria-label="生成比例" disabled={uploading} value={String(parameters.aspectRatio || '')} onChange={event => setParameter('aspectRatio', event.target.value || undefined)}><option value="">自动</option>{parameters.aspectRatio && !ratios.includes(String(parameters.aspectRatio)) && <option value={String(parameters.aspectRatio)}>{String(parameters.aspectRatio)}</option>}{ratios.map(ratio => <option key={ratio} value={ratio}>{ratio}</option>)}</select></label>
        {actualKind === 'image' && <label><span>质量</span><select aria-label="图片质量" disabled={uploading} value={String(parameters.quality || 'auto')} onChange={event => setParameter('quality', event.target.value)}>{['auto', 'low', 'medium', 'high', 'xhigh', 'max'].map(value => <option value={value} key={value}>{{ auto: '自动', low: '低', medium: '中', high: '高', xhigh: '更高', max: '最高' }[value]}</option>)}</select></label>}
        {actualKind === 'video' && <>
          <label><span>时长</span><select aria-label="视频时长" disabled={uploading} value={parseCanvasDuration(parameters.duration) ?? (isOmni ? 10 : 6)} onChange={event => setParameter('duration', Number(event.target.value))}>{[...new Set([...(isOmni ? [8, 10] : [5, 6, 8, 10, 15]), parseCanvasDuration(parameters.duration) ?? (isOmni ? 10 : 6)])].sort((a, b) => a - b).map(value => <option value={value} key={value}>{value} 秒</option>)}</select></label>
          <label><span>清晰度</span><select aria-label="视频清晰度" disabled={uploading} value={videoResolution} onChange={event => setParameter('resolution', event.target.value)}>
            {!videoResolution && <option value="" disabled hidden>重新选择清晰度</option>}
            {videoResolutions.map(value => <option value={value} key={value}>{value}</option>)}
          </select></label>
        </>}
      </div>
      <footer>
        <span>{uploading ? '正在上传参考图…' : draft.prompt.length > 10000 ? `${draft.prompt.length} / 12000 字` : '输入 @ 可快速引用素材'}</span>
        {dirty && !isArtifactOrigin && <button type="button" disabled={busy || uploading || conflict} onClick={() => void save()}><Save size={13} />仅保存</button>}
        {dirty && isArtifactOrigin && <button type="button" disabled={uploading} onClick={reset}>还原 v{currentVersionNumber}</button>}
        <button type="button" className="lab-composer-generate" disabled={busy || awaitingImage || uploading || conflict || !draft.prompt.trim()} onClick={() => void save(true)}>{busy ? <LoaderCircle size={14} className="lab-spin" /> : <Sparkles size={14} />}<span>{primaryActionLabel}</span>{!busy && <span className="lab-btn-hint" aria-hidden="true">⌘↵</span>}</button>
      </footer>
      <input type="file" ref={file} multiple hidden style={{ display: 'none' }} accept="image/jpeg,image/png,image/webp" onChange={event => { const selectedFiles = event.target.files ? Array.from(event.target.files) : []; event.target.value = ''; if (selectedFiles.length) void uploadFiles(selectedFiles); }} />
    </> : (!selected.url && selected.mediaType !== 'image' && selected.mediaType !== 'video') ? (
      <div className="lab-composer-text-viewer">
        <div className="lab-composer-text-body">
          {sourcePrompt || '暂无文本内容'}
        </div>
      </div>
    ) : <div className="lab-composer-source">
      <div className="lab-composer-source-hero">
        {selected.url && selected.mediaType === 'image' ? (
          <button type="button" className="lab-composer-source-thumb" onClick={onPreview} disabled={!onPreview} title="放大预览原图" aria-label="放大预览原图">
            <img src={selected.url} alt={selected.title} />
            {onPreview && <span className="lab-composer-source-thumb-zoom" aria-hidden="true"><Maximize2 size={12} /></span>}
          </button>
        ) : (
          <div className="lab-composer-source-thumb is-icon" aria-hidden="true">{selected.mediaType === 'video' ? <Film size={24} /> : <Image size={24} />}</div>
        )}
        <div className="lab-composer-source-meta">
          <p className="lab-composer-source-prompt" title={sourcePrompt || undefined}>
            {sourcePrompt || '双击画布中的参考图可随时放大预览；可直接以此素材发起创作或替换为本地新图。'}
          </p>
        </div>
      </div>
      {error && <p className="lab-composer-error" role="alert" style={{ margin: 0 }}>{error}</p>}
      <nav className="lab-composer-source-actions" aria-label="素材操作">
        <button type="button" className="lab-primary" disabled={!canContinueImage} onClick={() => onNext(selected.id, 'image')}><Image size={14} />继续创作图片</button>
        <button type="button" disabled={!canMakeVideo} title={canMakeVideo ? '基于当前画面制作视频' : '当前未配置视频生成模型'} onClick={() => onNext(selected.id, 'video')}><Film size={14} />制作视频</button>
        {selected.kind === 'asset' && onReplaceAsset && (
          <button type="button" disabled={busy} title="上传本地新图替换此参考素材，并通知受影响的下游步骤" onClick={() => replaceFile.current?.click()}><Upload size={13} />替换新图</button>
        )}
        {onPreview && <button type="button" onClick={onPreview}><Maximize2 size={14} />放大预览</button>}
        <button type="button" onClick={onDetails}><MoreHorizontal size={14} />详情</button>
      </nav>
      <input type="file" ref={replaceFile} hidden style={{ display: 'none' }} accept="image/jpeg,image/png,image/webp" onChange={event => { const selectedFile = event.target.files?.[0]; event.target.value = ''; if (selectedFile) void replaceCurrentAsset(selectedFile); }} />
    </div>)}
  </div>;
}
