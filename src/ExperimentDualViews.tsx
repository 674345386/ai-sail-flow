import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Check, ChevronLeft, ChevronRight, Film, GitBranch, Image, Maximize2, Play, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { Project } from '../shared/domain';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { activeExperimentProposal } from '../shared/experiment-planning';
import type { WorkbenchSource } from './ExperimentPlans';
import { classifyStepCraft, CRAFT_STYLES, type BracketCraftKind, type BracketNodeData } from './experiment-bracket';
import './experiment-dual-views.css';

export type DualStepSummary = {
  step: ExperimentNode;
  index: number;
  craftKind: BracketCraftKind;
  craftLabel: string;
  accent: string;
  soft: string;
  modelLabel: string;
  artifacts: ExperimentNode[];
  inputs: { id: string; title: string; url?: string; mediaType?: 'image' | 'video' | 'text' }[];
};

export function summarizeExperimentSteps(graph: ExperimentGraph, sources: WorkbenchSource[]): DualStepSummary[] {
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
    });
    const inputIds = [...new Set([...(method?.referenceIds || []), ...step.inputs])];
    const inputs = inputIds.map(id => {
      const source = sources.find(item => item.id === id);
      const node = graph.nodes.find(item => item.id === id || item.sourceId === id);
      return {
        id: node?.id || id,
        title: source?.title || node?.title || id.slice(0, 12),
        url: source?.url || node?.url,
        mediaType: source?.mediaType || node?.mediaType,
      };
    });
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

/* ==================== Scheme 1: Vertical Craft Tree + Focused Single-Step Canvas ==================== */
export function ExperimentFocusView({
  graph,
  project,
  sources,
  selectedId,
  busy,
  onSelectStep,
  onExecuteStep,
  onBranchMethod,
  onAdoptArtifact,
  onOpenEditor,
  onOpenRoutes,
  onPreview,
}: {
  graph: ExperimentGraph;
  project: Project;
  sources: WorkbenchSource[];
  selectedId?: string;
  busy: boolean;
  onSelectStep: (stepId: string) => void;
  onExecuteStep: (stepId: string) => void;
  onBranchMethod: (stepId: string) => void;
  onAdoptArtifact: (planId: string, artifactId: string) => void;
  onOpenEditor: (nodeId: string) => void;
  onOpenRoutes: () => void;
  onPreview: (nodeId: string) => void;
}) {
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources), [graph, sources]);
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [focusedStepId, setFocusedStepId] = useState<string>('');
  const proposal = activeExperimentProposal(graph);
  const selectedRoute = proposal?.routes.find(r => proposal.selectedRouteIds.includes(r.id)) || proposal?.routes[0];

  useEffect(() => {
    if (selectedId) {
      const matched = summaries.find(item => item.step.id === selectedId || item.artifacts.some(a => a.id === selectedId));
      if (matched) { setFocusedStepId(matched.step.id); return; }
    }
    if (!summaries.some(item => item.step.id === focusedStepId) && summaries[0]) {
      setFocusedStepId(summaries[0].step.id);
    }
  }, [selectedId, summaries, focusedStepId]);

  const current = summaries.find(item => item.step.id === focusedStepId) || summaries[0];
  const completedCount = summaries.filter(item => item.step.status === 'completed' || item.artifacts.some(a => a.status === 'completed')).length;
  const planAdoptedId = current?.step.planId ? graph.plans?.find(p => p.id === current.step.planId)?.selectedArtifactId : undefined;
  const currentMethod = current ? activeExperimentMethod(current.step) : undefined;

  return (
    <div className="lab-dual-shell">
      <aside className={`lab-dual-tree${treeCollapsed ? ' is-collapsed' : ''}`} aria-label="纵向工艺演进树">
        <div className="lab-dual-tree-head">
          <span>演进树大纲</span>
          <small>{summaries.length} 步 · {completedCount} 已完成</small>
          <button type="button" className="lab-dual-btn" style={{ padding: '2px 6px' }} title="收起演进树" onClick={() => setTreeCollapsed(true)}>
            <ChevronLeft size={13} />
          </button>
        </div>
        <div className="lab-dual-tree-scroll">
          <button type="button" className="lab-dual-root-card" onClick={onOpenRoutes} title="查看路线提案">
            <small>01 USER PROMPT</small>
            <strong>{proposal?.brief.goal || proposal?.brief.originalPrompt || graph.title || project.title}</strong>
          </button>
          {selectedRoute && (
            <button type="button" className="lab-dual-route-card" onClick={onOpenRoutes}>
              <small>02 ROUTE · {selectedRoute.recommended ? '推荐' : '已选'}</small>
              <strong>{selectedRoute.title}</strong>
            </button>
          )}
          {summaries.map(item => {
            const active = current?.step.id === item.step.id;
            const style = { '--dual-accent': item.accent, '--dual-soft': item.soft } as CSSProperties;
            return (
              <button
                type="button"
                key={item.step.id}
                className={`lab-dual-step-item${active ? ' is-active' : ''}`}
                style={style}
                onClick={() => { setFocusedStepId(item.step.id); onSelectStep(item.step.id); }}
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

      <section className="lab-focus-pane" aria-label="单步聚焦画布">
        <div className="lab-focus-bar">
          <div className="lab-focus-bar-left">
            {treeCollapsed && (
              <button type="button" className="lab-dual-btn" onClick={() => setTreeCollapsed(false)}>
                <ChevronRight size={13} />演进树
              </button>
            )}
            {current && (
              <>
                <span className="lab-dual-craft-pill" style={{ '--dual-accent': current.accent, '--dual-soft': current.soft } as CSSProperties}>
                  STEP {String(current.index + 1).padStart(2, '0')} · {current.craftLabel}
                </span>
                <strong title={current.step.title}>{current.step.title}</strong>
                <span className={`lab-status lab-status-${current.step.status}`}>{experimentStatusLabels[current.step.status]}</span>
              </>
            )}
          </div>
          {current && (
            <div className="lab-focus-bar-actions">
              <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onOpenEditor(current.step.id)}>
                <SlidersHorizontal size={13} />编辑参数
              </button>
              <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onBranchMethod(current.step.id)}>
                <GitBranch size={13} />备选方法
              </button>
              <button type="button" className="lab-dual-btn is-primary" disabled={busy || current.step.status === 'running'} onClick={() => onExecuteStep(current.step.id)}>
                <Play size={12} fill="currentColor" />执行当前步骤
              </button>
            </div>
          )}
        </div>

        <div className="lab-focus-stage">
          {current ? (
            <div className="lab-focus-flow">
              <div className="lab-focus-card">
                <div className="lab-focus-card-label"><span>上游输入</span><span>{current.inputs.length}</span></div>
                {current.inputs.length ? current.inputs.map(inp => (
                  <button
                    type="button"
                    key={inp.id}
                    className="lab-focus-input-row"
                    onClick={() => inp.url ? onPreview(inp.id) : onOpenEditor(inp.id)}
                  >
                    {inp.url && inp.mediaType === 'image' ? (
                      <img src={inp.url} alt="" className="lab-focus-input-thumb" />
                    ) : (
                      <span className="lab-focus-input-thumb">{inp.mediaType === 'video' ? <Film size={13} /> : <Image size={13} />}</span>
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{inp.title}</span>
                  </button>
                )) : <div className="lab-focus-empty-slot">流程起点，无上游依赖</div>}
              </div>

              <div className="lab-focus-wire" aria-hidden="true">→</div>

              <div className="lab-focus-card is-center" style={{ '--dual-accent': current.accent, '--dual-soft': current.soft } as CSSProperties}>
                <div className="lab-focus-card-label">
                  <span className="lab-dual-craft-pill">{current.craftLabel}</span>
                  <span>{current.modelLabel}</span>
                </div>
                <strong style={{ fontSize: '13.5px' }}>{current.step.title}</strong>
                <div className="lab-focus-prompt">
                  {currentMethod?.prompt || current.step.prompt || current.step.description || '点击右上角「编辑参数」完善该步骤 Prompt 与模型参数。'}
                </div>
              </div>

              <div className="lab-focus-wire" aria-hidden="true">→</div>

              <div className="lab-focus-card">
                <div className="lab-focus-card-label"><span>产出版本</span><span>{current.artifacts.length}</span></div>
                {current.artifacts.length ? current.artifacts.map((art, idx) => {
                  const adopted = planAdoptedId === art.id;
                  const hasMedia = !!art.url && (art.mediaType === 'image' || art.mediaType === 'video');
                  return (
                    <div key={art.id} className={`lab-focus-output-card${adopted ? ' is-adopted' : ''}`}>
                      {hasMedia ? (
                        <button type="button" className="lab-focus-media" onClick={() => onPreview(art.id)} title="放大预览">
                          {art.mediaType === 'video' ? <video src={art.url} muted preload="metadata" /> : <img src={art.url} alt={art.title} />}
                        </button>
                      ) : (
                        <div className="lab-focus-empty-slot" style={{ padding: '14px 8px' }}>
                          {experimentStatusLabels[art.status]}
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <strong style={{ fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          V{art.revision || idx + 1} · {art.title}
                        </strong>
                        {art.qualityCheck && <small style={{ color: 'var(--lab-muted)' }}>{Math.round(art.qualityCheck.score)}分</small>}
                      </div>
                      <div style={{ display: 'flex', gap: '5px' }}>
                        {hasMedia && (
                          <button type="button" className="lab-dual-btn" style={{ flex: 1, justifyContent: 'center', padding: '3px 6px' }} onClick={() => onPreview(art.id)}>
                            <Maximize2 size={11} />预览
                          </button>
                        )}
                        {art.status === 'completed' && current.step.planId && (
                          <button
                            type="button"
                            className="lab-dual-btn"
                            disabled={busy || adopted}
                            style={{ flex: 1, justifyContent: 'center', padding: '3px 6px' }}
                            onClick={() => onAdoptArtifact(current.step.planId!, art.id)}
                          >
                            <Check size={11} />{adopted ? '已采用' : '采用'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }) : (
                  <div className="lab-focus-empty-slot">
                    待产出<br />执行当前步骤后结果会出现在这里
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="lab-focus-empty-slot">当前还没有执行步骤，可先在对话中让 Agent 规划路线。</div>
          )}
        </div>
      </section>
    </div>
  );
}

/* ==================== Scheme 2 Right Dynamic Workbench ==================== */
export function ExperimentSplitWorkbench({
  graph,
  sources,
  selection,
  busy,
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
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources), [graph, sources]);
  const stage = selection?.stage || 'proposal';

  if (stage === 'output' && selection?.canonicalNodeId) {
    const artifact = graph.nodes.find(n => n.id === selection.canonicalNodeId && n.kind === 'artifact');
    const ownerStep = summaries.find(s => s.step.id === selection.stepId);
    const hasMedia = !!artifact?.url && (artifact.mediaType === 'image' || artifact.mediaType === 'video');
    const adopted = !!(artifact?.planId && graph.plans?.find(p => p.id === artifact.planId)?.selectedArtifactId === artifact.id);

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
                    <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onQualityCheck(artifact)}><ShieldCheck size={12} />VLM 质检</button>
                    <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onProposeFromNode(artifact.id)}><Sparkles size={12} />延续提案</button>
                  </>
                )}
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
                  <strong style={{ fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>V{art.revision || idx + 1} · {art.title}</strong>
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
        <span>全片故事板总览（{summaries.length} 步）</span>
        <button type="button" className="lab-dual-btn" style={{ padding: '2px 8px' }} onClick={onOpenRoutes}>查看全部提案</button>
      </div>
      <div className="lab-split-body">
        <div className="lab-split-grid">
          {summaries.map(item => {
            const firstMedia = item.artifacts.find(a => a.url);
            return (
              <button
                type="button"
                key={item.step.id}
                className="lab-split-mini-card"
                style={{ '--dual-accent': item.accent, '--dual-soft': item.soft } as CSSProperties}
                onClick={() => onSelectStep(item.step.id)}
              >
                <div className="lab-dual-step-top">
                  <span className="lab-dual-step-code">STEP {String(item.index + 1).padStart(2, '0')}</span>
                  <span className="lab-dual-craft-pill">{item.craftLabel}</span>
                </div>
                {firstMedia?.url ? (
                  <div className="lab-focus-media" style={{ pointerEvents: 'none' }}>
                    {firstMedia.mediaType === 'video' ? <video src={firstMedia.url} muted preload="metadata" /> : <img src={firstMedia.url} alt={firstMedia.title} />}
                  </div>
                ) : (
                  <div className="lab-focus-empty-slot" style={{ padding: '12px 6px' }}>{experimentStatusLabels[item.step.status]}</div>
                )}
                <strong style={{ fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.step.title}</strong>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ==================== Scheme 3 Left Collapsible Tree Filter Drawer ==================== */
export function ExperimentTreeFilterDrawer({
  graph,
  sources,
  open,
  craftFilter,
  stepFilterId,
  onToggleOpen,
  onCraftFilter,
  onStepFilter,
}: {
  graph: ExperimentGraph;
  sources: WorkbenchSource[];
  open: boolean;
  craftFilter: BracketCraftKind | 'all';
  stepFilterId: string;
  onToggleOpen: () => void;
  onCraftFilter: (craft: BracketCraftKind | 'all') => void;
  onStepFilter: (stepId: string) => void;
}) {
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources), [graph, sources]);
  const filterItems: { id: BracketCraftKind | 'all'; label: string; color?: string }[] = [
    { id: 'all', label: `全部 (${summaries.length})` },
    { id: 'keyframe', label: '关键帧', color: CRAFT_STYLES.keyframe.solid.bg },
    { id: 'video', label: '视频片段', color: CRAFT_STYLES.video.solid.bg },
    { id: 'programmatic', label: '程序化', color: CRAFT_STYLES.programmatic.solid.bg },
    { id: 'compose', label: '合并/音轨', color: CRAFT_STYLES.compose.solid.bg },
  ];

  return (
    <aside className={`lab-dual-tree${open ? '' : ' is-collapsed'}`} aria-label="演进树筛选抽屉">
      <div className="lab-dual-tree-head">
        <span>演进树筛选</span>
        <button type="button" className="lab-dual-btn" style={{ padding: '2px 6px' }} onClick={onToggleOpen} title="收起抽屉">
          <ChevronLeft size={13} />
        </button>
      </div>
      <div className="lab-filter-chips" role="group" aria-label="按工艺筛选轮次">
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
