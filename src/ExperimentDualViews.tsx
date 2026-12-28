import { generatedImagePreview } from './agentMediaTimeline';
import { pageRect, pageViewport } from './pageZoom';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, ArrowRight, Check, ChevronDown, ChevronLeft, Eye, FileText, Film, GitBranch, Image, LayoutGrid, LoaderCircle, Maximize2, Play, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { AgentMessageAction } from '../shared/agent-message';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode, type ExperimentOperation } from '../shared/experiment';
import { routeReadinessLabels, type AgentTurnAction, type ExperimentProposal, type ExperimentRoute } from '../shared/experiment-planning';
import type { TurnFilter } from './experiment-turns';
import type { WorkbenchSource } from './ExperimentPlans';
import { ExperimentRoutes } from './ExperimentRoutes';
import { classifyStepCraft, CRAFT_STYLES, craftFilterLabel, graphHasVideoContext, type BracketCraftKind, type BracketNodeData } from './experiment-bracket';
import { pruneSupersededFailedArtifacts } from './experiment-status';
import type { CanvasUnitTaxonomy } from './experiment-taxonomy';
import type { ResolvedTheme } from './intelligent-ui/theme';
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

export const UNGROUPED_PLAN_SCOPE = '__ungrouped__';
export const PROPOSAL_SCOPE_PREFIX = 'proposal:';

const PLAN_SCOPE_ACCENTS = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#E11D48', '#475569'];

export type DualStepSummary = {
  step: ExperimentNode;
  index: number;
  planId?: string;
  planTitle?: string;
  proposalId?: string;
  planStepIndex: number;
  craftKind: BracketCraftKind;
  craftLabel: string;
  accent: string;
  soft: string;
  modelLabel: string;
  artifacts: ExperimentNode[];
  inputs: DualStepInput[];
};

export type PlanScopeGroup = {
  id: string;
  title: string;
  accent: string;
  adopted: boolean;
  branched: boolean;
  proposalId?: string;
  proposalIndex?: number;
  completedCount: number;
  totalCount: number;
  steps: DualStepSummary[];
};

export type ProposalScopeGroup = {
  scopeId: string;
  proposalId: string;
  proposalIndex: number;
  completedCount: number;
  totalCount: number;
  planCount: number;
};

export function resolveStepDisplayNumber(
  item: Pick<DualStepSummary, 'index' | 'planStepIndex'>,
  groupStepCount: number,
): string {
  const zeroBased = groupStepCount > 1 ? item.planStepIndex : item.index;
  return String(zeroBased + 1).padStart(2, '0');
}

export function matchesPlanScope(
  item: Pick<DualStepSummary, 'planId' | 'proposalId'>,
  planScope: string,
): boolean {
  if (!planScope) return true;
  if (planScope === UNGROUPED_PLAN_SCOPE) return !item.planId;
  if (planScope.startsWith(PROPOSAL_SCOPE_PREFIX)) {
    return item.proposalId === planScope.slice(PROPOSAL_SCOPE_PREFIX.length);
  }
  return item.planId === planScope;
}

export function buildProposalScopeGroups(planGroups: PlanScopeGroup[]): ProposalScopeGroup[] {
  const byProposal = new Map<string, ProposalScopeGroup>();
  for (const group of planGroups) {
    if (!group.proposalId || !group.proposalIndex) continue;
    const existing = byProposal.get(group.proposalId);
    if (existing) {
      existing.completedCount += group.completedCount;
      existing.totalCount += group.totalCount;
      existing.planCount += 1;
    } else {
      byProposal.set(group.proposalId, {
        scopeId: `${PROPOSAL_SCOPE_PREFIX}${group.proposalId}`,
        proposalId: group.proposalId,
        proposalIndex: group.proposalIndex,
        completedCount: group.completedCount,
        totalCount: group.totalCount,
        planCount: 1,
      });
    }
  }
  return [...byProposal.values()].sort((a, b) => a.proposalIndex - b.proposalIndex);
}

export function isStepSummaryCompleted(item: DualStepSummary): boolean {
  return item.step.status === 'completed' || item.artifacts.some(a => a.status === 'completed' && (!!a.url || !!a.content.trim()));
}

export function buildPlanScopeGroups(graph: ExperimentGraph, summaries: DualStepSummary[]): PlanScopeGroup[] {
  const plans = graph.plans || [];
  const planById = new Map(plans.map(plan => [plan.id, plan]));
  const proposals = graph.proposals || [];
  const proposalIndexById = new Map(proposals.map((proposal, idx) => [proposal.id, idx + 1]));
  const hasMultipleProposals = proposals.length > 1;

  const orderedIds: string[] = [];
  const stepsByScope = new Map<string, DualStepSummary[]>();
  const ensureScope = (scopeId: string) => {
    if (!stepsByScope.has(scopeId)) {
      orderedIds.push(scopeId);
      stepsByScope.set(scopeId, []);
    }
  };

  for (const plan of plans) {
    if (summaries.some(item => item.planId === plan.id)) ensureScope(plan.id);
  }
  for (const item of summaries) {
    const scopeId = item.planId || UNGROUPED_PLAN_SCOPE;
    ensureScope(scopeId);
    stepsByScope.get(scopeId)!.push(item);
  }

  return orderedIds.map((scopeId, idx) => {
    const plan = scopeId === UNGROUPED_PLAN_SCOPE ? undefined : planById.get(scopeId);
    const steps = stepsByScope.get(scopeId) || [];
    const completedCount = steps.filter(isStepSummaryCompleted).length;
    const proposalIndex = hasMultipleProposals && plan?.proposalId ? proposalIndexById.get(plan.proposalId) : undefined;
    return {
      id: scopeId,
      title: scopeId === UNGROUPED_PLAN_SCOPE ? '独立步骤' : (plan?.title || '未命名方案'),
      accent: scopeId === UNGROUPED_PLAN_SCOPE ? '#64748B' : PLAN_SCOPE_ACCENTS[idx % PLAN_SCOPE_ACCENTS.length],
      adopted: !!plan?.adopted,
      branched: !!plan?.basedOn,
      proposalId: plan?.proposalId,
      proposalIndex,
      completedCount,
      totalCount: steps.length,
      steps,
    };
  });
}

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

function isZeroRefMediaGenMethod(tool?: string, model?: string, referenceCount = 0): boolean {
  if (referenceCount > 0) return false;
  if (tool === 'generate_image' || tool === 'generate_video' || tool === 'generate_minimax_video' || tool === 'generate_first_last_frame_video') {
    return true;
  }
  return /(?:gpt-image|imagen|flux|dall-e|midjourney|h3-video|minimax|veo|kling|seedance|runway|sora)/i.test(model || '');
}

function collectMethodInputs(
  referenceIds: string[],
  inputNodeIds: string[],
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
  suppressUnreferencedMedia = false,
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
    // Match turn-canvas rule: if explicit referenceIds exist OR step is a 0-ref media-gen step, skip unreferenced media nodes.
    if (isMedia && (referenceIds.length > 0 || suppressUnreferencedMedia)) continue;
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
  const planById = new Map((graph.plans || []).map(plan => [plan.id, plan]));
  const stepIndexByPlan = new Map<string, number>();
  const steps = graph.nodes.filter(node => node.kind === 'step');
  return steps.map((step, index) => {
    const scopeKey = step.planId || UNGROUPED_PLAN_SCOPE;
    const planStepIndex = stepIndexByPlan.get(scopeKey) || 0;
    stepIndexByPlan.set(scopeKey, planStepIndex + 1);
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
    const refIds = method?.referenceIds || [];
    const suppressUnreferencedMedia = isZeroRefMediaGenMethod(
      typeof method?.parameters?.tool === 'string' ? method.parameters.tool : undefined,
      method?.model,
      refIds.length,
    );
    const inputs = collectMethodInputs(refIds, inputNodeIds, graph, sources, suppressUnreferencedMedia);
    const ownerPlan = step.planId ? planById.get(step.planId) : undefined;
    return {
      step,
      index,
      planId: step.planId,
      planTitle: ownerPlan?.title,
      proposalId: ownerPlan?.proposalId,
      planStepIndex,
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
            <img src={generatedImagePreview(inp.url)} alt="" className="lab-split-input-thumb" />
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
  onQualityCheck,
  checkingImages,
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
  checkingImages?: ReadonlySet<string>;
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
                {artifact.mediaType === 'image' && artifact.status === 'completed' && onQualityCheck && (
                  <button type="button" className="lab-dual-btn" disabled={busy || checkingImages?.has(artifact.id)} onClick={() => onQualityCheck(artifact)}>
                    <ShieldCheck size={12} />{checkingImages?.has(artifact.id) ? '质检中…' : artifact.qualityCheck ? '重新质检' : '图片质检'}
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
                <strong>{stepSummary?.step.preparing ? '准备中' : isRunning ? '执行中' : completedCount > 0 ? '已完成' : routeReadinessLabels[route.readiness]}</strong>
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
                  <span>{stepSummary?.step.preparing ? '准备中…' : isRunning ? '执行中…' : completedCount > 0 ? '重新执行此路线' : '执行此路线'}</span>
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
                  <span>{stepSummary?.step.preparing ? '准备中…' : isRunning ? '执行中…' : '执行此步骤'}</span>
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
                          : <img src={generatedImagePreview(firstMedia.url!)} alt={firstMedia.title} />}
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
                      <span>{item.step.preparing ? '准备中' : experimentStatusLabels[item.step.status]}</span>
                    </div>
                  )}
                </div>

                <div className="lab-step-overview-body">
                  <h4 className="lab-step-overview-title" title={item.step.title}>{item.step.title}</h4>
                  <div className="lab-step-overview-meta">
                    <span className="lab-step-model-tag" title={item.modelLabel}>{item.modelLabel}</span>
                    <span className="lab-step-meta-right">
                      <span className={`lab-step-status-text ${statusClass}`}>
                        {item.step.preparing ? '准备中' : isRunning ? '执行中' : experimentStatusLabels[item.step.status]}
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

/* ==================== Compact O(1)-Width Route Scope Dropdown ==================== */
export function RouteScopeDropdown({
  planGroups,
  proposalGroups,
  planScope,
  onPlanScope,
  totalCount,
  completedCount,
  allLabel = '全部',
  fullWidth = false,
  theme = 'light',
}: {
  planGroups: PlanScopeGroup[];
  proposalGroups?: ProposalScopeGroup[];
  planScope: string;
  onPlanScope: (scope: string) => void;
  totalCount: number;
  completedCount?: number;
  allLabel?: string;
  fullWidth?: boolean;
  theme?: ResolvedTheme;
}) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; minWidth: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isProposalScope = planScope.startsWith(PROPOSAL_SCOPE_PREFIX);
  const activeProposal = isProposalScope ? proposalGroups?.find(item => item.scopeId === planScope) : undefined;
  const activePlan = !isProposalScope && planScope ? planGroups.find(group => group.id === planScope) : undefined;
  const hasMultipleProposals = !!(proposalGroups && proposalGroups.length > 1);

  const groupedPlansByProposal = useMemo(() => {
    if (!hasMultipleProposals) return [{ key: 'all', heading: `按单条路线（${planGroups.length}）`, groups: planGroups }];
    const buckets = new Map<number, PlanScopeGroup[]>();
    const ungrouped: PlanScopeGroup[] = [];
    for (const group of planGroups) {
      if (group.proposalIndex) {
        const list = buckets.get(group.proposalIndex) || [];
        list.push(group);
        buckets.set(group.proposalIndex, list);
      } else {
        ungrouped.push(group);
      }
    }
    const sections: Array<{ key: string; heading: string; groups: PlanScopeGroup[] }> = [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([proposalIndex, groups]) => ({
        key: `proposal-${proposalIndex}`,
        heading: `提案 ${proposalIndex} 路线（${groups.length}）`,
        groups,
      }));
    if (ungrouped.length) {
      sections.push({ key: 'other', heading: `其他路线（${ungrouped.length}）`, groups: ungrouped });
    }
    return sections;
  }, [planGroups, hasMultipleProposals]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = pageRect(el);
    const { width: viewportWidth, height: viewportHeight } = pageViewport();
    const minWidth = Math.min(Math.max(Math.round(rect.width), 268), Math.max(200, viewportWidth - 16));
    const left = Math.max(8, Math.min(Math.round(rect.left), viewportWidth - minWidth - 8));
    const spaceBelow = viewportHeight - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    if (spaceBelow < 210 && spaceAbove > spaceBelow) {
      const maxHeight = Math.min(380, Math.max(160, Math.floor(spaceAbove)));
      setMenuPos({ top: Math.max(8, Math.round(rect.top - Math.min(maxHeight, 320) - 6)), left, minWidth, maxHeight });
      return;
    }
    const maxHeight = Math.min(380, Math.max(180, Math.floor(spaceBelow)));
    setMenuPos({ top: Math.round(rect.bottom + 6), left, minWidth, maxHeight });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onResize = () => updatePosition();
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      updatePosition();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, updatePosition]);

  const handleSelect = (nextScope: string) => {
    onPlanScope(nextScope === planScope && nextScope !== '' ? '' : nextScope);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const triggerLabel = activeProposal
    ? `提案 ${activeProposal.proposalIndex}`
    : activePlan
      ? activePlan.title
      : allLabel;
  const triggerCount = activeProposal
    ? `${activeProposal.completedCount}/${activeProposal.totalCount}`
    : activePlan
      ? `${activePlan.completedCount}/${activePlan.totalCount}`
      : completedCount !== undefined
        ? `${completedCount}/${totalCount}`
        : `${totalCount}`;
  const triggerTooltip = activeProposal
    ? `当前筛选：提案 ${activeProposal.proposalIndex}（${activeProposal.planCount} 条路线，${activeProposal.completedCount}/${activeProposal.totalCount}）`
    : activePlan
      ? `当前筛选：${activePlan.title}（${activePlan.completedCount}/${activePlan.totalCount}）`
      : `筛选提案与路线（共 ${planGroups.length} 条路线，${totalCount} 项）`;

  return (
    <div className={`lab-scope-dropdown${fullWidth ? ' is-full-width' : ''}${open ? ' is-open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className={`lab-scope-dropdown-trigger${planScope ? ' is-filtered' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={triggerTooltip}
        onClick={() => setOpen(current => !current)}
      >
        {activePlan ? (
          <span className="lab-plan-scope-dot" style={{ background: activePlan.accent }} aria-hidden="true" />
        ) : (
          <LayoutGrid size={13} className="lab-scope-dropdown-icon" aria-hidden="true" />
        )}
        <span className="lab-scope-dropdown-label">{triggerLabel}</span>
        <span className="lab-scope-dropdown-count">{triggerCount}</span>
        <ChevronDown size={13} className="lab-scope-dropdown-chevron" aria-hidden="true" />
      </button>
      {open && menuPos && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          className="lab-scope-dropdown-menu"
          data-theme={theme}
          role="listbox"
          aria-label="按提案与路线筛选"
          style={{
            top: `${menuPos.top}px`,
            left: `${menuPos.left}px`,
            minWidth: `${menuPos.minWidth}px`,
            maxHeight: `${menuPos.maxHeight}px`,
          }}
        >
          <button
            type="button"
            role="option"
            aria-selected={!planScope}
            className={`lab-scope-dropdown-item${!planScope ? ' is-selected' : ''}`}
            onClick={() => handleSelect('')}
          >
            <LayoutGrid size={13} className="lab-scope-dropdown-icon" aria-hidden="true" />
            <span className="lab-scope-dropdown-item-text">
              <strong>{allLabel}</strong>
              <small>{planGroups.length} 条路线</small>
            </span>
            <span className="lab-scope-dropdown-meta">
              {completedCount !== undefined ? `${completedCount}/${totalCount}` : totalCount}
            </span>
            {!planScope && <Check size={13} className="lab-scope-dropdown-check" aria-hidden="true" />}
          </button>
          {hasMultipleProposals && proposalGroups && (
            <div className="lab-scope-dropdown-section" role="group" aria-label="按提案轮次">
              <div className="lab-scope-dropdown-heading">按提案轮次</div>
              {proposalGroups.map(proposalItem => {
                const selected = planScope === proposalItem.scopeId;
                return (
                  <button
                    type="button"
                    role="option"
                    key={proposalItem.scopeId}
                    aria-selected={selected}
                    className={`lab-scope-dropdown-item${selected ? ' is-selected' : ''}`}
                    onClick={() => handleSelect(proposalItem.scopeId)}
                  >
                    <GitBranch size={13} className="lab-scope-dropdown-icon" aria-hidden="true" />
                    <span className="lab-scope-dropdown-item-text">
                      <strong>提案 {proposalItem.proposalIndex}</strong>
                      <small>{proposalItem.planCount} 条路线</small>
                    </span>
                    <span className="lab-scope-dropdown-meta">{proposalItem.completedCount}/{proposalItem.totalCount}</span>
                    {selected && <Check size={13} className="lab-scope-dropdown-check" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
          {groupedPlansByProposal.map(section => (
            <div key={section.key} className="lab-scope-dropdown-section" role="group" aria-label={section.heading}>
              <div className="lab-scope-dropdown-heading">{section.heading}</div>
              {section.groups.map(group => {
                const selected = planScope === group.id;
                return (
                  <button
                    type="button"
                    role="option"
                    key={group.id}
                    aria-selected={selected}
                    className={`lab-scope-dropdown-item${selected ? ' is-selected' : ''}`}
                    title={group.title}
                    onClick={() => handleSelect(group.id)}
                  >
                    <span className="lab-plan-scope-dot" style={{ background: group.accent }} aria-hidden="true" />
                    <span className="lab-scope-dropdown-item-text">
                      <strong>{group.title}</strong>
                      {group.adopted && <small className="is-adopted">已采用</small>}
                    </span>
                    <span className="lab-scope-dropdown-meta">{group.completedCount}/{group.totalCount}</span>
                    {selected && <Check size={13} className="lab-scope-dropdown-check" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ==================== Left Collapsible Tree Filter Drawer ==================== */
export function ExperimentTreeFilterDrawer({
  summaries, planGroups, proposalGroups, planScope = '', onPlanScope, filter, currentStepId, hasVideoContext, taxonomy, allSteps, onClose, onFilter, previewByRun, onOpenCodeRun, theme = 'light',
}: {
  summaries: DualStepSummary[];
  planGroups?: PlanScopeGroup[];
  proposalGroups?: ProposalScopeGroup[];
  planScope?: string;
  onPlanScope?: (scope: string) => void;
  filter: TurnFilter;
  currentStepId?: string;
  hasVideoContext: boolean;
  taxonomy?: CanvasUnitTaxonomy;
  allSteps: ReactNode;
  onClose: () => void;
  onFilter: (filter: TurnFilter) => void;
  previewByRun: ReadonlyMap<string, { model: string; adopted?: boolean }>;
  onOpenCodeRun: (id: string) => void;
  theme?: ResolvedTheme;
}) {
  const craft = filter && 'craft' in filter ? filter.craft : undefined;
  const hasMultiplePlans = !!(planGroups && planGroups.length > 1);
  const isProposalScope = planScope.startsWith(PROPOSAL_SCOPE_PREFIX);
  const scopedProposalId = isProposalScope ? planScope.slice(PROPOSAL_SCOPE_PREFIX.length) : '';
  const visiblePlanGroups = useMemo(() => {
    if (!planGroups) return [];
    if (!isProposalScope) return planGroups;
    return planGroups.filter(group => group.proposalId === scopedProposalId);
  }, [planGroups, isProposalScope, scopedProposalId]);
  const scopedSummaries = useMemo(() => {
    if (!planScope) return summaries;
    return summaries.filter(item => matchesPlanScope(item, planScope));
  }, [summaries, planScope]);
  const completedSummaryCount = useMemo(() => summaries.filter(isStepSummaryCompleted).length, [summaries]);
  const filterItems = useMemo(() => {
    const counts = new Map<BracketCraftKind, number>();
    for (const item of scopedSummaries) counts.set(item.craftKind, (counts.get(item.craftKind) || 0) + 1);
    return counts.size > 1 ? [...counts] : [];
  }, [scopedSummaries]);
  const activeSingleGroup = !isProposalScope && planScope ? planGroups?.find(group => group.id === planScope) : undefined;

  const renderStepRow = (item: DualStepSummary, groupStepCount: number) => {
    const { step } = item;
    const active = !!filter && 'stepId' in filter && filter.stepId === step.id;
    const hasCompletedArtifact = item.artifacts.some(a => a.status === 'completed' && (!!a.url || !!a.content.trim()));
    const effectiveStatus = step.status === 'planned' && hasCompletedArtifact ? 'completed' : step.status;
    const hasPendingDraft = step.status === 'planned' && hasCompletedArtifact;
    const preview = step.runId && effectiveStatus === 'completed' ? previewByRun.get(step.runId) : undefined;
    const detail = preview?.model || (item.modelLabel !== step.title && item.modelLabel !== '待定模型' ? item.modelLabel : '');
    const displayCode = resolveStepDisplayNumber(item, groupStepCount);
    return (
      <div key={step.id} className={`lab-step-row${active ? ' is-active' : ''}${step.id === currentStepId ? ' is-current' : ''}`} data-status={effectiveStatus}>
        <button type="button" className="lab-dual-step-item" aria-pressed={active}
          onClick={() => onFilter({ stepId: step.id })} title={step.title}>
          <span className="lab-dual-step-top">
            <span className="lab-dual-step-code">{displayCode}</span>
            <span className="lab-step-state" data-status={effectiveStatus}>
              {effectiveStatus === 'completed' ? <Check size={13} /> : effectiveStatus === 'running'
                ? <LoaderCircle size={12} className="lab-spin" /> : effectiveStatus === 'failed' ? <AlertCircle size={12} /> : null}
              {experimentStatusLabels[effectiveStatus]}
            </span>
          </span>
          <span className="lab-dual-step-title">{step.title}</span>
          {(preview || detail || item.craftKind !== 'general' || hasPendingDraft) && (
            <span className="lab-dual-step-sub">{[preview ? 'Code Lab' : item.craftKind !== 'general' ? item.craftLabel : '',
              detail, hasPendingDraft ? '含未执行草稿' : '', preview?.adopted ? '已采纳' : ''].filter(Boolean).join(' · ')}</span>
          )}
        </button>
        {preview && <button type="button" className="lab-step-preview" title="预览网页" aria-label={`预览网页 · ${step.title}`}
          onClick={() => onOpenCodeRun(step.runId!)}><Eye size={16} /></button>}
      </div>
    );
  };

  return (
    <aside className="lab-dual-tree" aria-label={taxonomy?.listLabel || '步骤列表'}>
      <div className="lab-dual-tree-head">
        {hasMultiplePlans && planGroups && onPlanScope ? (
          <RouteScopeDropdown
            planGroups={planGroups}
            proposalGroups={proposalGroups}
            planScope={planScope}
            onPlanScope={onPlanScope}
            totalCount={summaries.length}
            completedCount={completedSummaryCount}
            allLabel={taxonomy?.allLabel || '全部'}
            fullWidth
            theme={theme}
          />
        ) : (
          allSteps
        )}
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
        {hasMultiplePlans && (!planScope || isProposalScope) ? (
          visiblePlanGroups.map(group => {
            const visibleSteps = group.steps.filter(item => !craft || item.craftKind === craft);
            if (!visibleSteps.length) return null;
            return (
              <section key={group.id} className="lab-plan-group" style={{ '--plan-accent': group.accent } as CSSProperties} aria-label={group.title}>
                <button
                  type="button"
                  className="lab-plan-group-head"
                  onClick={() => onPlanScope?.(group.id)}
                  title={`仅查看「${group.title}」（${group.completedCount}/${group.totalCount}）`}
                >
                  <span className="lab-plan-scope-dot" style={{ background: group.accent }} aria-hidden="true" />
                  <span className="lab-plan-group-title">{group.title}</span>
                  {group.proposalIndex && !isProposalScope && <span className="lab-plan-round-tag">提案 {group.proposalIndex}</span>}
                  {group.adopted && <Check size={11} className="lab-plan-group-adopted" aria-label="已采用" />}
                  <span className="lab-plan-group-count">{group.completedCount}/{group.totalCount}</span>
                </button>
                <div className="lab-plan-group-steps">
                  {visibleSteps.map(item => renderStepRow(item, group.totalCount))}
                </div>
              </section>
            );
          })
        ) : (
          scopedSummaries.filter(item => !craft || item.craftKind === craft).map(item => renderStepRow(item, activeSingleGroup?.totalCount ?? 1))
        )}
      </div>
    </aside>
  );
}
