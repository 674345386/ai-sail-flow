import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertCircle, ArrowRight, Check, ChevronLeft, Eye, FileText, Film, GitBranch, Image, LoaderCircle, Maximize2, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import type { AgentMessageAction } from '../shared/agent-message';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode, type ExperimentOperation } from '../shared/experiment';
import { routeReadinessLabels, type AgentTurnAction, type ExperimentProposal, type ExperimentRoute } from '../shared/experiment-planning';
import type { TurnFilter } from './experiment-turns';
import type { WorkbenchSource } from './ExperimentPlans';
import { ExperimentRoutes } from './ExperimentRoutes';
import { classifyStepCraft, CRAFT_STYLES, craftFilterLabel, graphHasVideoContext, type BracketCraftKind, type BracketNodeData } from './experiment-bracket';
import { pruneSupersededFailedArtifacts } from './experiment-status';
import type { CanvasUnitTaxonomy } from './experiment-taxonomy';
import './experiment-dual-views.css';

export type DualStepInput = {
  id: string;
  title: string;
  url?: string;
  mediaType?: 'image' | 'video' | 'text';
  inputKind: 'reference' | 'upstream';
  originLabel: string;
  textContext?: string;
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
    const textParts: string[] = [];
    for (const part of [node.prompt, node.content, node.description]) {
      const trimmed = (part || '').trim();
      if (trimmed && !textParts.includes(trimmed)) textParts.push(trimmed);
    }
    add({
      id: node.id,
      title,
      url: node.url || source?.url,
      mediaType: node.mediaType || source?.mediaType,
      inputKind: 'upstream',
      originLabel: resolveInputOriginLabel(node, title, 'upstream', graph),
      textContext: textParts.join('\n\n') || undefined,
    }, node.sourceId || node.id);
  }

  return result;
}

export function summarizeExperimentSteps(graph: ExperimentGraph, sources: WorkbenchSource[], hasVideoContext?: boolean): DualStepSummary[] {
  const videoContext = hasVideoContext ?? graphHasVideoContext(graph);
  const steps = graph.nodes.filter(node => node.kind === 'step');
  return steps.map((step, index) => {
    const method = activeExperimentMethod(step);
    const rawArtifacts = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
    const stepRuns = (graph.runs || []).filter(run => run.stepId === step.id);
    const artifacts = pruneSupersededFailedArtifacts(rawArtifacts, stepRuns);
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
const SPLIT_WIDTH_PRESETS: Array<{ label: string; pct: number }> = [
  { label: '1/3', pct: 34 },
  { label: '1/2', pct: 50 },
  { label: '2/3', pct: 66 },
];

export function ExperimentSplitWorkbench({
  graph,
  sources,
  selection,
  busy,
  hasVideoContext,
  taxonomy,
  mutate,
  onDraft,
  onExecute,
  onExecuteAction,
  drawerPct = 50,
  onSetDrawerPct,
  onClose,
  onSelectStep,
  onExecuteStep,
  onExecuteRoute,
  onAdoptArtifact,
  onOpenEditor,
  onOpenRoutes,
  onPreview,
  onProposeFromNode,
}: {
  graph: ExperimentGraph;
  sources: WorkbenchSource[];
  selection: BracketNodeData | null;
  busy: boolean;
  hasVideoContext?: boolean;
  taxonomy?: CanvasUnitTaxonomy;
  mutate?: (operation: ExperimentOperation) => Promise<ExperimentGraph | undefined>;
  onDraft?: (text: string) => void;
  onExecute?: (text: string) => void;
  onExecuteAction?: (action: AgentTurnAction, meta: AgentMessageAction) => void;
  drawerPct?: number;
  onSetDrawerPct?: (pct: number) => void;
  onClose?: () => void;
  onSelectStep: (stepId: string) => void;
  onExecuteStep: (stepId: string) => void;
  onExecuteRoute?: (proposalId: string, routeId: string) => void;
  onBranchMethod?: (stepId: string) => void;
  onAdoptArtifact: (planId: string, artifactId: string) => void;
  onOpenEditor: (nodeId: string) => void;
  onOpenRoutes: () => void;
  onPreview: (nodeId: string) => void;
  onQualityCheck?: (node: ExperimentNode) => void;
  onProposeFromNode: (nodeId: string) => void;
}) {
  const videoContext = hasVideoContext ?? graphHasVideoContext(graph);
  const summaries = useMemo(() => summarizeExperimentSteps(graph, sources, videoContext), [graph, sources, videoContext]);
  const stage = selection?.stage || 'proposal';
  // Trace clicked node back to its proposal & route so the full ExperimentRoutes page focuses it
  const clickedArtifact = stage === 'output' && selection?.canonicalNodeId
    ? graph.nodes.find(n => n.id === selection.canonicalNodeId && n.kind === 'artifact')
    : undefined;
  const hasArtifactMedia = !!clickedArtifact?.url && (clickedArtifact.mediaType === 'image' || clickedArtifact.mediaType === 'video');
  const clickedStepId = selection?.stepId || (stage === 'execution' ? selection?.canonicalNodeId : undefined);
  const clickedStep = clickedStepId ? graph.nodes.find(n => n.id === clickedStepId) : undefined;
  const clickedRun = clickedArtifact?.runId ? graph.runs?.find(r => r.id === clickedArtifact.runId) : undefined;
  const isFailedNode = selection?.execState === 'failed' || clickedArtifact?.status === 'failed' || clickedStep?.status === 'failed' || clickedRun?.status === 'failed';
  const canInspectNode = stage === 'output' || (stage === 'execution' && !!clickedStep);
  const defaultDrawerMode: 'routes' | 'artifact' = (stage === 'output' && (hasArtifactMedia || isFailedNode)) || (stage === 'execution' && isFailedNode)
    ? 'artifact'
    : 'routes';
  const [drawerMode, setDrawerMode] = useState<'routes' | 'artifact'>(defaultDrawerMode);
  const selectionKey = selection ? `${selection.stage}:${selection.canonicalNodeId || ''}:${selection.proposalId || ''}:${selection.routeId || ''}:${selection.execState || ''}:${selection.title}` : '';
  useEffect(() => { setDrawerMode(defaultDrawerMode); }, [selectionKey, defaultDrawerMode]);
  const linkedPlanId = clickedArtifact?.planId || clickedStep?.planId;
  const linkedPlan = linkedPlanId ? graph.plans?.find(p => p.id === linkedPlanId) : undefined;
  const focusProposalId = selection?.proposalId || linkedPlan?.proposalId;
  const focusRouteId = selection?.routeId || linkedPlan?.routeId;
  const hasProposals = !!(graph.proposals && graph.proposals.length > 0);

  const drawerHeader = (
    <div className="lab-split-drawer-bar">
      <div className="lab-split-drawer-title">
        <span>{drawerMode === 'artifact' ? (hasArtifactMedia ? '产物审片' : isFailedNode ? '失败诊断' : '节点详情') : '路线提案'}</span>
        {selection?.kicker && <small className="lab-split-drawer-kicker">{selection.kicker}</small>}
        {canInspectNode && hasProposals && mutate && onDraft && (
          <div className="lab-split-mode-switch" role="tablist" aria-label="抽屉视图切换">
            <button type="button" role="tab" aria-selected={drawerMode === 'artifact'} className={drawerMode === 'artifact' ? 'is-active' : ''} onClick={() => setDrawerMode('artifact')}>{hasArtifactMedia ? '产物审片' : '节点详情'}</button>
            <button type="button" role="tab" aria-selected={drawerMode === 'routes'} className={drawerMode === 'routes' ? 'is-active' : ''} onClick={() => setDrawerMode('routes')}>完整提案</button>
          </div>
        )}
      </div>
      <div className="lab-split-drawer-actions">
        {onSetDrawerPct && (
          <div className="lab-split-width-presets" role="group" aria-label="右侧面板宽度">
            {SPLIT_WIDTH_PRESETS.map(preset => {
              const active = Math.abs(drawerPct - preset.pct) <= 8;
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={active ? 'is-active' : ''}
                  aria-pressed={active}
                  title={`切换右侧面板宽度至 ${preset.label}`}
                  onClick={() => onSetDrawerPct(preset.pct)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
        <button type="button" className="lab-dual-btn" style={{ padding: '2px 8px' }} onClick={onOpenRoutes} title="全屏展开路线提案页">
          <Maximize2 size={11} />
          <span>全页</span>
        </button>
        {onClose && (
          <button type="button" className="lab-split-drawer-close" aria-label="关闭右侧提案抽屉" title="关闭（Esc）" onClick={onClose}>
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );

  if (drawerMode === 'routes' && hasProposals && mutate && onDraft) {
    return (
      <section
        className="lab-split-workbench is-drawer"
        style={{ width: `${drawerPct}%` }}
        aria-label="路线提案侧边抽屉"
      >
        {drawerHeader}
        <div className="lab-split-routes-host">
          <ExperimentRoutes
            graph={graph}
            busy={busy}
            mutate={mutate}
            onDraft={onDraft}
            onExecute={onExecute}
            onExecuteAction={onExecuteAction}
            onExecution={() => onClose?.()}
            focusProposalId={focusProposalId}
            focusRouteId={focusRouteId}
            embedded
          />
        </div>
      </section>
    );
  }

  if (stage === 'output' && selection?.canonicalNodeId) {
    const artifact = clickedArtifact;
    const ownerStep = summaries.find(s => s.step.id === selection.stepId);
    const hasMedia = hasArtifactMedia;
    const adopted = !!(artifact && graph.plans?.some(p => p.adopted && p.selectedArtifactId === artifact.id));
    const sourceRun = artifact?.runId ? graph.runs?.find(r => r.id === artifact.runId) : undefined;
    const artifactInputs = sourceRun
      ? collectMethodInputs(sourceRun.method.referenceIds, sourceRun.method.inputs, graph, sources)
      : ownerStep?.inputs || [];
    const executionPrompt = (
      sourceRun?.method.prompt
      || (ownerStep ? activeExperimentMethod(ownerStep.step)?.prompt || ownerStep.step.prompt : '')
      || artifact?.prompt
      || ''
    ).trim();
    const ownerPlan = artifact?.planId ? graph.plans?.find(p => p.id === artifact.planId) : undefined;
    const ownerProposal = ownerPlan?.proposalId ? graph.proposals?.find(p => p.id === ownerPlan.proposalId) : undefined;
    const upstreamTextEntries: { id: string; title: string; text: string }[] = [];
    for (const inp of artifactInputs) {
      if (inp.url && (inp.mediaType === 'image' || inp.mediaType === 'video')) continue;
      const text = (inp.textContext || '').trim();
      if (text && text !== executionPrompt && !upstreamTextEntries.some(item => item.text === text)) {
        upstreamTextEntries.push({ id: inp.id, title: inp.title, text });
      }
    }
    if (!upstreamTextEntries.length) {
      const fallbackContext = (ownerProposal?.brief.originalPrompt || ownerPlan?.goal || '').trim();
      if (fallbackContext && fallbackContext !== executionPrompt) {
        upstreamTextEntries.push({ id: 'brief', title: '创作意图', text: fallbackContext });
      }
    }
    const mediaInputs = artifactInputs.filter(inp => !!inp.url && (inp.mediaType === 'image' || inp.mediaType === 'video'));

    return (
      <section className="lab-split-workbench is-drawer" style={{ width: `${drawerPct}%` }} aria-label="产物审片台">
        {drawerHeader}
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
                {artifact.planId && artifact.status === 'completed' && (
                  <button type="button" className="lab-dual-btn is-primary" disabled={busy || adopted} onClick={() => onAdoptArtifact(artifact.planId!, artifact.id)}>
                    <Check size={12} />{adopted ? '已采用此产物' : '采用此产物'}
                  </button>
                )}
                {artifact.status === 'completed' && (
                  <button type="button" className="lab-dual-btn" disabled={busy} onClick={() => onProposeFromNode(artifact.id)}><Sparkles size={12} />延续提案</button>
                )}
              </div>
              <div className="lab-focus-card">
                <div className="lab-focus-card-label">
                  <span>输入 Prompt 完整上下文</span>
                  <span>{executionPrompt ? `${executionPrompt.length} 字` : `${upstreamTextEntries.length} 项`}</span>
                </div>
                <div className="lab-split-prompt-stack">
                  {upstreamTextEntries.map(entry => (
                    <div key={entry.id} className="lab-split-prompt-block">
                      <span className="lab-split-prompt-tag">{entry.title}</span>
                      <pre className="lab-split-prompt-echo">{entry.text}</pre>
                    </div>
                  ))}
                  {executionPrompt ? (
                    <div className="lab-split-prompt-block">
                      {upstreamTextEntries.length > 0 && <span className="lab-split-prompt-tag">执行 Prompt</span>}
                      <pre className="lab-split-prompt-echo">{executionPrompt}</pre>
                    </div>
                  ) : !upstreamTextEntries.length ? (
                    <div className="lab-focus-empty-slot" style={{ padding: '12px 10px' }}>暂无记录的输入 Prompt 上下文</div>
                  ) : null}
                </div>
                {mediaInputs.length > 0 && (
                  <div className="lab-split-ref-media">
                    <span className="lab-split-prompt-tag">参考素材（{mediaInputs.length}）</span>
                    <SplitInputList
                      inputs={mediaInputs}
                      onPreview={onPreview}
                      onOpenEditor={onOpenEditor}
                      emptyText=""
                    />
                  </div>
                )}
              </div>
              {artifact.qualityCheck && (
                <div className="lab-focus-card">
                  <div className="lab-focus-card-label"><span>VLM 质检评分</span><strong>{Math.round(artifact.qualityCheck.score)} / 100</strong></div>
                  <p style={{ margin: 0, fontSize: '12px' }}>{artifact.qualityCheck.summary}</p>
                </div>
              )}
            </>
          ) : isFailedNode ? (
            <>
              <div className="lab-split-failure-card" role="alert">
                <div className="lab-split-failure-head">
                  <AlertCircle size={15} aria-hidden="true" />
                  <strong>本次执行失败</strong>
                  {(sourceRun?.method.model || ownerStep?.step.method) && (
                    <span className="lab-split-failure-model">{sourceRun?.method.model || ownerStep?.step.method}</span>
                  )}
                </div>
                <p className="lab-split-failure-msg">
                  {(sourceRun?.error || artifact?.error || ownerStep?.step.error || '本次调用未能返回有效产物，可直接重试或切换其他路线/模型。').trim()}
                </p>
                <div className="lab-split-failure-actions">
                  {ownerStep && (
                    <button type="button" className="lab-dual-btn is-primary" disabled={busy} onClick={() => onExecuteStep(ownerStep.step.id)} title="仅重试当前这一个节点，不会重新发起路线提案">
                      <RotateCcw size={12} />仅重试此节点「{ownerStep.step.title}」
                    </button>
                  )}
                  {hasProposals && mutate && onDraft && (
                    <button type="button" className="lab-dual-btn" onClick={() => setDrawerMode('routes')}>
                      <GitBranch size={12} />查看完整提案
                    </button>
                  )}
                </div>
              </div>
              <div className="lab-focus-card">
                <div className="lab-focus-card-label">
                  <span>本次输入 Prompt 上下文</span>
                  <span>{executionPrompt ? `${executionPrompt.length} 字` : `${upstreamTextEntries.length} 项`}</span>
                </div>
                <div className="lab-split-prompt-stack">
                  {upstreamTextEntries.map(entry => (
                    <div key={entry.id} className="lab-split-prompt-block">
                      <span className="lab-split-prompt-tag">{entry.title}</span>
                      <pre className="lab-split-prompt-echo">{entry.text}</pre>
                    </div>
                  ))}
                  {executionPrompt ? (
                    <div className="lab-split-prompt-block">
                      {upstreamTextEntries.length > 0 && <span className="lab-split-prompt-tag">执行 Prompt</span>}
                      <pre className="lab-split-prompt-echo">{executionPrompt}</pre>
                    </div>
                  ) : !upstreamTextEntries.length ? (
                    <div className="lab-focus-empty-slot" style={{ padding: '12px 10px' }}>暂无记录的输入 Prompt 上下文</div>
                  ) : null}
                </div>
                {mediaInputs.length > 0 && (
                  <div className="lab-split-ref-media">
                    <span className="lab-split-prompt-tag">参考素材（{mediaInputs.length}）</span>
                    <SplitInputList
                      inputs={mediaInputs}
                      onPreview={onPreview}
                      onOpenEditor={onOpenEditor}
                      emptyText=""
                    />
                  </div>
                )}
              </div>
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

  if (stage === 'execution' || (stage === 'proposal' && selection?.proposalId && selection?.routeId)) {
    const targetStepId = selection?.stepId || selection?.canonicalNodeId;
    const stepSummary = targetStepId ? summaries.find(s => s.step.id === targetStepId) : undefined;
    const linkedPlan = stepSummary?.step.planId ? graph.plans?.find(p => p.id === stepSummary.step.planId) : undefined;
    const resolvedProposalId = selection?.proposalId || linkedPlan?.proposalId;
    const resolvedRouteId = selection?.routeId || linkedPlan?.routeId;
    const proposal: ExperimentProposal | undefined = resolvedProposalId
      ? graph.proposals?.find(p => p.id === resolvedProposalId)
      : undefined;
    const route: ExperimentRoute | undefined = proposal && resolvedRouteId
      ? proposal.routes.find(r => r.id === resolvedRouteId)
      : undefined;
    const family = proposal && route ? proposal.families.find(f => f.id === route.familyId) : undefined;
    const routePlan = proposal && route
      ? graph.plans?.find(p => p.proposalId === proposal.id && p.routeId === route.id)
      : linkedPlan;
    const routeRuns = routePlan ? (graph.runs || []).filter(r => r.planId === routePlan.id) : [];
    const isRunning = stepSummary?.step.status === 'running' || routeRuns.some(r => r.status === 'running');
    const completedCount = routeRuns.filter(r => r.status === 'completed').length;
    const canExecute = !!stepSummary || (!!proposal && !!route && route.readiness === 'ready' && !!onExecuteRoute);
    const handleExecute = () => {
      if (stepSummary) {
        onExecuteStep(stepSummary.step.id);
      } else if (proposal && route && onExecuteRoute) {
        onExecuteRoute(proposal.id, route.id);
      }
    };

    if (route && proposal) {
      const latestFailedRun = routeRuns.slice().reverse().find(r => r.status === 'failed');
      const stepError = (stepSummary?.step.error || latestFailedRun?.error || '').trim();
      return (
        <section className="lab-split-workbench is-drawer" style={{ width: `${drawerPct}%` }} aria-label="节点与路线详情">
          {drawerHeader}
          <div className="lab-dual-tree-head">
            <span>{stepSummary ? `步骤详情 · ${stepSummary.step.title}` : `路线提案 · ${selection?.kicker || 'ROUTE'}`}</span>
            {route.recommended && <span className="lab-route-recommended">推荐</span>}
          </div>
          <div className="lab-split-body">
            {isFailedNode && (
              <div className="lab-split-failure-card" role="alert">
                <div className="lab-split-failure-head">
                  <AlertCircle size={15} aria-hidden="true" />
                  <strong>步骤执行失败</strong>
                  {latestFailedRun?.method.model && <span className="lab-split-failure-model">{latestFailedRun.method.model}</span>}
                </div>
                <p className="lab-split-failure-msg">{stepError || '本次步骤未能成功完成，可直接重新执行或切回完整提案切换路线。'}</p>
                <div className="lab-split-failure-actions">
                  <button type="button" className="lab-dual-btn is-primary" disabled={busy || isRunning || !canExecute} onClick={handleExecute} title="仅重试当前这一个节点，不会重新发起路线提案">
                    <RotateCcw size={12} />仅重试此节点
                  </button>
                  {hasProposals && mutate && onDraft && (
                    <button type="button" className="lab-dual-btn" onClick={() => setDrawerMode('routes')}>
                      <GitBranch size={12} />查看完整提案
                    </button>
                  )}
                </div>
              </div>
            )}
            <article className="lab-split-route-card" data-readiness={route.readiness}>
              {family && (
                <div className="lab-split-route-family">
                  <GitBranch size={13} aria-hidden="true" />
                  <span>{family.title}</span>
                </div>
              )}
              <h3 className="lab-split-route-title">{route.title}</h3>
              <p className="lab-split-route-outcome">{route.expectedOutcome}</p>
              {route.description && <p className="lab-split-route-desc">{route.description}</p>}
              <div className={`lab-split-route-status${completedCount > 0 ? ' is-completed' : ''}`} role="status">
                {isRunning ? <LoaderCircle size={12} className="lab-spin" /> : completedCount > 0 ? <Check size={12} /> : <span className="lab-route-state-dot" />}
                <strong>{isRunning ? '执行中' : completedCount > 0 ? '已完成' : routeReadinessLabels[route.readiness]}</strong>
                <span>{completedCount > 0 ? `已产出 ${completedCount} 个成品` : route.readinessReason}</span>
              </div>
              {route.tradeoff && <p className="lab-split-route-tradeoff">取舍：{route.tradeoff}</p>}
              {route.steps.length > 0 && (
                <div className="lab-split-route-steps">
                  <span className="lab-split-prompt-tag">执行步骤（{route.steps.length}）</span>
                  <ol>
                    {route.steps.map((step, idx) => (
                      <li key={idx}>
                        <strong>{step.title}</strong>
                        {step.description && <p>{step.description}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
                    <div className="lab-split-route-cta">
                <button
                  type="button"
                  className="lab-dual-btn is-primary"
                  disabled={busy || isRunning || !canExecute}
                  onClick={handleExecute}
                >
                  {isRunning ? <LoaderCircle size={13} className="lab-spin" /> : <Play size={13} fill="currentColor" />}
                  <span>{isRunning ? '执行中…' : completedCount > 0 ? '重新执行此路线' : '执行此路线'}</span>
                </button>
              </div>
            </article>
          </div>
        </section>
      );
    }

    if (stepSummary) {
      return (
        <section className="lab-split-workbench" aria-label="步骤方案">
          <div className="lab-dual-tree-head">
            <span>步骤方案 · STEP {String(stepSummary.index + 1).padStart(2, '0')}</span>
            <span className="lab-dual-craft-pill" style={{ '--dual-accent': stepSummary.accent, '--dual-soft': stepSummary.soft } as CSSProperties}>
              {stepSummary.craftLabel}
            </span>
          </div>
          <div className="lab-split-body">
            <article className="lab-split-route-card">
              <h3 className="lab-split-route-title">{stepSummary.step.title}</h3>
              {(stepSummary.step.description || stepSummary.step.prompt) && (
                <p className="lab-split-route-outcome">{stepSummary.step.description || stepSummary.step.prompt}</p>
              )}
              <div className="lab-split-route-cta">
                <button
                  type="button"
                  className="lab-dual-btn is-primary"
                  disabled={busy || isRunning}
                  onClick={handleExecute}
                >
                  {isRunning ? <LoaderCircle size={13} className="lab-spin" /> : <Play size={13} fill="currentColor" />}
                  <span>{isRunning ? '执行中…' : '执行此步骤'}</span>
                </button>
              </div>
            </article>
          </div>
        </section>
      );
    }
  }

  // Default: Route / Prompt Storyboard Overview
  return (
    <section className="lab-split-workbench" aria-label="路线总览">
      <div className="lab-dual-tree-head">
        <span>{taxonomy ? taxonomy.overviewHeading(videoContext, summaries.length) : `${videoContext ? '全片故事板总览' : '创作步骤总览'}（${summaries.length} 步）`}</span>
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
  summaries, filter, currentStepId, hasVideoContext, taxonomy, allSteps, onClose, onFilter, previewByRun, onOpenCodeRun,
}: {
  summaries: DualStepSummary[];
  filter: TurnFilter;
  currentStepId?: string;
  hasVideoContext: boolean;
  taxonomy?: CanvasUnitTaxonomy;
  allSteps: ReactNode;
  onClose: () => void;
  onFilter: (filter: TurnFilter) => void;
  previewByRun: ReadonlyMap<string, { model: string; adopted?: boolean }>;
  onOpenCodeRun: (id: string) => void;
}) {
  const craft = filter && 'craft' in filter ? filter.craft : undefined;
  const filterItems = useMemo(() => {
    const counts = new Map<BracketCraftKind, number>();
    for (const item of summaries) counts.set(item.craftKind, (counts.get(item.craftKind) || 0) + 1);
    return counts.size > 1 ? [...counts] : [];
  }, [summaries]);

  return (
    <aside className="lab-dual-tree" aria-label={taxonomy?.listLabel || '步骤列表'}>
      <div className="lab-dual-tree-head">
        {allSteps}
        <button type="button" className="lab-icon-button" onClick={onClose} title={taxonomy?.collapseListTitle || '收起步骤列表'} aria-label={taxonomy?.collapseListTitle || '收起步骤列表'}>
          <ChevronLeft size={15} />
        </button>
      </div>
      {filterItems.length > 0 && (
        <div className="lab-filter-chips" role="group" aria-label={taxonomy?.filterAriaLabel || '按类型筛选步骤'}>
          {filterItems.map(([kind, count]) => (
            <button type="button" key={kind} className="lab-filter-chip" aria-pressed={craft === kind}
              onClick={() => onFilter(craft === kind ? null : { craft: kind })}>
              <span className="lab-filter-dot" style={{ background: CRAFT_STYLES[kind].solid.bg }} />
              {craftFilterLabel(kind, hasVideoContext)} ({count})
            </button>
          ))}
        </div>
      )}
      <div className="lab-dual-tree-scroll">
        {summaries.filter(item => !craft || item.craftKind === craft).map(item => {
          const { step } = item;
          const active = !!filter && 'stepId' in filter && filter.stepId === step.id;
          const preview = step.runId && step.status === 'completed' ? previewByRun.get(step.runId) : undefined;
          const detail = preview?.model || (item.modelLabel !== step.title && item.modelLabel !== '待定模型' ? item.modelLabel : '');
          return (
            <div key={step.id} className={`lab-step-row${active ? ' is-active' : ''}${step.id === currentStepId ? ' is-current' : ''}`} data-status={step.status}>
              <button type="button" className="lab-dual-step-item" aria-pressed={active}
                onClick={() => onFilter({ stepId: step.id })} title={step.title}>
                <span className="lab-dual-step-top">
                  <span className="lab-dual-step-code">{String(item.index + 1).padStart(2, '0')}</span>
                  <span className="lab-step-state" data-status={step.status}>
                    {step.status === 'completed' ? <Check size={13} /> : step.status === 'running'
                      ? <LoaderCircle size={12} className="lab-spin" /> : step.status === 'failed' ? <AlertCircle size={12} /> : null}
                    {experimentStatusLabels[step.status]}
                  </span>
                </span>
                <span className="lab-dual-step-title">{step.title}</span>
                {(preview || detail || item.craftKind !== 'general') && (
                  <span className="lab-dual-step-sub">{[preview ? 'Code Lab' : item.craftKind !== 'general' ? item.craftLabel : '',
                    detail, preview?.adopted ? '已采纳' : ''].filter(Boolean).join(' · ')}</span>
                )}
              </button>
              {preview && <button type="button" className="lab-step-preview" title="预览网页" aria-label={`预览网页 · ${step.title}`}
                onClick={() => onOpenCodeRun(step.runId!)}><Eye size={16} /></button>}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
