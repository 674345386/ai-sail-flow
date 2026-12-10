import { useMemo, type CSSProperties } from 'react';
import { ArrowRight, Check, ChevronLeft, FileText, Film, GitBranch, Image, LoaderCircle, Maximize2, Play, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import type { WorkbenchSource } from './ExperimentPlans';
import { classifyStepCraft, CRAFT_STYLES, craftFilterLabel, graphHasVideoContext, type BracketCraftKind, type BracketNodeData } from './experiment-bracket';
import './experiment-dual-views.css';

export type DualStepInput = {
  id: string;
  title: string;
  url?: string;
  mediaType?: 'image' | 'video' | 'text';
  inputKind: 'reference' | 'upstream';
  originLabel: string;
};

export type DualStepSummary = {
  step: ExperimentNode;
  index: number;
  craftKind: BracketCraftKind;
  craftLabel: string;
  accent: string;
  soft: string;
  modelLabel: string;
  artifacts: ExperimentNode[];
  inputs: DualStepInput[];
};

function resolveInputOriginLabel(
  node: ExperimentNode | undefined,
  title: string,
  inputKind: 'reference' | 'upstream',
  graph: ExperimentGraph,
): string {
  if (node?.runId) {
    const producerModel = graph.runs?.find(run => run.id === node.runId)?.method.title;
    if (producerModel) return `来自 ${producerModel}`;
  }
  if (inputKind === 'reference') {
    return /\d+\.\d+\s*秒/.test(title) ? '原片抽帧参考图' : '参考素材';
  }
  return '上游输入';
}

function collectMethodInputs(
  referenceIds: string[],
  inputNodeIds: string[],
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
): DualStepInput[] {
  const result: DualStepInput[] = [];
  const seen = new Set<string>();
  const add = (entry: DualStepInput, dedupKey: string) => {
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    result.push(entry);
  };

  for (const sourceId of referenceIds) {
    const node = graph.nodes.find(item => item.sourceId === sourceId);
    const source = sources.find(item => item.id === sourceId);
    const title = node?.title || source?.title || '参考素材不可用';
    const id = node?.id || sourceId;
    add({
      id,
      title,
      url: node?.url || source?.url,
      mediaType: node?.mediaType || source?.mediaType,
      inputKind: 'reference',
      originLabel: resolveInputOriginLabel(node, title, 'reference', graph),
    }, node?.sourceId || sourceId);
  }

  for (const nodeId of inputNodeIds) {
    const node = graph.nodes.find(item => item.id === nodeId);
    if (!node) continue;
    const isMedia = node.mediaType === 'image' || node.mediaType === 'video';
    // Match turn-canvas rule: if explicit referenceIds exist, skip non-referenced media nodes to avoid noise;
    // when referenceIds is empty (e.g. compose/animatic/programmatic steps), keep upstream media inputs visible.
    if (isMedia && referenceIds.length > 0) continue;
    const source = node.sourceId ? sources.find(item => item.id === node.sourceId) : undefined;
    const title = node.title || source?.title || nodeId.slice(0, 12);
    add({
      id: node.id,
      title,
      url: node.url || source?.url,
      mediaType: node.mediaType || source?.mediaType,
      inputKind: 'upstream',
      originLabel: resolveInputOriginLabel(node, title, 'upstream', graph),
    }, node.sourceId || node.id);
  }

  return result;
}

export function summarizeExperimentSteps(graph: ExperimentGraph, sources: WorkbenchSource[], hasVideoContext?: boolean): DualStepSummary[] {
  const videoContext = hasVideoContext ?? graphHasVideoContext(graph);
  const steps = graph.nodes.filter(node => node.kind === 'step');
  return steps.map((step, index) => {
    const method = activeExperimentMethod(step);
    const artifacts = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
    const classified = classifyStepCraft({
      tool: typeof method?.parameters?.tool === 'string' ? method.parameters.tool : undefined,
      model: method?.model,
      mediaType: step.mediaType || artifacts[0]?.mediaType,
      title: step.title,
      method: method?.title || step.method,
      hasVideoContext: videoContext,
    });
    const inputNodeIds = method?.inputs.length ? method.inputs : step.inputs;
    const inputs = collectMethodInputs(method?.referenceIds || [], inputNodeIds, graph, sources);
    return {
      step,
      index,
      craftKind: classified.style.kind,
      craftLabel: classified.label,
      accent: classified.style.solid.bg,
      soft: classified.style.pending.pillBg,
      modelLabel: method?.model || step.method || '待定模型',
      artifacts,
      inputs,
    };
  });
}

function SplitInputList({
  inputs,
  onPreview,
  onOpenEditor,
  emptyText,
}: {
  inputs: DualStepInput[];
  onPreview: (nodeId: string) => void;
  onOpenEditor: (nodeId: string) => void;
  emptyText: string;
}) {
  if (!inputs.length) {
    return <div className="lab-focus-empty-slot" style={{ padding: '12px 10px' }}>{emptyText}</div>;
  }
  return (
    <div className="lab-split-input-list">
      {inputs.map(inp => (
        <button
          type="button"
          key={`${inp.inputKind}:${inp.id}`}
          className="lab-split-input-row"
          title={`${inp.title} · ${inp.originLabel}`}
          onClick={() => inp.url ? onPreview(inp.id) : onOpenEditor(inp.id)}
        >
          {inp.url && inp.mediaType === 'image' ? (
            <img src={inp.url} alt="" className="lab-split-input-thumb" />
          ) : (
            <span className="lab-split-input-thumb">
              {inp.mediaType === 'video' ? <Film size={13} /> : inp.mediaType === 'image' ? <Image size={13} /> : <FileText size={13} />}
            </span>
          )}
          <span className="lab-split-input-meta">
            <strong>{inp.title}</strong>
            <small>{inp.originLabel}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/* ==================== Split Right Dynamic Workbench ==================== */
export function ExperimentSplitWorkbench({
  graph,
  sources,
  selection,
  busy,
  hasVideoContext,
  onSelectStep,
  onExecuteStep,
  onBranchMethod,
  onAdoptArtifact,
  onOpenEditor,
  onOpenRoutes,
  onPreview,
  onQualityCheck,
  onProposeFromNode,
}: {
  graph: ExperimentGraph;
  sources: WorkbenchSource[];
  selection: BracketNodeData | null;
  busy: boolean;
  hasVideoContext?: boolean;
  onSelectStep: (stepId: string) => void;
  onExecuteStep: (stepId: string) => void;
  onBranchMethod: (stepId: string) => void;
  onAdoptArtifact: (planId: string, artifactId: string) => void;
  onOpenEditor: (nodeId: string) => void;
  onOpenRoutes: () => void;
  onPreview: (nodeId: string) => void;
  onQualityCheck: (node: ExperimentNode) => void;
  onProposeFromNode: (nodeId: string) => void;
}) {
  const videoContext = hasVideoContext ?? graphHasVideoContext(graph);
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources, videoContext), [graph, sources, videoContext]);
  const stage = selection?.stage || 'proposal';

  if (stage === 'output' && selection?.canonicalNodeId) {
    const artifact = graph.nodes.find(n => n.id === selection.canonicalNodeId && n.kind === 'artifact');
    const ownerStep = summaries.find(s => s.step.id === selection.stepId);
    const hasMedia = !!artifact?.url && (artifact.mediaType === 'image' || artifact.mediaType === 'video');
    const adopted = !!(artifact && graph.plans?.some(p => p.adopted && p.selectedArtifactId === artifact.id));
    const sourceRun = artifact?.runId ? graph.runs?.find(r => r.id === artifact.runId) : undefined;
    const artifactInputs = sourceRun
      ? collectMethodInputs(sourceRun.method.referenceIds, sourceRun.method.inputs, graph, sources)
      : ownerStep?.inputs || [];

    return (
      <section className="lab-split-workbench" aria-label="产物审片台">
        <div className="lab-dual-tree-head">
          <span>产物审片台 · {artifact?.title || selection.title}</span>
          {ownerStep && (
            <button type="button" className="lab-dual-btn" style={{ padding: '2px 8px' }} onClick={() => onSelectStep(ownerStep.step.id)}>
              回到步骤
            </button>
          )}
        </div>
        <div className="lab-split-body">
          {hasMedia && artifact ? (
            <>
              <div className="lab-split-preview-box">
                {artifact.mediaType === 'video'
                  ? <video src={artifact.url} controls playsInline preload="metadata" />
                  : <img src={artifact.url} alt={artifact.title} />}
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button type="button" className="lab-dual-btn" onClick={() => onPreview(artifact.id)}><Maximize2 size={12} />放大审片</button>
                {artifact.planId && artifact.status === 'completed' && (
                  <button type="button" className="lab-dual-btn is-primary" disabled={busy || adopted} onClick={() => onAdoptArtifact(artifact.planId!, artifact.id)}>
                    <Check size={12} />{adopted ? '已采用此产物' : '采用此产物'}
                  </button>
                )}
                {artifact.status === 'completed' && (
                  <>
                    <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onQualityCheck(artifact)}><ShieldCheck size={12} />{artifact.mediaType === 'video' ? 'VLM 抽帧质检' : 'VLM 画面质检'}</button>
                    <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onProposeFromNode(artifact.id)}><Sparkles size={12} />延续提案</button>
                  </>
                )}
              </div>
              {sourceRun?.method.model && (
                <div className="lab-focus-card-label">
                  <span>产出模型</span>
                  <span>{sourceRun.method.model}</span>
                </div>
              )}
              <div className="lab-focus-card">
                <div className="lab-focus-card-label">
                  <span>本产物使用的输入</span>
                  <span>{artifactInputs.length}</span>
                </div>
                <SplitInputList
                  inputs={artifactInputs}
                  onPreview={onPreview}
                  onOpenEditor={onOpenEditor}
                  emptyText="本次执行无外部参考素材（纯文本生成）"
                />
              </div>
              {artifact.qualityCheck && (
                <div className="lab-focus-card">
                  <div className="lab-focus-card-label"><span>VLM 质检评分</span><strong>{Math.round(artifact.qualityCheck.score)} / 100</strong></div>
                  <p style={{ margin: 0, fontSize: '12px' }}>{artifact.qualityCheck.summary}</p>
                </div>
              )}
            </>
          ) : (
            <div className="lab-focus-empty-slot">
              该产物尚未生成。<br />
              {ownerStep && (
                <button type="button" className="lab-dual-btn is-primary" style={{ marginTop: '10px' }} disabled={busy} onClick={() => onExecuteStep(ownerStep.step.id)}>
                  <Play size={12} fill="currentColor" />立即执行「{ownerStep.step.title}」
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (stage === 'execution') {
    const stepSummary = summaries.find(s => s.step.id === (selection?.stepId || selection?.canonicalNodeId)) || summaries[0];
    if (stepSummary) {
      const method = activeExperimentMethod(stepSummary.step);
      return (
        <section className="lab-split-workbench" aria-label="单步工作台">
          <div className="lab-dual-tree-head">
            <span>单步工作台 · STEP {String(stepSummary.index + 1).padStart(2, '0')}</span>
            <span className="lab-dual-craft-pill" style={{ '--dual-accent': stepSummary.accent, '--dual-soft': stepSummary.soft } as CSSProperties}>
              {stepSummary.craftLabel}
            </span>
          </div>
          <div className="lab-split-body">
            <div className="lab-focus-card is-center" style={{ '--dual-accent': stepSummary.accent, '--dual-soft': stepSummary.soft } as CSSProperties}>
              <div className="lab-focus-card-label">
                <span>{stepSummary.modelLabel}</span>
                <span>{experimentStatusLabels[stepSummary.step.status]}</span>
              </div>
              <strong style={{ fontSize: '13.5px' }}>{stepSummary.step.title}</strong>
              <div className="lab-focus-prompt">
                {method?.prompt || stepSummary.step.prompt || stepSummary.step.description || '尚未填写步骤提示词。'}
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button type="button" className="lab-dual-btn is-primary" disabled={busy || stepSummary.step.status === 'running'} onClick={() => onExecuteStep(stepSummary.step.id)}>
                  <Play size={12} fill="currentColor" />执行此步骤
                </button>
                <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onOpenEditor(stepSummary.step.id)}>
                  <SlidersHorizontal size={12} />编辑参数
                </button>
                <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onBranchMethod(stepSummary.step.id)}>
                  <GitBranch size={12} />备选方法
                </button>
              </div>
            </div>

            <div className="lab-focus-card">
              <div className="lab-focus-card-label">
                <span>本步输入（参考素材 / 上游）</span>
                <span>{stepSummary.inputs.length}</span>
              </div>
              <SplitInputList
                inputs={stepSummary.inputs}
                onPreview={onPreview}
                onOpenEditor={onOpenEditor}
                emptyText="流程起点或纯文本生成，无上游参考素材"
              />
            </div>

            <div className="lab-focus-card-label"><span>该步骤产物 ({stepSummary.artifacts.length})</span></div>
            <div className="lab-split-grid">
              {stepSummary.artifacts.length ? stepSummary.artifacts.map((art, idx) => (
                <button
                  type="button"
                  key={art.id}
                  className="lab-split-mini-card"
                  style={{ '--dual-accent': stepSummary.accent } as CSSProperties}
                  onClick={() => art.url ? onPreview(art.id) : onOpenEditor(art.id)}
                >
                  {art.url ? (
                    <div className="lab-focus-media" style={{ pointerEvents: 'none' }}>
                      {art.mediaType === 'video' ? <video src={art.url} muted preload="metadata" /> : <img src={art.url} alt={art.title} />}
                    </div>
                  ) : (
                    <div className="lab-focus-empty-slot" style={{ padding: '12px 6px' }}>{experimentStatusLabels[art.status]}</div>
                  )}
                  <strong style={{ fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>V{idx + 1} · {art.title}</strong>
                </button>
              )) : <div className="lab-focus-empty-slot" style={{ gridColumn: '1 / -1' }}>暂无产出，点击上方执行按钮生成。</div>}
            </div>
          </div>
        </section>
      );
    }
  }

  // Default: Route / Prompt Storyboard Overview
  return (
    <section className="lab-split-workbench" aria-label="路线总览">
      <div className="lab-dual-tree-head">
        <span>{videoContext ? '全片故事板总览' : '创作步骤总览'}（{summaries.length} 步）</span>
        <button type="button" className="lab-dual-btn" style={{ padding: '2px 8px' }} onClick={onOpenRoutes}>查看全部提案</button>
      </div>
      <div className="lab-split-body">
        <div className={`lab-split-overview-grid${summaries.length === 1 ? ' is-single' : ''}`}>
          {summaries.map(item => {
            const firstMedia = item.artifacts.find(a => a.url);
            const isRunning = item.step.status === 'running' || (graph.runs || []).some(r => r.stepId === item.step.id && r.status === 'running');
            const isCompleted = item.step.status === 'completed' || !!firstMedia?.url;
            const isFailed = !isRunning && item.step.status === 'failed';
            const statusClass = isRunning ? 'is-running' : isFailed ? 'is-failed' : isCompleted ? 'is-completed' : 'is-planned';
            return (
              <div
                role="button"
                tabIndex={0}
                key={item.step.id}
                className={`lab-step-overview-card ${statusClass}`}
                style={{ '--dual-accent': item.accent, '--dual-soft': item.soft } as CSSProperties}
                onClick={() => onSelectStep(item.step.id)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectStep(item.step.id);
                  }
                }}
              >
                <div className="lab-step-overview-head">
                  <span className="lab-step-code-badge">
                    <span className="lab-step-status-dot" aria-hidden="true" />
                    STEP {String(item.index + 1).padStart(2, '0')}
                  </span>
                  <span className="lab-dual-craft-pill">{item.craftLabel}</span>
                </div>

                <div className="lab-step-overview-stage">
                  {firstMedia?.url ? (
                    <>
                      <div className="lab-step-overview-media">
                        {firstMedia.mediaType === 'video'
                          ? <video src={firstMedia.url} muted preload="metadata" playsInline />
                          : <img src={firstMedia.url} alt={firstMedia.title} />}
                      </div>
                      {item.artifacts.length > 0 && (
                        <span className="lab-step-version-tag">
                          {item.artifacts.length > 1 ? `${item.artifacts.length} 版产物` : 'V1'}
                        </span>
                      )}
                      <button
                        type="button"
                        className="lab-step-quick-preview"
                        title="放大预览产物"
                        aria-label={`放大预览 ${item.step.title}`}
                        onClick={event => {
                          event.stopPropagation();
                          onPreview(firstMedia.id);
                        }}
                      >
                        <Maximize2 size={12} />
                      </button>
                    </>
                  ) : isRunning ? (
                    <div className="lab-step-running-stage">
                      <div className="lab-step-running-orb">
                        <LoaderCircle size={18} className="lab-step-spin" />
                      </div>
                      <div className="lab-step-running-text">
                        <strong>正在生成中…</strong>
                        <span>{item.modelLabel}</span>
                      </div>
                      <div className="lab-step-running-bar"><span /></div>
                    </div>
                  ) : (
                    <div className="lab-step-empty-stage">
                      <span className="lab-step-empty-icon">
                        {item.craftKind === 'video' ? <Film size={16} /> : item.craftKind === 'keyframe' ? <Image size={16} /> : <Sparkles size={16} />}
                      </span>
                      <span>{experimentStatusLabels[item.step.status]}</span>
                    </div>
                  )}
                </div>

                <div className="lab-step-overview-body">
                  <h4 className="lab-step-overview-title" title={item.step.title}>{item.step.title}</h4>
                  <div className="lab-step-overview-meta">
                    <span className="lab-step-model-tag" title={item.modelLabel}>{item.modelLabel}</span>
                    <span className="lab-step-meta-right">
                      <span className={`lab-step-status-text ${statusClass}`}>
                        {isRunning ? '执行中' : experimentStatusLabels[item.step.status]}
                      </span>
                      <ArrowRight size={12} className="lab-step-arrow" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ==================== Left Collapsible Tree Filter Drawer ==================== */
export function ExperimentTreeFilterDrawer({
  graph,
  sources,
  open,
  craftFilter,
  stepFilterId,
  hasVideoContext,
  onToggleOpen,
  onCraftFilter,
  onStepFilter,
}: {
  graph: ExperimentGraph;
  sources: WorkbenchSource[];
  open: boolean;
  craftFilter: BracketCraftKind | 'all';
  stepFilterId: string;
  hasVideoContext?: boolean;
  onToggleOpen: () => void;
  onCraftFilter: (craft: BracketCraftKind | 'all') => void;
  onStepFilter: (stepId: string) => void;
}) {
  const videoContext = hasVideoContext ?? graphHasVideoContext(graph);
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources, videoContext), [graph, sources, videoContext]);
  const filterItems = useMemo(() => {
    const counts = new Map<BracketCraftKind, number>();
    for (const item of summaries) counts.set(item.craftKind, (counts.get(item.craftKind) || 0) + 1);
    const presentKinds = (['keyframe', 'video', 'programmatic', 'compose', 'general'] as const).filter(kind => (counts.get(kind) || 0) > 0);
    if (presentKinds.length <= 1) return [];
    return [
      { id: 'all' as const, label: `全部 (${summaries.length})`, color: undefined },
      ...presentKinds.map(kind => ({
        id: kind,
        label: `${craftFilterLabel(kind, videoContext)} (${counts.get(kind)})`,
        color: CRAFT_STYLES[kind].solid.bg,
      })),
    ];
  }, [summaries, videoContext]);

  return (
    <aside className={`lab-dual-tree${open ? '' : ' is-collapsed'}`} aria-label="步骤筛选抽屉">
      <div className="lab-dual-tree-head">
        <span>{videoContext ? '演进树筛选' : '步骤演进'} <small>({summaries.length})</small></span>
        <button type="button" className="lab-dual-btn" style={{ padding: '2px 6px' }} onClick={onToggleOpen} title="收起抽屉">
          <ChevronLeft size={13} />
        </button>
      </div>
      {filterItems.length > 0 && (
        <div className="lab-filter-chips" role="group" aria-label="按类型筛选轮次">
          {filterItems.map(item => (
            <button
              type="button"
              key={item.id}
              className="lab-filter-chip"
              aria-pressed={craftFilter === item.id && !stepFilterId}
              onClick={() => { onStepFilter(''); onCraftFilter(item.id); }}
            >
              {item.color && <span className="lab-filter-dot" style={{ background: item.color }} />}
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div className="lab-dual-tree-scroll">
        {summaries.map(item => {
          const dimmed = (craftFilter !== 'all' && item.craftKind !== craftFilter) || (!!stepFilterId && stepFilterId !== item.step.id);
          const active = stepFilterId === item.step.id;
          return (
            <button
              type="button"
              key={item.step.id}
              className={`lab-dual-step-item${active ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}`}
              style={{ marginLeft: 0, '--dual-accent': item.accent, '--dual-soft': item.soft } as CSSProperties}
              onClick={() => onStepFilter(active ? '' : item.step.id)}
            >
              <div className="lab-dual-step-top">
                <span className="lab-dual-step-code">STEP {String(item.index + 1).padStart(2, '0')}</span>
                <span className="lab-dual-craft-pill">{item.craftLabel}</span>
              </div>
              <div className="lab-dual-step-title" title={item.step.title}>{item.step.title}</div>
              <div className="lab-dual-step-sub">
                <span>{item.modelLabel}</span>
                <span>{experimentStatusLabels[item.step.status]}</span>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
