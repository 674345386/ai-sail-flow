import { pageZoom } from './pageZoom';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Background, BackgroundVariant, Handle, MiniMap, Position, ReactFlow, applyNodeChanges, type Edge, type Node, type NodeProps, type NodeChange, type OnMove, type ReactFlowInstance } from '@xyflow/react';
import { AlertTriangle, ArrowDownToLine, ArrowRight, Bookmark, BookOpen, Boxes, Check, CheckCheck, ChevronDown, ChevronRight, Clapperboard, Code2, Copy, Crosshair, Ellipsis, ExternalLink, Eye, FileText, Film, GitBranch, GitFork as Github, Image, LayoutGrid, Link2, LoaderCircle, Map as MapIcon, Maximize2, MessagesSquare, Minus, Pencil, Play, Plus, RotateCcw, Save, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Unlink, Upload, Workflow, X, XCircle } from 'lucide-react';
import type { Project } from '../shared/domain';
import type { OrcaCodingArtifact } from '../shared/orca';
import { codePreviewHtml, codeThumbnail, withCodingResults } from './experiment-code-runs';
import { minimaxResolution } from '../shared/minimax-video';
import { activeExperimentMethod, assetRoleLabels, assetRoles, emptyExperiment, evaluateExperimentNodeDeletion, normalizeExperimentGraph, experimentKindLabels, experimentRecipes, experimentStatusLabels, type AssetRole, type ExperimentGraph, type ExperimentNode, type ExperimentOperation } from '../shared/experiment';
import { ExperimentComparisons, ExperimentMethodEditor, ExperimentPlanEditor, ExperimentRunDetails, type WorkbenchSource } from './ExperimentPlans';
import { api, downloadBlob } from './api';
import '@xyflow/react/dist/style.css';
import './experiment-workbench.css';
import { SkillReferenceBar } from './SkillAssetCenter';
import { ExperimentPolicyControl, ExperimentRoutes } from './ExperimentRoutes';
import { referenceSceneImages } from '../shared/agent-video-analysis';
import type { AgentMessageAction } from '../shared/agent-message';
import { applyLiveExecutionOverlay } from '../shared/experiment-live';
import { activeExperimentProposal, experimentLevel, experimentRoutePrompt, normalizeExperimentPolicy, type AgentTurnAction } from '../shared/experiment-planning';
import { resolveCanvasUnitTaxonomy } from './experiment-taxonomy';
import './experiment-routes.css';
import { completedPlanArtifact, experimentNodePresentation, type ExperimentNodePresentation } from './experiment-status';
import './experiment-canvas.css';
import './experiment-canvas-v2.css';
import './experiment-bracket.css';
import './experiment-theme.css';
import type { ResolvedTheme } from './intelligent-ui/theme';
import { ExperimentCanvasNode, type ExperimentCanvasFlowNode as FlowNode } from './ExperimentCanvasNode';
import { ExperimentBracketEdge, ExperimentBracketNode, ExperimentBracketZoneNode, type ExperimentBracketFlowNode, type ExperimentBracketZoneFlowNode } from './ExperimentBracketNode';
import ExperimentCanvasComposer from './ExperimentCanvasComposer';
import ExperimentCanvasContextMenu, { type CanvasContextMenuEntry } from './ExperimentCanvasContextMenu';
import { buildNodeContextMenuSpec, type NodeMenuAction, type NodeMenuIconName } from './experiment-node-menu';
import { MediaPreviewDialog, type PreviewMedia } from './MediaPreviewDialog';
import { addCanvasReference, canvasModels, canvasNodeRatio, canvasOutputKind, canvasReference, composerStep, selectedCanvasRelations, type CanvasModel, type CanvasStatus } from './experiment-canvas-model';
import { executionTurnCanvas, filterTurnCanvas, type TurnFilter, type TurnCanvasItem, type TurnPosition } from './experiment-turns';
import { buildBracketCanvas, graphHasVideoContext, type BracketNodeData } from './experiment-bracket';
import { buildPlanScopeGroups, buildProposalScopeGroups, ExperimentSplitWorkbench, ExperimentTreeFilterDrawer, isStepSummaryCompleted, matchesPlanScope, PROPOSAL_SCOPE_PREFIX, RouteScopeDropdown, summarizeExperimentSteps, UNGROUPED_PLAN_SCOPE } from './ExperimentDualViews';
import ExperimentCanvasOutlineRail, { type CanvasOutlineItem } from './ExperimentCanvasOutlineRail';
import type { SideChatSession, SideChatTarget } from '../shared/side-chat';

type CanvasFlowNode = FlowNode | ExperimentBracketFlowNode | ExperimentBracketZoneFlowNode;
// Leave the output port clear of the outline rail and the bottom toolbar.
const turnPadding = (showRail: boolean) => ({ left: '38px', right: showRail ? '98px' : '38px', top: '32px', bottom: '94px' } as const);
const nodeTypes = { experiment: ExperimentCanvasNode, bracket: ExperimentBracketNode, bracketZone: ExperimentBracketZoneNode };
const edgeTypes = { bracketEdge: ExperimentBracketEdge };
const recipeIcons = { 'video-production': Film, programmatic: Code2, 'talking-head': FileText, keyframes: Image, direct: Sparkles, grid: LayoutGrid, character: Film };
type Draft = Pick<ExperimentNode, 'title' | 'content' | 'description'>;

function WorkbenchPopover({ label, summary, children, className, closeOnAction = false }: {
  label: string; summary: ReactNode; children: ReactNode; className: string; closeOnAction?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (ref.current?.open && event.target instanceof Node && !ref.current.contains(event.target)) ref.current.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        event.preventDefault(); ref.current.open = false; ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, []);
  return <details ref={ref} className={`lab-toolbar-popover ${className}`}>
    <summary aria-label={label} title={label}>{summary}</summary>
    <div className="lab-toolbar-popover-panel" role="group" aria-label={label} onClick={event => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (closeOnAction && button && !button.disabled && ref.current) { ref.current.open = false; ref.current.querySelector('summary')?.focus(); }
    }}>{children}</div>
  </details>;
}

export default function ExperimentWorkbench({ project, graph: incoming, codingRuns, agentRunning = false, activeAction, onOpenCodeRun, onGraph, onDraft, onExecute, onExecuteAction, onPlanReference, onProjectUpdate, disabled = false, active = true, theme, themeStyle, workflowControls, workflowRequest = 0, canvasStatus, locateRequest, sideChats = [], sideChatOpen = false, sideChatCreating = false, onToggleSideChat, onCreateSideChat, onOpenSideChatForTarget }: {
  project: Project; graph?: ExperimentGraph; onGraph: (graph: ExperimentGraph) => void; onDraft: (text: string) => void; onExecute?: (text: string) => void; onExecuteAction?: (action: AgentTurnAction, meta: AgentMessageAction) => void; onProjectUpdate?: (project: Project) => void; disabled?: boolean; active?: boolean; theme: ResolvedTheme;
  themeStyle?: CSSProperties; workflowControls?: ReactNode; workflowRequest?: number;
  canvasStatus?: CanvasStatus;
  locateRequest?: { sourceId?: string; artifactId: string; url?: string; at: number } | null;
  codingRuns?: OrcaCodingArtifact[];
  agentRunning?: boolean;
  activeAction?: AgentMessageAction;
  onOpenCodeRun: (id: string) => void;
  sideChats?: SideChatSession[];
  sideChatOpen?: boolean;
  sideChatCreating?: boolean;
  onToggleSideChat?: () => void;
  onCreateSideChat?: (target?: SideChatTarget) => void;
  onOpenSideChatForTarget?: (target: SideChatTarget) => void;
  onPlanReference: (videoId: string, prompt: string) => void;
}) {
  const graph = useMemo(() => applyLiveExecutionOverlay(withCodingResults(normalizeExperimentGraph(incoming || emptyExperiment()), codingRuns), agentRunning, activeAction), [incoming, codingRuns, agentRunning, activeAction]);
  const previewByRun = useMemo(() => {
    const previews = new Map<string, { stepId: string; entry: string; model: string; summary: string; adopted?: boolean; thumbnail?: string }>();
    for (const run of codingRuns || []) {
      if (!run.stepId || run.status !== 'completed') continue;
      const html = codePreviewHtml(run);
      if (html) previews.set(run.runId, { stepId: run.stepId, entry: run.entryPath, model: run.model,
        summary: run.approach || run.title, adopted: run.adopted, thumbnail: codeThumbnail(html) });
    }
    return previews;
  }, [codingRuns]);
  const graphRef = useRef(graph);
  if (graph.revision >= graphRef.current.revision) graphRef.current = graph;
  const proposal = activeExperimentProposal(graph);
  const [view, setView] = useState<'routes' | 'execution'>(proposal ? proposal.selectedRouteIds.length ? 'execution' : 'routes' : graph.nodes.length ? 'execution' : 'routes');
  const [canvasMode, setCanvasMode] = useState<'split' | 'turns' | 'nodes'>('turns');
  const [splitSelection, setSplitSelection] = useState<BracketNodeData | null>(null);
  const [splitDrawerPct, setSplitDrawerPct] = useState(50);
  const [turnDrawerOpen, setTurnDrawerOpen] = useState(true);
  const [narrowCanvas, setNarrowCanvas] = useState(false);
  const [turnFilter, setTurnFilter] = useState<TurnFilter>(null);
  const overviewRequested = useRef(false);
  const startSplitResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const container = event.currentTarget.parentElement;
    if (!container) return;
    event.preventDefault();
    const rect = container.getBoundingClientRect();
    const onMove = (e: PointerEvent) => {
      const drawerPct = ((rect.right - e.clientX) / Math.max(rect.width, 1)) * 100;
      setSplitDrawerPct(Math.max(33, Math.min(67, Math.round(drawerPct * 10) / 10)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);
  useEffect(() => {
    if (!splitSelection || canvasMode !== 'split') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSplitSelection(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [splitSelection, canvasMode]);
  const [overviewFocus, setOverviewFocus] = useState<string>();
  const proposalCountRef = useRef(graph.proposals?.length || 0);
  useEffect(() => { if (graph.nodes.length && !proposal) setView('execution'); }, [!!graph.nodes.length]);
  useEffect(() => {
    const count = graph.proposals?.length || 0;
    const isNewProposal = count > proposalCountRef.current;
    proposalCountRef.current = count;
    if (proposal && isNewProposal) setView(proposal.selectedRouteIds.length ? 'execution' : 'routes');
  }, [proposal?.id, graph.proposals?.length]);
  const [selectedId, setSelectedId] = useState<string>();
  const [planId, setPlanId] = useState('');
  const plan = graph.plans?.find(item => item.id === planId);
  const selected = graph.nodes.find(n => n.id === selectedId);
  const composerTarget = composerStep(graph, selected);
  const selectedPresentation = selected && experimentNodePresentation(selected, graph);
  const untouchedAlternative = !!plan?.basedOn && !graph.runs?.some(run => run.planId === plan.id);
  const originalOutput = untouchedAlternative ? completedPlanArtifact(graph, plan?.basedOn, true) : undefined;
  const [nodes, setNodes] = useState<CanvasFlowNode[]>([]);
  const [checkingImages, setCheckingImages] = useState<ReadonlySet<string>>(new Set());
  const [working, setWorking] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [drawer, setDrawer] = useState<'recipes' | 'skill' | 'templates' | 'save' | 'plan' | 'compare' | 'methods' | null>(null);
  useEffect(() => { if (drawer) setView('execution'); }, [drawer]);
  void workflowControls; void workflowRequest; void onPlanReference;
  const workingRef = useRef(false);
  const [skillURL, setSkillURL] = useState(''), [skillPath, setSkillPath] = useState(''), [choices, setChoices] = useState<string[]>([]);
  const [templateTitle, setTemplateTitle] = useState('');
  const [draft, setDraft] = useState<Draft>({ title: '', content: '', description: '' });
  const [methodDirty, setMethodDirty] = useState(false);
  const [editRevision, setEditRevision] = useState(0);
  const [sourceId, setSourceId] = useState('');
  // React Flow reads unscaled client coordinates. Apply the page scale through its own camera.
  const [graphScale, setGraphScale] = useState(pageZoom);
  useEffect(() => {
    const syncScale = () => setGraphScale(pageZoom());
    window.addEventListener('resize', syncScale);
    return () => window.removeEventListener('resize', syncScale);
  }, []);
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(true), [inspectorOpen, setInspectorOpen] = useState(false);
  const [models, setModels] = useState<CanvasModel[]>([]);
  const [naturalRatios, setNaturalRatios] = useState<Record<string, number>>({});
  const [activeTurnId, setActiveTurnId] = useState('');
  const [activeViewportOutlineId, setActiveViewportOutlineId] = useState('');
  const [selectedInstance, setSelectedInstance] = useState('');
  const [turnPositions, setTurnPositions] = useState<Record<string, TurnPosition>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(`sail-turn-positions:${project.id}`) || '{}');
      return Object.fromEntries(Object.entries(stored).filter(([, value]) => value && typeof value === 'object' && Number.isFinite((value as TurnPosition).x) && Number.isFinite((value as TurnPosition).y))) as Record<string, TurnPosition>;
    } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem(`sail-turn-positions:${project.id}`, JSON.stringify(turnPositions)); } catch { /* The canvas remains usable without storage. */ } }, [project.id, turnPositions]);
  const initialTurnFit = useRef(false);
  const [contextMenu, setContextMenu] = useState<
    | { surface: 'pane'; x: number; y: number; flowPos: { x: number; y: number } }
    | { surface: 'node'; x: number; y: number; flowNodeId: string; canonicalId?: string; turnEntry?: TurnCanvasItem }
    | { surface: 'edge'; x: number; y: number; edgeId: string; source: string; target: string }
    | null
  >(null);
  const paneUploadRef = useRef<HTMLInputElement>(null);
  const paneUploadPosRef = useRef<{ x: number; y: number } | null>(null);
  const [droppedReference, setDroppedReference] = useState<{ nodeId: string; at: number }>();
  const [preview, setPreview] = useState<string | PreviewMedia>();
  const viewportElement = useRef<HTMLDivElement>(null);
  const turnNavRef = useRef<HTMLElement>(null);
  const canvasActions = useRef({ menu: (_target: { flowNodeId: string; canonicalId?: string; turnEntry?: TurnCanvasItem }, _point: { x: number; y: number }) => {}, size: (_id: string, _width: number, _height: number) => {}, resize: (_id: string, _width: number, _ratio: number, _position: { x: number; y: number }) => {} });
  const flow = useRef<ReactFlowInstance<CanvasFlowNode> | null>(null);
  const fittingOutline = useRef(false);
  const fittingTimer = useRef<number | undefined>(undefined);
  const busy = working || disabled;
  const dirty = !!selected && Object.entries(draft).some(([key, value]) => selected[key as keyof Draft] !== value);
  const conflict = !!selected && selected.revision !== editRevision;
  const sources = useMemo<WorkbenchSource[]>(() => [
    ...(graph.files || []).map(a => ({ id: a.id, title: a.title, url: a.url, mediaType: a.mediaType })),
    ...project.assets.map(a => ({ id: a.id, title: a.name, url: a.url, mediaType: a.mime.startsWith('image/') ? 'image' as const : a.mime.startsWith('video/') ? 'video' as const : 'text' as const })),
    ...(project.storyboardGrids || []).map(a => ({ id: a.id, title: `${a.start}–${a.end} 秒连续分镜`, url: a.url, mediaType: 'image' as const })),
    ...(project.productionStoryboards || []).map(a => ({ id: a.id, title: `${a.start}–${a.end} 秒制作故事板`, url: a.url, mediaType: 'image' as const })),
    ...referenceSceneImages(project.referenceSceneTable).map(a => ({ id: a.id, title: a.name, url: a.url, mediaType: 'image' as const })),
    ...(project.videoProductionPlan?.scenes || []).flatMap(scene => (scene.originalFrames || []).map(a => ({ id: a.id, title: scene.title, url: a.url, mediaType: 'image' as const }))),
    ...(project.agentImages || []).map(a => ({ id: a.id, title: `图片 · ${a.prompt.slice(0, 45)}`, url: a.url, mediaType: 'image' as const, referenceAvailable: a.status === 'completed' })),
    ...project.generatedVideos.map(a => ({ id: a.id, title: `视频 · ${a.prompt.slice(0, 45)}`, url: a.url, mediaType: 'video' as const })),
    ...(project.composedVideos || []).map(a => ({ id: a.id, title: '剪辑成片', url: a.url, mediaType: 'video' as const })),
    ...graph.nodes.filter(node => !!node.sourceId && !!node.url && (node.mediaType === 'image' || node.mediaType === 'video')).map(node => ({ id: node.sourceId!, title: node.title, url: node.url, mediaType: node.mediaType!, referenceAvailable: node.status === 'completed' })),
  ].filter((source, index, all) => all.findIndex(item => item.id === source.id) === index), [graph.files, graph.nodes, project.assets, project.storyboardGrids, project.productionStoryboards, project.referenceSceneTable, project.videoProductionPlan, project.agentImages, project.generatedVideos, project.composedVideos]);
  const turnCanvas = useMemo(() => executionTurnCanvas(graph, project, sources, naturalRatios, turnPositions), [graph, project, sources, naturalRatios, turnPositions]);
  const hasVideoContext = useMemo(() => graphHasVideoContext(graph, project), [graph, project]);
  const bracketCanvas = useMemo(() => buildBracketCanvas(graph, project, sources), [graph, project, sources]);
  const [activePlanScope, setActivePlanScope] = useState('');
  const stepSummaries = useMemo(() => summarizeExperimentSteps(graph, sources, hasVideoContext), [graph, sources, hasVideoContext]);
  const planGroups = useMemo(() => buildPlanScopeGroups(graph, stepSummaries), [graph, stepSummaries]);
  const proposalGroups = useMemo(() => buildProposalScopeGroups(planGroups), [planGroups]);
  const activePlanGroup = useMemo(() => activePlanScope ? planGroups.find(group => group.id === activePlanScope) : undefined, [planGroups, activePlanScope]);
  const activeProposalGroup = useMemo(() => activePlanScope.startsWith(PROPOSAL_SCOPE_PREFIX) ? proposalGroups.find(group => group.scopeId === activePlanScope) : undefined, [proposalGroups, activePlanScope]);
  const scopedStepSummaries = useMemo(() => {
    if (!activePlanScope) return stepSummaries;
    return stepSummaries.filter(item => matchesPlanScope(item, activePlanScope));
  }, [stepSummaries, activePlanScope]);
  const taxonomy = useMemo(() => resolveCanvasUnitTaxonomy(graph, stepSummaries.map(item => item.step)), [graph, stepSummaries]);
  const stepCraftById = useMemo(() => new Map(stepSummaries.map(item => [item.step.id, item.craftKind])), [stepSummaries]);
  const filteredTurnCanvas = useMemo(() => filterTurnCanvas(turnCanvas, turnFilter, stepCraftById, activePlanScope), [turnCanvas, turnFilter, stepCraftById, activePlanScope]);
  const bracketMode = canvasMode === 'split';
  const turnMode = canvasMode === 'turns' && turnCanvas.turns.length > 0;
  const turnStepFilterId = turnFilter && 'stepId' in turnFilter ? turnFilter.stepId : '';
  const turnCraftFilter = turnFilter && 'craft' in turnFilter ? turnFilter.craft : 'all';
  const hasRepeatedSteps = new Set(filteredTurnCanvas.turns.map(turn => turn.stepId)).size < filteredTurnCanvas.turns.length;
  useEffect(() => {
    const isValidScope = planGroups.some(group => group.id === activePlanScope)
      || proposalGroups.some(group => group.scopeId === activePlanScope);
    if (activePlanScope && (planGroups.length <= 1 || !isValidScope)) {
      setActivePlanScope('');
    }
  }, [activePlanScope, planGroups, proposalGroups]);
  useEffect(() => {
    if (turnFilter && !filteredTurnCanvas.turns.length) setTurnFilter(null);
  }, [turnFilter, filteredTurnCanvas.turns.length]);
  useEffect(() => {
    const viewport = viewportElement.current;
    if (!viewport || !turnMode || view !== 'execution' || !active) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width && (width < 760) !== narrowCanvas) {
        setNarrowCanvas(width < 760);
        setTurnDrawerOpen(width >= 760);
      }
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [turnMode, view, active, narrowCanvas]);
  const related = useMemo(() => {
    if (selectedId) return selectedCanvasRelations(graph, selectedId);
    if (!plan) return undefined;
    const ids = new Set(graph.nodes.filter(node => node.planId === plan.id).map(node => node.id));
    const visit = (id: string) => { const node = graph.nodes.find(item => item.id === id); for (const input of node?.inputs || []) if (!ids.has(input)) { ids.add(input); visit(input); } };
    [...ids].forEach(visit);
    for (const node of graph.nodes) if (node.sourceId && graph.nodes.some(step => step.planId === plan.id && step.methods?.some(method => method.referenceIds.includes(node.sourceId!)))) ids.add(node.id);
    return ids;
  }, [graph.nodes, plan, selectedId]);
  const outlineItems = useMemo<CanvasOutlineItem[]>(() => {
    if (turnMode) {
      return filteredTurnCanvas.turns.map(turn => {
        const entries = filteredTurnCanvas.items.filter(item => item.turnId === turn.id);
        const minY = entries.length ? Math.min(...entries.map(item => item.position.y)) : 0;
        const maxY = entries.length ? Math.max(...entries.map(item => item.position.y + (item.role === 'heading' ? 72 : item.width / Math.max(item.ratio, 0.2) + 78))) : minY + 360;
        return {
          id: turn.id,
          label: `Turn ${turn.index}`,
          badge: turn.draftOfTurnIndex ? '草稿' : turn.retryAttempt ? `系统重试 #${turn.retryAttempt}` : undefined,
          isRetry: !!turn.retryAttempt,
          title: planGroups.length > 1 && !activePlanScope && turn.planTitle ? `${turn.title} · ${turn.planTitle}` : turn.title,
          minY,
          maxY,
        };
      });
    }
    const visibleNodes = (plan && related ? graph.nodes.filter(node => related.has(node.id)) : graph.nodes)
      .slice()
      .sort((a, b) => (a.position.y - b.position.y) || (a.position.x - b.position.x));
    return visibleNodes.map(node => ({
      id: node.id,
      label: experimentKindLabels[node.kind],
      title: node.title || node.id,
      minY: node.position.y,
      maxY: node.position.y + 260,
    }));
  }, [turnMode, filteredTurnCanvas, planGroups.length, activePlanScope, plan, related, graph.nodes]);
  const activeOutlineId = turnMode
    ? (outlineItems.some(item => item.id === activeTurnId) ? activeTurnId : outlineItems[0]?.id || '')
    : (selectedId && outlineItems.some(item => item.id === selectedId) ? selectedId : activeViewportOutlineId || outlineItems[0]?.id || '');
  useEffect(() => () => window.clearTimeout(fittingTimer.current), []);
  useEffect(() => {
    if (!turnMode || !activeOutlineId) return;
    const button = turnNavRef.current?.querySelector<HTMLButtonElement>(`button[data-turn-id="${CSS.escape(activeOutlineId)}"]`);
    button?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [turnMode, activeOutlineId, turnDrawerOpen, view]);
  const syncOutlineFromViewport = useCallback((viewport: { x: number; y: number; zoom: number }) => {
    if (!outlineItems.length) return;
    const height = viewportElement.current?.getBoundingClientRect().height || 600;
    const focusY = (height * 0.38 - viewport.y) / Math.max(viewport.zoom, 0.1);
    let matched = outlineItems.find(item => focusY >= item.minY - 60 && focusY <= item.maxY + 60);
    if (!matched) {
      let bestDist = Infinity;
      for (const item of outlineItems) {
        const dist = Math.abs((item.minY + item.maxY) / 2 - focusY);
        if (dist < bestDist) { bestDist = dist; matched = item; }
      }
    }
    if (!matched) return;
    if (turnMode) setActiveTurnId(current => current === matched!.id ? current : matched!.id);
    else setActiveViewportOutlineId(current => current === matched!.id ? current : matched!.id);
  }, [outlineItems, turnMode]);
  const handleOutlineSelect = useCallback((id: string, source: 'scroll' | 'click' = 'click') => {
    const turn = turnMode ? filteredTurnCanvas.turns.find(item => item.id === id) : undefined;
    if (turnMode && !turn) return;
    if (turn) setActiveTurnId(id);
    else setActiveViewportOutlineId(id);
    setSelectedId(undefined);
    setSelectedInstance('');
    setDrawer(null);
    const instance = flow.current;
    const container = viewportElement.current;
    if (!instance) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reducedMotion ? 0 : source === 'scroll' ? 140 : 220;
    window.clearTimeout(fittingTimer.current);
    fittingOutline.current = true;
    fittingTimer.current = window.setTimeout(() => { fittingOutline.current = false; }, duration + 80);
    if (turn) {
      // React Flow measures the pane excluding the sidebar and any open inspector.
      void instance.fitView({ nodes: turn.nodeIds.map(id => ({ id })), padding: turnPadding(filteredTurnCanvas.turns.length > 1), maxZoom: pageZoom(), duration });
      return;
    }
    const node = instance.getNode(id);
    if (container && node) {
      const width = node.measured?.width || Number(node.style?.width) || 266;
      const height = node.measured?.height || 260;
      const scale = pageZoom();
      const zoom = Math.max(.65 * scale, Math.min(scale, instance.getViewport().zoom));
      const bounds = container.getBoundingClientRect();
      const x = bounds.width * .5 - (node.position.x + width / 2) * zoom;
      const y = Math.max(56 * scale, bounds.height * .42 - height * zoom / 2) - node.position.y * zoom;
      void instance.setViewport({ x, y, zoom }, { duration });
    }
  }, [turnMode, filteredTurnCanvas]);
  const handleCanvasMove: OnMove = (event, viewport) => {
    if (event || !fittingOutline.current) syncOutlineFromViewport(viewport);
  };
  const handleCanvasMoveEnd: OnMove = (event, viewport) => {
    setCanvasZoom(viewport.zoom / pageZoom());
    handleCanvasMove(event, viewport);
    window.clearTimeout(fittingTimer.current);
    fittingOutline.current = false;
  };
  useEffect(() => {
    const previewFor = (node: ExperimentNode) => {
      const code = node.kind === 'artifact' && node.runId ? previewByRun.get(node.runId) : undefined;
      if (!code?.stepId || !node.inputs.includes(code.stepId)) return;
      return { ...code, open: () => onOpenCodeRun(node.runId!) };
    };
    if (bracketMode) {
      const zoneNodes: ExperimentBracketZoneFlowNode[] = bracketCanvas.zones.map(zone => ({
        id: zone.id,
        type: 'bracketZone',
        position: zone.position,
        style: { width: zone.width, height: zone.height, pointerEvents: 'none' },
        zIndex: -1,
        selectable: false,
        draggable: false,
        connectable: false,
        focusable: false,
        data: zone,
      }));
      const cardNodes: ExperimentBracketFlowNode[] = bracketCanvas.nodes.map(entry => ({
        id: entry.id,
        type: 'bracket',
        position: entry.position,
        style: { width: entry.width },
        draggable: false,
        connectable: false,
        selected: splitSelection ? (splitSelection.canonicalNodeId ? splitSelection.canonicalNodeId === entry.data.canonicalNodeId && splitSelection.stage === entry.data.stage : splitSelection.title === entry.data.title && splitSelection.stage === entry.data.stage) : !!entry.data.canonicalNodeId && entry.data.canonicalNodeId === selectedId,
        data: {
          ...entry.data,
          onSelect: () => {
            setSplitSelection(entry.data);
            if (entry.data.canonicalNodeId) setSelectedId(entry.data.canonicalNodeId);
          },
          onPreview: entry.data.previewUrl && entry.data.canonicalNodeId ? () => setPreview(entry.data.canonicalNodeId!) : undefined,
          onPreviewMedia: media => setPreview(media),
          onRetry: (() => {
            const retryStepId = entry.data.stepId || (entry.data.stage === 'execution' ? entry.data.canonicalNodeId : undefined);
            const failed = entry.data.execState === 'failed' || entry.data.failed;
            return failed && retryStepId ? () => requestStep(false, retryStepId) : undefined;
          })(),
        },
      }));
      setNodes([...zoneNodes, ...cardNodes]);
      return;
    }
    if (turnMode) {
      const runningTurnIds = new Set(
        filteredTurnCanvas.turns.filter(turn => turn.runStatus === 'running').map(turn => turn.id),
      );
      for (const entry of filteredTurnCanvas.items) {
        if (entry.item.preparing || entry.item.status === 'running') runningTurnIds.add(entry.turnId);
      }
      const shouldDimTurns = filteredTurnCanvas.turns.length > 1 && !!activeOutlineId;
      setNodes(previous => filteredTurnCanvas.items.map(entry => {
        const old = previous.find(node => node.id === entry.id);
        const isDimmed = shouldDimTurns && entry.turnId !== activeOutlineId && !runningTurnIds.has(entry.turnId);
        return { id: entry.id, type: 'experiment', position: old?.dragging ? old.position : entry.position, style: { width: entry.width }, selectable: entry.role !== 'heading', draggable: entry.role !== 'heading', connectable: entry.role !== 'heading', data: {
          item: entry.item, codePreview: entry.role === 'output' ? previewFor(entry.item) : undefined, ratio: entry.ratio, role: entry.role, inputKind: entry.inputKind, inputRole: entry.inputRole, referenceId: entry.canonicalId || entry.item.sourceId,
          retryAttempt: entry.retryAttempt, retryOfTurnIndex: entry.retryOfTurnIndex,
          dimmed: isDimmed,
          presentation: entry.role === 'input' ? { label: entry.inputKind === 'reference' ? (entry.item.mediaType === 'video' ? '参考视频' : '参考图') : '上游输入' } : experimentNodePresentation(entry.item, graph, project.generatedVideos.find(video => video.id === entry.item.sourceId)),
          onOpenCompleted: (id: string) => { setSelectedId(id); setInspectorOpen(false); setComposerOpen(true); },
          onRetryStep: (entry.role === 'output' || entry.role === 'step') && entry.item.status === 'failed' && entry.stepId ? () => requestStep(false, entry.stepId) : undefined,
          onPreview: () => setPreview(entry.id),
          onNextMenu: (_id: string, point: { x: number; y: number }) => { setActiveTurnId(entry.turnId); setSelectedInstance(entry.id); if (entry.canonicalId || entry.role === 'output') setSelectedId(entry.canonicalId || entry.stepId); canvasActions.current.menu({ flowNodeId: entry.id, canonicalId: entry.canonicalId || (entry.role === 'output' ? entry.stepId : undefined), turnEntry: entry }, point); },
          onMediaSize: (_id: string, width: number, height: number) => { canvasActions.current.size(entry.id, width, height); canvasActions.current.size(entry.item.sourceId || entry.item.id, width, height); },
          onResize: (_id: string, width: number, ratio: number, position: { x: number; y: number }) => setTurnPositions(current => ({ ...current, [entry.id]: { ...position, width, ratio } })),
          methodTitle: entry.role === 'output'
            ? filteredTurnCanvas.turns.find(turn => turn.id === entry.turnId)?.method.title
            : entry.item.runId
              ? graph.runs?.find(run => run.id === entry.item.runId)?.method.title
              : undefined,
          adopted: entry.role === 'output' && graph.plans?.some(value => value.adopted && value.selectedArtifactId === entry.canonicalId),
        }, selected: entry.id === selectedInstance };
      }));
      return;
    }
    setNodes(previous => graph.nodes.map(item => {
    const old = previous.find(node => node.id === item.id), ratio = canvasNodeRatio(item, graph, project, naturalRatios[item.id]);
    const producer = item.kind === 'artifact' ? graph.nodes.find(node => node.kind === 'step' && item.inputs.includes(node.id)) : undefined;
    const mediaType = item.mediaType || (producer ? canvasOutputKind(graph, producer) : undefined);
    const displayed = mediaType === item.mediaType ? item : { ...item, mediaType };
    const visual = !!item.url && ['image', 'video'].includes(mediaType || '') || item.kind === 'artifact' && !item.content && ['image', 'video'].includes(mediaType || '');
    const width = item.display?.width || (visual ? ratio > 1.3 ? 320 : ratio < .8 ? 220 : 266 : 266);
    const retryStepId = item.status === 'failed' ? (item.kind === 'step' ? item.id : producer?.id) : undefined;
    return { id: item.id, type: 'experiment', position: old?.dragging ? old.position : item.position, style: { width }, data: { item: displayed, codePreview: previewFor(displayed), ratio, presentation: experimentNodePresentation(item, graph, project.generatedVideos.find(video => video.id === item.sourceId)),
      onOpenCompleted: (id: string) => { setSelectedId(id); setDrawer(null); setComposerOpen(true); setInspectorOpen(false); }, onRetryStep: retryStepId ? () => requestStep(false, retryStepId) : undefined, onPreview: setPreview,
      onNextMenu: (id, point) => { setSelectedId(id); canvasActions.current.menu({ flowNodeId: id, canonicalId: id }, point); }, onMediaSize: (id, w, h) => canvasActions.current.size(id, w, h), onResize: (id, w, r, position) => canvasActions.current.resize(id, w, r, position),
      planTitle: graph.plans?.find(value => value.id === item.planId)?.title, methodTitle: graph.runs?.find(run => run.id === item.runId)?.method.title,
      dimmed: !!related && !related.has(item.id), related: !!related?.has(item.id), adopted: graph.plans?.some(value => value.adopted && value.selectedArtifactId === item.id) }, selected: item.id === selectedId };
    }));
  }, [graph.nodes, graph.plans, graph.runs, selectedId, related, naturalRatios, project.assets, project.agentImages, project.generatedVideos, turnMode, filteredTurnCanvas, activeOutlineId, bracketMode, bracketCanvas, splitSelection, proposal, selectedInstance, previewByRun, onOpenCodeRun]);
  useEffect(() => {
    if (canvasStatus) {
      setModels(canvasModels(canvasStatus));
      return;
    }
    let live = true;
    void api<CanvasStatus>('/api/status').then(status => { if (live) setModels(canvasModels(status)); }).catch(() => {});
    return () => { live = false; };
  }, [canvasStatus]);

  const reloadEditor = useCallback((node: ExperimentNode) => { setDraft({ title: node.title, content: node.content, description: node.description }); setEditRevision(node.revision); setSourceId(''); }, []);
  useEffect(() => { const node = graph.nodes.find(n => n.id === selectedId); if (node) reloadEditor(node); }, [selectedId, reloadEditor]);
  useEffect(() => { if (selected && !dirty && selected.revision !== editRevision) reloadEditor(selected); }, [selected?.revision, dirty, editRevision, reloadEditor]);
  useEffect(() => { if (selected?.planId) setPlanId(selected.planId); setMethodDirty(false); }, [selectedId, selected?.planId]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer); }, [notice]);
  const initialViewportFitRef = useRef<string>('');
  useEffect(() => {
    if (view !== 'execution') { initialViewportFitRef.current = ''; return; }
    if (!active || (!graph.nodes.length && !(bracketMode && bracketCanvas.nodes.length))) return;
    const fitScopeKey = `${project.id}:${canvasMode}:${turnMode}:${activePlanScope}:${turnCraftFilter}:${turnStepFilterId}:${turnDrawerOpen}`;
    if (initialViewportFitRef.current === fitScopeKey && (!turnMode || initialTurnFit.current)) return;
    const timer = setTimeout(() => {
      if (!flow.current) return;
      if (turnMode && !overviewRequested.current) {
        const turn = filteredTurnCanvas.turns.find(item => item.id === activeTurnId)
          || (turnStepFilterId ? filteredTurnCanvas.turns.at(-1) : filteredTurnCanvas.turns[0]);
        if (!turn) return;
        void flow.current.fitView({ nodes: turn.nodeIds.map(id => ({ id })), padding: turnPadding(filteredTurnCanvas.turns.length > 1), maxZoom: pageZoom(), duration: 0 });
        setActiveTurnId(turn.id);
      } else {
        void flow.current.fitView({ padding: turnMode ? turnPadding(filteredTurnCanvas.turns.length > 1) : .18, duration: 0, maxZoom: pageZoom() });
      }
      overviewRequested.current = false;
      initialTurnFit.current = turnMode;
      initialViewportFitRef.current = fitScopeKey;
    }, 100);
    return () => clearTimeout(timer);
  }, [active, view, project.id, canvasMode, graph.nodes.length, turnMode, bracketMode, bracketCanvas.nodes.length, filteredTurnCanvas.turns.length, activePlanScope, turnCraftFilter, turnStepFilterId, turnDrawerOpen]);
  useEffect(() => {
    if (!overviewFocus) return;
    if (turnMode && turnFilter && !filteredTurnCanvas.items.some(item => item.stepId === overviewFocus || item.canonicalId === overviewFocus)) {
      setTurnFilter(null);
      return;
    }
    const timer = setTimeout(() => {
      const owned = turnCanvas.turns.filter(turn => turn.stepId === overviewFocus).at(-1);
      const ids = turnMode ? turnCanvas.items.filter(item => item.role === 'output' && (item.canonicalId === overviewFocus || item.turnId === owned?.id)).map(item => ({ id: item.id })) : [{ id: overviewFocus }];
      void flow.current?.fitView({ nodes: ids, padding: .45, minZoom: .65 * pageZoom(), maxZoom: pageZoom(), duration: 0 }); setOverviewFocus(undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [overviewFocus, canvasMode, turnFilter]);
  const lastHandledLocateRef = useRef(0);
  useEffect(() => {
    if (!locateRequest || locateRequest.at === lastHandledLocateRef.current) return;
    lastHandledLocateRef.current = locateRequest.at;
    setView('execution');
    setCanvasMode('turns');
    setDrawer(null);
    setInspectorOpen(false);
    setContextMenu(null);
    const matchesEntry = (entry: TurnCanvasItem) => {
      if (locateRequest.sourceId && (entry.item.sourceId === locateRequest.sourceId || entry.canonicalId === locateRequest.sourceId)) return true;
      if (locateRequest.url && entry.item.url === locateRequest.url) return true;
      return false;
    };
    const matchedOutput = turnCanvas.items.find(entry => entry.role === 'output' && matchesEntry(entry));
    const matchedAny = matchedOutput || turnCanvas.items.find(entry => entry.role !== 'heading' && matchesEntry(entry));
    const matchedGraphNode = graph.nodes.find(node =>
      (locateRequest.sourceId && (node.sourceId === locateRequest.sourceId || node.id === locateRequest.sourceId))
      || (locateRequest.url && node.url === locateRequest.url),
    );
    if (matchedAny) {
      const targetTurn = turnCanvas.turns.find(t => t.id === matchedAny.turnId);
      const targetScope = targetTurn?.planId || UNGROUPED_PLAN_SCOPE;
      if (activePlanScope && activePlanScope !== targetScope) {
        setActivePlanScope(planGroups.some(group => group.id === targetScope) ? targetScope : '');
      }
      if (turnFilter && !filteredTurnCanvas.items.some(item => item.id === matchedAny.id)) {
        setTurnFilter(null);
      }
      setActiveTurnId(matchedAny.turnId);
      setSelectedInstance(matchedAny.id);
      if (matchedAny.canonicalId || matchedAny.stepId) setSelectedId(matchedAny.canonicalId || matchedAny.stepId);
      const focusIds = targetTurn ? targetTurn.nodeIds.map(id => ({ id })) : [{ id: matchedAny.id }];
      window.setTimeout(() => {
        void flow.current?.fitView({ nodes: focusIds, padding: turnPadding(turnCanvas.turns.length > 1), maxZoom: pageZoom(), duration: 240 });
      }, 140);
      setNotice(`已定位到画布：${targetTurn ? `Turn ${targetTurn.index} · ${targetTurn.title}` : matchedAny.item.title}`);
    } else if (matchedGraphNode) {
      if (activePlanScope && activePlanScope !== (matchedGraphNode.planId || UNGROUPED_PLAN_SCOPE)) {
        setActivePlanScope('');
      }
      setTurnFilter(null);
      setSelectedId(matchedGraphNode.id);
      setOverviewFocus(matchedGraphNode.id);
      setNotice(`已定位到画布节点：${matchedGraphNode.title}`);
    } else {
      setNotice('该素材暂未绑定到当前执行画布中的具体节点。');
    }
  }, [locateRequest?.at]);
  const run = async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    if (workingRef.current) return;
    workingRef.current = true; setWorking(true); setError('');
    try { return await work(); } catch (failure) { setError(failure instanceof Error ? failure.message : '操作未完成，请重试。'); return undefined; }
    finally { workingRef.current = false; setWorking(false); }
  };
  const saveOperation = async (operation: ExperimentOperation) => {
    const updated = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment`, { method: 'POST', body: JSON.stringify({ ...operation, expectedRevision: graphRef.current.revision }) });
    graphRef.current = updated; onGraph(updated); return updated;
  };
  const mutate = (operation: ExperimentOperation) => run(() => saveOperation(operation));
  const selectNode = (id: string) => { setSelectedId(id); setDrawer(null); setComposerOpen(true); setInspectorOpen(false); setContextMenu(null); };
  const openNodeMenu = (target: { flowNodeId: string; canonicalId?: string; turnEntry?: TurnCanvasItem }, point: { x: number; y: number }) => {
    if (busy) return;
    const bounds = viewportElement.current?.getBoundingClientRect(); if (!bounds) return;
    setContextMenu({ surface: 'node', x: point.x - bounds.left, y: point.y - bounds.top, flowNodeId: target.flowNodeId, canonicalId: target.canonicalId, turnEntry: target.turnEntry });
  };
  const nextFrom = async (id: string, kind: 'image' | 'video' | 'step') => {
    setContextMenu(null);
    const updated = await mutate({ op: 'canvas-next', sourceId: id, kind, model: models.find(item => item.kind === kind)?.id || '' });
    if (updated) { const next = updated.nodes.filter(node => node.kind === 'step').at(-1); if (next) { selectNode(next.id); setOverviewFocus(next.id); setPlanId(next.planId || ''); setNotice('已创建创作草稿并带入素材。写好要求后点击生成。'); } }
  };
  const proposeFromNode = (id: string) => {
    const node = graphRef.current.nodes.find(item => item.id === id);
    setContextMenu(null);
    if (!node) return;
    const isVideo = node.mediaType === 'video';
    const refInfo = node.sourceId ? `（sourceId：${node.sourceId}，节点：${node.id}）` : `（节点：${node.id}）`;
    const continuationExamples = isVideo
      ? '抽尾帧续拍下一镜 / 局部重绘替换 / 混剪包装合成'
      : hasVideoContext
        ? '以此图作为首帧生成视频 / 拓展多镜头分镜 / 风格精修延展'
        : '风格精修延展 / 局部细节重绘 / 拓展系列配图';
    const prompt = `基于画布已有产物「${node.title}」${refInfo}继续往下创作。\n请先读取 get_creative${hasVideoContext ? '，按需通过 read_experiment_method 读取匹配的内置制作 Skill（builtin://<id>）' : ''}，并使用 update_experiment（op: "propose-routes"）提出 2–3 条差异化延续路线（例如：${continuationExamples}），将这份产物作为上游输入连线。保留已有节点与结果；在由用户选择模式下等待我勾选路线后再执行。`;
    if (onExecute) { onExecute(prompt); setNotice('已让 Agent 基于当前产物规划下一轮路线提案。'); }
    else { onDraft(prompt); setNotice('延续提案指令已填入对话输入框。'); }
  };
  const backtrackProposalForNode = async (id: string) => {
    const node = graphRef.current.nodes.find(item => item.id === id);
    const owner = graphRef.current.plans?.find(item => item.id === node?.planId);
    setContextMenu(null);
    if (owner?.proposalId && owner.proposalId !== graphRef.current.activeProposalId) {
      await mutate({ op: 'switch-proposal', proposalId: owner.proposalId });
    }
    setDrawer(null);
    setView('routes');
  };
  const pinnedAssets = useMemo(() => graph.nodes.filter(node => !!node.assetRole), [graph.nodes]);
  const completedImageIds = useMemo(() => sources.filter(item => item.mediaType === 'image' && item.url && item.referenceAvailable !== false).map(item => item.id), [sources]);
  const buildAnimatic = () => run(async () => {
    if (completedImageIds.length < 2) throw new Error('至少需要 2 张已完成图片才能合成 Animatic 动态预演。');
    const frameIds = completedImageIds.slice(0, 12);
    const result = await api<{ graph: ExperimentGraph; duration: number; frameCount: number }>(`/api/projects/${project.id}/agent/experiment/animatic`, { method: 'POST', body: JSON.stringify({ frameIds, aspectRatio: project.market.aspectRatio === '9:16' ? '9:16' : '16:9' }) });
    graphRef.current = result.graph;
    onGraph(result.graph);
    setView('execution');
    setNotice(`已本地生成 Animatic 动态预演（${result.frameCount} 镜 · ${result.duration.toFixed(1)}s），确认节奏后再跑视频模型。`);
  });
  const requestQualityCheck = async (node: ExperimentNode) => {
    if (node.mediaType === 'image') {
      if (checkingImages.has(node.id)) return;
      setCheckingImages(current => new Set(current).add(node.id));
      setError('');
      setNotice('正在质检这张图片，可继续其他创作。');
      try {
        const updated = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment/image-quality`, {
          method: 'POST', body: JSON.stringify({ nodeId: node.id, sourceId: node.sourceId, revision: node.revision, runId: node.runId, checkedAt: node.qualityCheck?.checkedAt }),
        });
        if (updated.revision > graphRef.current.revision) {
          graphRef.current = updated;
          onGraph(updated);
        }
        setNotice(`「${node.title}」质检完成。`);
      } catch (failure) {
        setNotice('');
        setError(failure instanceof Error ? failure.message : '图片质检未完成，原图已保留。');
      } finally {
        setCheckingImages(current => { const next = new Set(current); next.delete(node.id); return next; });
      }
      return;
    }
    const prompt = `请对画布产物「${node.title}」（nodeId：${node.id}${node.sourceId ? `，sourceId：${node.sourceId}` : ''}）做一次 VLM 抽帧质检。\n1. 调用 inspect_artifact_quality（nodeId: "${node.id}"）抽取首/中/尾关键帧；\n2. 从主体一致性、画面畸变、构图与运镜贴合度给出客观评估；\n3. 调用 update_experiment（op: "quality-check", nodeId: "${node.id}"）保存结构化质检结果（pass/warn/fail、0-100 分数、问题清单和修复建议），不要自动提交重跑。`;
    if (onExecute) { onExecute(prompt); setNotice('已让 Agent 抽取关键帧并执行 VLM 质检。'); }
    else { onDraft(prompt); setNotice('质检指令已填入对话输入框。'); }
  };
  const repairFromQualityCheck = (node: ExperimentNode) => {
    const qc = node.qualityCheck;
    if (!qc) return;
    const isVideo = node.mediaType === 'video';
    const producerStep = graphRef.current.nodes.find(item => item.kind === 'step' && node.inputs.includes(item.id));
    const actionName = isVideo ? '单镜定向修复重跑' : '定向重绘修复';
    const prompt = `请根据产物「${node.title}」（nodeId：${node.id}）的质检报告做${actionName}。\n质检评分：${Math.round(qc.score)}/100（${qc.status}）\n问题清单：${qc.issues.join('；') || qc.summary}\n修复建议：${qc.suggestion || '优化提示词与参考图约束后重跑'}\n${producerStep ? `请基于上游步骤「${producerStep.title}」（stepId：${producerStep.id}）用 branch-method 创建改进方法，保留旧产物作为对照，再重新生成。` : '请针对上述问题创建改进分支并重新生成，保留原产物作为对照。'}`;
    if (onExecute) { onExecute(prompt); setNotice(`已将质检修复指令交给 Agent 执行${actionName}。`); }
    else { onDraft(prompt); setNotice('质检修复指令已填入对话输入框。'); }
  };
  const connectFrom = async (sourceId: string, targetId: string, slot: 'auto' | 'first_frame' | 'last_frame' = 'auto') => {
    const current = graphRef.current, target = current.nodes.find(node => node.id === targetId), method = target && activeExperimentMethod(target);
    if (!method || sourceId === targetId) return;
    const reference = canvasReference(current, sourceId, sources);
    const wired = reference ? addCanvasReference(method, reference, slot) : undefined;
    const next = wired ? wired.method : { ...method, inputs: [...new Set([...method.inputs, sourceId])] };
    const updated = await mutate({ op: 'method', stepId: targetId, method: next });
    if (updated) {
      selectNode(targetId);
      const slotNotice = wired?.assignedSlot === 'first_frame'
        ? '已连接为「首帧」输入（可继续拉线绑定尾帧）。'
        : wired?.assignedSlot === 'last_frame'
          ? '已连接为「尾帧」输入（首尾帧已就绪）。'
          : wired
            ? `已连接为「参考图 #${next.referenceIds.length}」。`
            : '已连接为「上游输入」。';
      setNotice(slotNotice);
    }
  };
  const organize = () => { if (bracketMode) { fit(); return; } if (turnMode) { setTurnPositions({}); return; } void mutate({ op: 'layout', dimensions: (flow.current?.getNodes() || []).map(node => ({ id: node.id, width: node.measured?.width || Number(node.style?.width) || 266, height: node.measured?.height || 266 })) }); };
  const uploadReferenceAt = onProjectUpdate ? async (file: File, flowPos?: { x: number; y: number }): Promise<WorkbenchSource | undefined> => {
    const existingIds = new Set(project.assets.map(old => old.id));
    const body = new FormData(); body.append('file', file);
    const updated = await api<Project>(`/api/projects/${project.id}/assets/product`, { method: 'POST', body });
    onProjectUpdate(updated);
    const asset = updated.assets.find(item => !existingIds.has(item.id) && item.kind === 'product') || updated.assets.filter(item => item.kind === 'product').at(-1);
    if (!asset) throw new Error('素材已上传，请重新打开素材列表。');
    try {
      const nodeId = crypto.randomUUID();
      const pos = flowPos || { x: (selected?.position.x || 0) - 390, y: (selected?.position.y || 0) + 340 };
      await saveOperation({ op: 'upsert', nodes: [{ id: nodeId, kind: 'asset', title: asset.name.slice(0, 120), sourceId: asset.id, status: 'completed', description: '', prompt: '', content: '', method: '', inputs: [], position: pos }] });
      const bound = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment/bind`, { method: 'POST', body: JSON.stringify({ stepId: nodeId, sourceId: asset.id }) });
      graphRef.current = bound; onGraph(bound);
      if (flowPos) { selectNode(nodeId); setNotice('已上传参考图并放置到画布。'); }
    } catch { /* Even if the graph revision is busy during an active run, the uploaded asset is ready to reference. */ }
    return { id: asset.id, title: asset.name, url: asset.url, mediaType: 'image' as const, referenceAvailable: true };
  } : undefined;
  const uploadReference = uploadReferenceAt ? (file: File) => uploadReferenceAt(file) : undefined;
  const replaceAsset = onProjectUpdate ? async (assetNodeId: string, file: File): Promise<void> => {
    const existingIds = new Set(project.assets.map(old => old.id));
    const body = new FormData(); body.append('file', file);
    const updated = await api<Project>(`/api/projects/${project.id}/assets/product`, { method: 'POST', body });
    onProjectUpdate(updated);
    const asset = updated.assets.find(item => !existingIds.has(item.id) && item.kind === 'product') || updated.assets.filter(item => item.kind === 'product').at(-1);
    if (!asset) throw new Error('新图片已上传，请刷新素材列表后重试。');
    const bound = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment/bind`, { method: 'POST', body: JSON.stringify({ stepId: assetNodeId, sourceId: asset.id }) });
    graphRef.current = bound; onGraph(bound);
    setNotice('已替换为新图片，受影响的下游步骤将提示更新。');
  } : undefined;
  canvasActions.current = { menu: openNodeMenu, size: (id, width, height) => {
    if (!width || !height) return; const ratio = Math.max(.1, Math.min(10, width / height));
    setNaturalRatios(previous => previous[id] === ratio ? previous : { ...previous, [id]: ratio });
  }, resize: (id, width, aspectRatio, position) => { if (!busy) void mutate({ op: 'resize', id, width: Math.max(160, Math.min(720, width)), aspectRatio: Math.max(.1, Math.min(10, aspectRatio)), position }); } };
  const branchPlan = async () => { if (!plan) return; const updated = await mutate({ op: 'branch-plan', planId: plan.id }); if (updated) { setPlanId(updated.plans!.at(-1)!.id); setSelectedId(undefined); setDrawer('plan'); setNotice('已创建尚未执行的备选方案，原方案与已有结果保留。'); } };
  const addPlan = async () => { const updated = await mutate({ op: 'plan', title: '新的制作方案', goal: '' }); if (updated) { setPlanId(updated.plans!.at(-1)!.id); setSelectedId(undefined); setDrawer('plan'); } };
  const fit = () => void flow.current?.fitView({ padding: turnMode ? turnPadding(filteredTurnCanvas.turns.length > 1) : .18, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240, maxZoom: pageZoom() });
  const focusFlowNode = useCallback((flowNodeId: string) => {
    if (!flow.current) return;
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220;
    void flow.current.fitView({ nodes: [{ id: flowNodeId }], padding: 0.42, minZoom: 0.65 * pageZoom(), maxZoom: 1.05 * pageZoom(), duration });
  }, []);
  const createNodeAt = async (kind: 'image' | 'video' | 'video-frames' | 'step', flowPos: { x: number; y: number }) => {
    const id = crypto.randomUUID();
    const methodId = crypto.randomUUID();
    const defaultModel = kind === 'video-frames'
      ? 'h3-video-frames'
      : kind === 'step'
        ? ''
        : (models.find(item => item.kind === kind)?.id || '');
    const title = kind === 'image' ? '图片创作' : kind === 'video-frames' ? '首尾帧视频' : kind === 'video' ? '视频创作' : '新的制作步骤';
    const methodTitle = kind === 'image' ? '图片创作' : kind === 'video-frames' ? '首尾帧视频' : kind === 'video' ? '视频创作' : '默认方法';
    const defaultParams: Record<string, string | number | boolean | null> = kind === 'video-frames' ? { duration: 6, resolution: '720p', aspectRatio: '16:9' } : {};
    const updated = await mutate({
      op: 'upsert',
      nodes: [{
        id,
        kind: 'step',
        title,
        method: methodTitle,
        description: '',
        prompt: '',
        content: '',
        status: 'planned',
        inputs: [],
        position: flowPos,
        methods: [{ id: methodId, title: methodTitle, description: '', prompt: '', inputs: [], referenceIds: [], model: defaultModel, parameters: defaultParams }],
        activeMethodId: methodId,
      }],
    });
    if (updated) {
      selectNode(id);
      setOverviewFocus(id);
      setNotice(kind === 'video-frames' ? '已创建「首尾帧视频」节点：从任意产物节点拖线过来，第 1 条自动绑定首帧、第 2 条自动绑定尾帧。' : `已在画布创建「${title}」节点，可从任意产物节点拖线连接作为输入。`);
    }
  };
  const duplicateNode = async (nodeId: string) => {
    const current = graphRef.current;
    const source = current.nodes.find(item => item.id === nodeId);
    if (!source) return;
    const newId = crypto.randomUUID();
    const methodMap = new Map((source.methods || []).map(m => [m.id, crypto.randomUUID()]));
    const clonedMethods = source.methods?.map(m => ({
      ...structuredClone(m),
      id: methodMap.get(m.id)!,
    }));
    const updated = await mutate({
      op: 'upsert',
      nodes: [{
        id: newId,
        planId: source.planId,
        kind: source.kind,
        title: `${source.title.slice(0, 112)} · 副本`,
        description: source.description,
        prompt: source.prompt,
        content: source.kind === 'artifact' ? '' : source.content,
        method: source.method,
        status: source.kind === 'asset' ? source.status : 'planned',
        inputs: [...source.inputs],
        sourceId: source.kind === 'asset' ? source.sourceId : undefined,
        position: { x: source.position.x + 56, y: source.position.y + 56 },
        ...(clonedMethods?.length ? { methods: clonedMethods, activeMethodId: source.activeMethodId ? methodMap.get(source.activeMethodId) : clonedMethods[0].id } : {}),
      }],
    });
    if (updated) {
      selectNode(newId);
      setOverviewFocus(newId);
      setNotice(`已复制节点「${source.title}」。`);
    }
  };
  const removeCanvasNode = async (nodeId: string, turnEntry?: TurnCanvasItem) => {
    const current = graphRef.current;
    const targetId = turnEntry?.role === 'output' ? (turnEntry.canonicalId || turnEntry.stepId) : nodeId;
    const pruneEmptyStep = turnEntry?.role === 'output';
    const decision = evaluateExperimentNodeDeletion(current, targetId, { pruneEmptyStep });
    if (!decision.deletable) {
      setNotice(decision.reasonCode === 'has-dependents' ? `${decision.reason}；可右键「重新生成」或创建备选方案。` : decision.reason);
      return;
    }
    const removed = await mutate({ op: 'remove', id: targetId, ...(pruneEmptyStep ? { pruneEmptyStep: true } : {}) });
    if (removed) {
      const removedIds = new Set(decision.cascadeNodeIds);
      if (selectedId && removedIds.has(selectedId)) {
        setSelectedId(undefined);
        setInspectorOpen(false);
      }
      if (turnEntry && selectedInstance === turnEntry.id) setSelectedInstance('');
      setNotice('已删除节点。');
    }
  };
  const disconnectEdge = async (source: string, target: string) => {
    const current = graphRef.current;
    if (turnMode) {
      const sourceEntry = turnCanvas.items.find(item => item.id === source);
      const targetEntry = turnCanvas.items.find(item => item.id === target);
      if (!sourceEntry || !targetEntry) return;
      const ownerTurn = turnCanvas.turns.find(t => t.id === targetEntry.turnId);
      if (ownerTurn?.runId) {
        setNotice('该轮次已有执行记录，无法断开历史输入连线；可右键创建备选方法后再调整。');
        return;
      }
      const step = current.nodes.find(n => n.id === targetEntry.stepId);
      const method = step && activeExperimentMethod(step);
      if (!step || !method) return;
      const refId = sourceEntry.item.sourceId;
      const canonId = sourceEntry.canonicalId;
      const nextMethod = {
        ...structuredClone(method),
        referenceIds: refId ? method.referenceIds.filter(id => id !== refId) : [...method.referenceIds],
        inputs: canonId ? method.inputs.filter(id => id !== canonId) : [...method.inputs],
      };
      const updated = await mutate({ op: 'method', stepId: step.id, method: nextMethod });
      if (updated) setNotice('已断开输入参考连线。');
      return;
    }
    const sourceNode = current.nodes.find(n => n.id === source);
    const targetNode = current.nodes.find(n => n.id === target);
    if (!targetNode) return;
    if (targetNode.kind === 'step') {
      const method = activeExperimentMethod(targetNode);
      if (method) {
        const nextMethod = {
          ...structuredClone(method),
          inputs: method.inputs.filter(id => id !== source),
          referenceIds: sourceNode?.sourceId ? method.referenceIds.filter(id => id !== sourceNode.sourceId) : [...method.referenceIds],
        };
        const updated = await mutate({ op: 'method', stepId: targetNode.id, method: nextMethod });
        if (updated) setNotice('已断开节点连线。');
        return;
      }
    }
    const updated = await mutate({ op: 'patch', id: targetNode.id, changes: { inputs: targetNode.inputs.filter(id => id !== source) } });
    if (updated) setNotice('已断开节点连线。');
  };
  useEffect(() => {
    if (!active || view !== 'execution' || bracketMode || busy || drawer || preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Backspace' && event.key !== 'Delete') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable || target.closest('input,textarea,select,[contenteditable="true"]'))) return;
      if (turnMode && selectedInstance) {
        const entry = turnCanvas.items.find(item => item.id === selectedInstance);
        if (entry && entry.role !== 'heading') {
          event.preventDefault();
          const id = entry.canonicalId || entry.stepId;
          void removeCanvasNode(id, entry);
        }
        return;
      }
      if (selectedId) {
        event.preventDefault();
        void removeCanvasNode(selectedId);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [active, view, bracketMode, busy, drawer, preview, turnMode, selectedInstance, selectedId, turnCanvas]);
  const addNode = async (fromSelection = true) => {
    const id = crypto.randomUUID(), point = flow.current?.screenToFlowPosition({ x: window.innerWidth * 0.58, y: window.innerHeight * 0.46 }) || { x: 0, y: 0 };
    const updated = await mutate({ op: 'upsert', nodes: [{ id, planId: plan?.id || selected?.planId, kind: 'step', title: '新的制作步骤', method: '', description: '', prompt: '', content: '', status: 'planned', inputs: fromSelection && selected ? [selected.id] : [], position: point }] });
    if (updated) { selectNode(id); setOverviewFocus(id); }
  };
  const addRecipe = async (recipe: typeof experimentRecipes[number]['id']) => {
    const updated = await mutate({ op: 'recipe', recipe });
    if (updated) { setPlanId(updated.plans!.at(-1)!.id); setDrawer('plan'); setNotice('已添加方案与制作路径，步骤将在实际执行后更新。'); }
  };
  const importSkill = () => run(async () => {
    const result = await api<{ graph?: ExperimentGraph; choices?: string[] }>(`/api/projects/${project.id}/agent/experiment/skill`, { method: 'POST', body: JSON.stringify({ url: skillURL, ...(skillPath ? { path: skillPath } : {}), ...(selected?.kind === 'skill' ? { nodeId: selected.id } : selected?.kind === 'step' ? { targetStepId: selected.id } : {}) }) });
    if (result.choices) { setChoices(result.choices); setNotice('仓库包含多个 Skill，请选择一个文件。'); return; }
    if (result.graph) { onGraph(result.graph); setDrawer(null); setChoices([]); setSkillPath(''); setNotice('Skill 已读取并固定版本，可以查看方法原文。'); }
  });
  const bind = () => run(async () => {
    if (!selected || !sourceId) return;
    const updated = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment/bind`, { method: 'POST', body: JSON.stringify({ stepId: selected.id, sourceId }) });
    onGraph(updated); setNotice('已连接真实素材与任务状态。');
  });
  const requestStep = (asDraft = false, requestedId = selectedId, currentGraph = graphRef.current) => {
    const node = currentGraph.nodes.find(item => item.id === requestedId);
    if (!node || node.kind !== 'step') return;
    const method = activeExperimentMethod(node), owner = currentGraph.plans?.find(item => item.id === node.planId);
    const resolution = method?.parameters.resolution;
    if (method?.model.startsWith('h3-video') && resolution !== undefined && !minimaxResolution.safeParse(resolution).success) {
      setSelectedId(node.id);
      setInspectorOpen(false);
      setComposerOpen(true);
      setNotice('请重新选择 H3 视频清晰度。');
      return;
    }
    const activeProposal = activeExperimentProposal(currentGraph);
    const ownerProposal = (owner?.proposalId ? currentGraph.proposals?.find(item => item.id === owner.proposalId) : undefined) || activeProposal;
    const route = ownerProposal?.routes.find(item => item.id === owner?.routeId);
    const expected = node.routeStepIndex === undefined ? undefined : route?.steps[node.routeStepIndex];
    const model = models.find(item => item.id === method?.model);
    const selectedRoute = !!ownerProposal && !!route && ownerProposal.selectedRouteIds.includes(route.id);
    const isManualCanvasStep = !owner || !owner.proposalId;
    const latestRun = [...(currentGraph.runs || [])].reverse().find(run => run.stepId === node.id && run.method.id === method?.id);
    const isFailedStep = node.status === 'failed' || latestRun?.status === 'failed';
    const needsProposal = !isFailedStep && !isManualCanvasStep && (!selectedRoute || !!model && !!expected && (model.tool !== expected.tool || !!expected.model && expected.model !== method?.model));
    if (!asDraft && !needsProposal && onExecuteAction) {
      const meta: AgentMessageAction = {
        kind: 'execute-step',
        title: `${isFailedStep ? '仅重试节点' : '仅执行节点'}：${node.title}`,
        summary: method?.model || node.method || route?.title,
        proposalId: ownerProposal?.id,
        routeIds: route ? [route.id] : undefined,
        stepId: node.id,
      };
      onExecuteAction({ type: 'execute-step', expectedRevision: currentGraph.revision, stepId: node.id, retry: isFailedStep, ...(node.status === 'completed' && !isFailedStep ? { regenerate: true } : {}) }, meta);
      setNotice(isFailedStep ? `正在重试「${node.title}」，其他步骤保持不变。` : `正在提交「${node.title}」。`);
      return;
    }
    const prompt = `${needsProposal ? '这是我从画布发起的新创作请求。请先按当前实验深度规划路线，保留已有草稿与结果；在由用户选择的模式下，发布提案并等待我选择后再执行。' : '请仅重试/执行当前这一个节点步骤，严禁重新提出路线提案或重跑其他已完成/未选路线。'}\n方案：${owner?.title || currentGraph.title}\n目标：${owner?.goal || node.description}\n当前步骤：「${node.title}」（stepId：${node.id}）。\n使用已保存的方法「${method?.title || node.method}」（methodId：${method?.id || ''}）。先读取 get_creative 和 read_experiment_node，核对参数、上游输入与参考图。${method?.prompt ? `\n原始创作要求（保持原文）：\n${method.prompt}` : ''}${method?.referenceIds.length ? `\n参考图 ID（按顺序）：${method.referenceIds.join('、')}` : ''}${method?.model ? `\n模型：${method.model}` : ''}${method ? `\n已保存参数：${JSON.stringify(method.parameters)}` : ''}\n${needsProposal ? '将这里的提示词、模型、参数和真实素材带入对应路线；引用不支持直接使用的视频时，先规划提帧或其他适用方法。' : '只执行这一个 stepId，生成时传入 stepId，并使用当前保存的方法与参数，不要调用 propose-routes。'}${owner?.basedOn ? '这是独立备选，保留原方案产物，不复用原产物冒充新结果。' : ''}新结果单独保留，缺少条件时说明。`;
    if (onExecute && !asDraft) { onExecute(prompt); setNotice(isFailedStep ? `已发起单节点重试：「${node.title}」。` : '已将当前步骤交给 Agent 执行。'); }
    else { onDraft(prompt); setNotice('任务已填入对话输入框，可以补充要求后发送。'); }
  };
  const executeProposalRoute = async (proposalId: string, routeId: string) => {
    const currentGraph = graphRef.current;
    const targetProposal = currentGraph.proposals?.find(item => item.id === proposalId);
    const targetRoute = targetProposal?.routes.find(item => item.id === routeId);
    if (!targetProposal || !targetRoute || busy) return;
    const mergedRouteIds = targetProposal.selectedRouteIds.includes(routeId)
      ? targetProposal.selectedRouteIds
      : [...targetProposal.selectedRouteIds, routeId];
    const updated = await mutate({ op: 'select-routes', proposalId, routeIds: mergedRouteIds });
    if (!updated) return;
    const nextProposal = updated.proposals?.find(item => item.id === proposalId) || targetProposal;
    const meta: AgentMessageAction = {
      kind: 'execute-routes',
      title: `执行路线：${targetRoute.title}`,
      summary: targetRoute.title,
      proposalId,
      routeIds: [routeId],
    };
    if (onExecuteAction) {
      onExecuteAction({ type: 'execute-routes', expectedRevision: updated.revision, proposalId, routeIds: [routeId] }, meta);
      setNotice(`已开始执行路线「${targetRoute.title}」。`);
      return;
    }
    const prompt = experimentRoutePrompt(nextProposal, updated?.plans || currentGraph.plans || []);
    if (onExecute) { onExecute(prompt); setNotice(`已开始执行路线「${targetRoute.title}」。`); }
    else { onDraft(prompt); setNotice('已将路线填入对话，发送后开始执行。'); }
  };
  const exportGraph = () => downloadBlob(new Blob([JSON.stringify({ format: 'sail-experiment-v2', project: { id: project.id, title: project.title }, ...graph }, null, 2)], { type: 'application/json' }), `sail-experiment-${project.id.slice(0, 8)}.json`);
  const completed = graph.nodes.filter(n => n.status === 'completed').length, stale = graph.nodes.filter(n => n.status === 'stale').length;
  const normalizedPolicy = normalizeExperimentPolicy(graph.policy);
  const policyName = normalizedPolicy.enabled ? `科学探索 · ${experimentLevel(normalizedPolicy.level).name}` : '快速模式';
  const previewNode = typeof preview === 'string'
    ? turnCanvas.items.find(entry => entry.id === preview)?.item || graph.nodes.find(node => node.id === preview)
    : undefined;
  const previewSource = typeof preview === 'string' && !previewNode
    ? sources.find(source => source.id === preview)
    : undefined;
  const previewMedia: PreviewMedia | undefined = typeof preview === 'object' ? preview
    : previewNode?.url ? { kind: previewNode.mediaType === 'video' ? 'video' : 'image', url: previewNode.url, title: previewNode.title }
    : previewSource?.url ? { kind: previewSource.mediaType === 'video' ? 'video' : 'image', url: previewSource.url, title: previewSource.title }
    : undefined;
  const onNodesChange = useCallback((changes: NodeChange<CanvasFlowNode>[]) => setNodes(current => applyNodeChanges(changes, current)), []);
  const openSideChatForNode = (node: ExperimentNode) => {
    onOpenSideChatForTarget?.({
      sourceId: node.sourceId,
      nodeId: node.id,
      title: node.title || '画布产物',
      url: node.url,
      mediaType: node.mediaType,
    });
  };
  void sideChats; void sideChatOpen; void sideChatCreating; void onToggleSideChat; void onCreateSideChat;

  const selectPlanScope = (nextScope: string) => {
    setActivePlanScope(nextScope);
    setPlanId(nextScope && nextScope !== UNGROUPED_PLAN_SCOPE && !nextScope.startsWith(PROPOSAL_SCOPE_PREFIX) ? nextScope : '');
    setSelectedId(undefined);
    setSelectedInstance('');
    setDrawer(null);
    setInspectorOpen(false);
    setContextMenu(null);
    if (!nextScope) {
      setTurnFilter(null);
    } else if (turnFilter && 'stepId' in turnFilter) {
      const targetSummary = stepSummaries.find(item => item.step.id === turnFilter.stepId);
      if (!targetSummary || !matchesPlanScope(targetSummary, nextScope)) setTurnFilter(null);
    }
    initialTurnFit.current = false;
    overviewRequested.current = true;
    setActiveTurnId('');
  };
  const selectTurnFilter = (filter: TurnFilter) => {
    setPlanId(filter && 'stepId' in filter ? graph.nodes.find(node => node.id === filter.stepId)?.planId || '' : (activePlanScope && activePlanScope !== UNGROUPED_PLAN_SCOPE && !activePlanScope.startsWith(PROPOSAL_SCOPE_PREFIX) ? activePlanScope : ''));
    setSelectedId(undefined);
    setSelectedInstance('');
    setDrawer(null);
    setInspectorOpen(false);
    setContextMenu(null);
    if (narrowCanvas) setTurnDrawerOpen(false);
    if (!filter && !turnFilter && !activePlanScope && view === 'execution' && !narrowCanvas) { fit(); return; }
    if (view === 'execution' && filter && 'stepId' in filter && filter.stepId === turnStepFilterId) {
      if (activeOutlineId) handleOutlineSelect(activeOutlineId);
      return;
    }
    initialTurnFit.current = false;
    overviewRequested.current = !filter;
    setActiveTurnId('');
    setTurnFilter(filter);
  };
  const isScopedOrFiltered = !!turnFilter || !!activePlanScope;
  const allSteps = (
    <button type="button" className="lab-turn-all" aria-pressed={!isScopedOrFiltered} title={taxonomy.fitAllTitle}
      onClick={() => {
        if (activePlanScope) setActivePlanScope('');
        selectTurnFilter(null);
      }}>
      <LayoutGrid size={14} />{isScopedOrFiltered ? taxonomy.showAllLabel : taxonomy.allLabel} <span>{isScopedOrFiltered ? `${scopedStepSummaries.length}/${stepSummaries.length}` : stepSummaries.length}</span>
    </button>
  );
  const openExecution = (result?: { stepId: string; id: string }) => {
    if (result && previewByRun.get(result.id)?.stepId === result.stepId) {
      onOpenCodeRun(result.id);
      return;
    }
    setView('execution');
    setCanvasMode('turns');
    if (result) {
      const targetStep = graph.nodes.find(node => node.id === result.stepId);
      const targetScope = targetStep?.planId || UNGROUPED_PLAN_SCOPE;
      if (activePlanScope && activePlanScope !== targetScope) {
        setActivePlanScope(planGroups.some(group => group.id === targetScope) ? targetScope : '');
      }
    }
    selectTurnFilter(result ? { stepId: result.stepId } : null);
    if (result) setActiveTurnId(turnCanvas.turns.find(turn => turn.runId === result.id)?.id || '');
  };
  const switchMode = (mode: 'turns' | 'nodes') => {
    if (mode === 'nodes' || mode === canvasMode) return;
    initialTurnFit.current = false;
    setSelectedId(undefined);
    setSelectedInstance('');
    setPlanId('');
    setDrawer(null);
    setContextMenu(null);
    setCanvasMode(mode);
  };

  return <section className={`experiment-workbench intelligent-ui-surface${view === 'execution' ? ' lab-media-canvas' : ''}`} data-theme={theme} style={themeStyle} aria-label="创作实验台">
    <header className="lab-toolbar">
      <nav className="lab-workbench-views" aria-label="实验台视图"><button type="button" aria-pressed={view === 'routes'} onClick={() => { setView('routes'); setDrawer(null); }}><GitBranch size={14} />路线提案{proposal && <span>{proposal.routes.length}</span>}</button><button type="button" aria-pressed={view === 'execution'} title={`${graph.nodes.length} 个节点`} onClick={() => setView('execution')}><Workflow size={14} />执行画布</button></nav>
      {view === 'execution' && turnCanvas.turns.length > 0 && (
        <div className="lab-canvas-mode-switch" role="group" aria-label="画布视图切换">
          <button type="button" aria-pressed={turnMode} onClick={() => switchMode('turns')}><LayoutGrid size={13} />{taxonomy.viewLabel}</button>
          <button type="button" disabled aria-disabled="true" aria-pressed={false} title="依赖图暂未开放"><GitBranch size={13} />依赖图</button>
        </div>
      )}
      {view === 'execution' && !!graph.nodes.length && <span className="lab-workbench-stats" role="status" title={activeProposalGroup ? `提案 ${activeProposalGroup.proposalIndex}` : activePlanGroup ? activePlanGroup.title : undefined}>
        {turnMode
          ? `${taxonomy.statsText(scopedStepSummaries.filter(isStepSummaryCompleted).length, scopedStepSummaries.length)}${activeProposalGroup ? ` · 提案 ${activeProposalGroup.proposalIndex}` : activePlanGroup ? ` · ${activePlanGroup.title}` : proposalGroups.length > 1 ? ` · ${proposalGroups.length} 轮提案（${proposalGroups.map(item => `提案${item.proposalIndex}:${item.totalCount}`).join(' / ')}）` : ''}`
          : <>{completed} 个节点已完成{stale > 0 && <span> · {stale} 需更新</span>}</>}
      </span>}
      <div className="lab-toolbar-actions">
        <WorkbenchPopover className="lab-settings-menu" label={`实验设置：${policyName}`} summary={<><SlidersHorizontal size={14} /><span>{policyName}</span><ChevronDown size={12} /></>}>
          <ExperimentPolicyControl graph={graph} busy={busy} mutate={mutate} />
          <SkillReferenceBar projectId={project.id} graph={graph} onGraph={onGraph} onDraft={onDraft} disabled={busy} />
        </WorkbenchPopover>
      </div>
    </header>
    {view === 'execution' && bracketMode ? (
      <div className={`lab-bracket-legend${splitSelection !== null ? ' has-split-drawer' : ''}`} role="region" aria-label="演进画布轮次与节点状态">
        <div className="lab-bracket-legend-group is-rounds" aria-label="轮次定位">
          <span className="lab-bracket-legend-heading">轮次</span>
          {bracketCanvas.zones.map((zone, idx) => (
            <span key={zone.id} className="lab-bracket-legend-round-item">
              {idx > 0 && <span className="lab-bracket-legend-arrow" aria-hidden="true">→</span>}
              <button
                type="button"
                className={`lab-bracket-legend-round${zone.isCurrentRound ? ' is-current' : ' is-prev'}`}
                title={`定位到${zone.title}（${zone.progressText}）`}
                onClick={() => void flow.current?.fitView({ nodes: zone.nodeIds.map(id => ({ id })), padding: 0.22, duration: 240, maxZoom: pageZoom() })}
              >
                <span className="lab-bracket-legend-dot" style={{ background: zone.isCurrentRound ? '#2563EB' : '#64748B' }} />
                <span>{zone.title}</span>
              </button>
            </span>
          ))}
        </div>
        <div className="lab-bracket-legend-group is-states" aria-label="节点状态图例">
          <span className="lab-bracket-legend-heading">状态</span>
          <span className="lab-bracket-state-key is-completed"><span className="lab-bracket-state-swatch" />已完成</span>
          <span className="lab-bracket-state-key is-running"><span className="lab-bracket-state-swatch" />运行中</span>
          <span className="lab-bracket-state-key is-failed"><span className="lab-bracket-state-swatch" />失败</span>
          <span className="lab-bracket-state-key is-pending"><span className="lab-bracket-state-swatch" />待执行</span>
          <span className="lab-bracket-state-key is-awaiting-output"><span className="lab-bracket-state-swatch" />待产出</span>
        </div>
      </div>
    ) : view === 'execution' && turnMode ? (
      (!turnDrawerOpen || hasRepeatedSteps) && <div className="lab-plan-navigation lab-turn-navigation">
        {!turnDrawerOpen && <>
          <button type="button" className="lab-turn-drawer-toggle" onClick={() => setTurnDrawerOpen(true)} title={taxonomy.expandListTitle}>
            <ChevronRight size={14} />{taxonomy.listLabel}
          </button>
          {planGroups.length > 1 && (
            <RouteScopeDropdown
              planGroups={planGroups}
              proposalGroups={proposalGroups}
              planScope={activePlanScope}
              onPlanScope={selectPlanScope}
              totalCount={stepSummaries.length}
              completedCount={stepSummaries.filter(isStepSummaryCompleted).length}
              allLabel={taxonomy.allLabel}
              theme={theme}
            />
          )}
          {turnFilter && allSteps}
        </>}
        <nav ref={turnNavRef} aria-label="尝试轮次">
          {filteredTurnCanvas.turns.map(turn => (
            <button type="button" key={turn.id} data-turn-id={turn.id} aria-pressed={activeOutlineId === turn.id}
              title={`Turn ${turn.index}${turn.draftOfTurnIndex ? '（未执行草稿）' : ''}${turn.planTitle ? ` · ${turn.planTitle}` : ''} · ${turn.title}`} onClick={() => handleOutlineSelect(turn.id)}>
              <span>Turn {turn.index}</span>
              {turn.draftOfTurnIndex ? <em className="lab-turn-pill-retry">草稿</em> : turn.retryAttempt ? <em className="lab-turn-pill-retry">系统重试 #{turn.retryAttempt}</em> : null}
              <small>{turn.title}</small>
            </button>
          ))}
        </nav>
      </div>
    ) : view === 'execution' && !!graph.plans?.length && <div className="lab-plan-navigation">
      <nav aria-label="制作方案"><button type="button" aria-pressed={!plan} onClick={() => setPlanId('')}>全部节点</button>{graph.plans.map(item => <button type="button" key={item.id} title={item.goal || item.title} aria-pressed={item.id === planId} onClick={() => { setPlanId(item.id); setSelectedId(undefined); }}>{item.adopted ? <Check size={13} /> : <GitBranch size={13} />}<span>{item.title}</span></button>)}</nav>
      <div className="lab-plan-actions">{plan && <button type="button" title={plan.goal || '方案详情'} aria-label="方案详情" onClick={() => setDrawer('plan')}><FileText size={13} /><span>方案详情</span></button>}<button type="button" aria-label="比较方案" title="比较方案" onClick={() => setDrawer('compare')}><GitBranch size={13} /><span>比较方案</span></button></div>
    </div>}
    {view === 'execution' && pinnedAssets.length > 0 && (
      <div className="lab-asset-bible-bar" role="region" aria-label="Asset Bible 共享资产圣经">
        <span className="lab-asset-bible-label"><Bookmark size={12} />资产圣经（{pinnedAssets.length}）</span>
        <div className="lab-asset-bible-list">
          {pinnedAssets.map(asset => (
            <div key={asset.id} className="lab-asset-bible-chip">
              <button type="button" onClick={() => selectNode(asset.id)} title={`${assetRoleLabels[asset.assetRole!]} · ${asset.title}`}>
                {asset.url && asset.mediaType === 'image' && <img src={asset.url} alt="" />}
                <strong>{assetRoleLabels[asset.assetRole!]}</strong>
                <span>{asset.title}</span>
              </button>
              {selected?.kind === 'step' && <button type="button" className="lab-asset-bible-attach" disabled={busy} title={`引用到「${selected.title}」`} onClick={() => void connectFrom(asset.id, selected.id)}>+ 引用</button>}
            </div>
          ))}
        </div>
      </div>
    )}
    {view === 'execution' && !turnMode && untouchedAlternative && <div className="lab-message" role="status"><GitBranch size={14} /><span>{originalOutput ? '当前查看的是尚未执行的备选方案，原方案已有完成结果。' : '当前查看的是备选方案，尚未产生执行记录。'}</span>{originalOutput && <button type="button" onClick={() => selectNode(originalOutput.id)}>查看原方案结果<ArrowRight size={13} /></button>}</div>}
    {error && <div className="lab-message lab-error" role="alert"><span>{error}</span><button type="button" aria-label="关闭错误提示" onClick={() => setError('')}><X size={14} /></button></div>}
    {notice && <div className="lab-message" role="status"><Check size={14} /><span>{notice}</span></div>}
    <div className="lab-workbench-body">
    {view === 'routes' ? <div className="lab-route-stage"><ExperimentRoutes graph={graph} busy={busy} mutate={mutate} onDraft={onDraft} onExecute={onExecute} onExecuteAction={onExecuteAction} onExecution={openExecution} /></div> : <div className={`lab-stage${selected && inspectorOpen ? ' has-inspector' : ''}`}>
      <div className="lab-viewport" ref={viewportElement}>
        {(() => {
          const flowElement = (
            <ReactFlow<CanvasFlowNode>
              nodes={nodes} edges={bracketMode ? bracketCanvas.edges.map(edge => ({ id: edge.id, source: edge.source, target: edge.target, type: 'bracketEdge', data: { animated: edge.animated, dashed: edge.dashed, active: edge.active, accent: edge.accent, edgeKind: edge.edgeKind, edgeLabel: edge.edgeLabel } })) : turnMode ? filteredTurnCanvas.edges.map(edge => {
                const edgeDimmed = filteredTurnCanvas.turns.length > 1 && !!activeOutlineId && edge.turnId !== activeOutlineId && !edge.animated;
                return { ...edge, interactionWidth: 22, style: { stroke: edge.animated ? 'var(--lab-cobalt-ink, var(--lab-accent))' : 'var(--lab-wire)', strokeWidth: edge.animated ? 1.85 : 1.45, opacity: edgeDimmed ? .14 : edge.animated ? .92 : (edge.dashed ? .58 : .7), transition: 'opacity 180ms ease, stroke 180ms ease', ...(edge.dashed ? { strokeDasharray: '5 5' } : {}) } };
              }) : graph.nodes.flatMap(n => n.inputs.map(id => ({ id: `${id}--${n.id}`, source: id, target: n.id, type: 'default', interactionWidth: 22, animated: n.status === 'running', style: { stroke: n.status === 'stale' ? 'var(--iui-warning)' : n.status === 'running' || selectedId && related?.has(n.id) && related.has(id) ? 'var(--lab-accent)' : 'var(--lab-wire)', opacity: selectedId && (!related?.has(n.id) || !related.has(id)) ? .2 : 1, strokeWidth: 1.6, strokeDasharray: n.status === 'stale' ? '5 5' : undefined } })))}
              nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={instance => { flow.current = instance; }} onNodesChange={onNodesChange}
              onNodeClick={(_, node) => {
                setContextMenu(null);
                if (bracketMode) { if ('onSelect' in node.data && typeof node.data.onSelect === 'function') node.data.onSelect(); return; }
                if (!turnMode) { selectNode(node.id); return; }
                const entry = turnCanvas.items.find(item => item.id === node.id); if (!entry) return;
                if (entry.role === 'heading') { setActiveTurnId(entry.turnId); return; }
                setActiveTurnId(entry.turnId); setSelectedInstance(entry.id);
                if (entry.role === 'input') {
                  if (entry.canonicalId && graph.nodes.some(item => item.id === entry.canonicalId)) selectNode(entry.canonicalId);
                  else if (entry.item.url && entry.item.mediaType !== 'text') { setSelectedId(undefined); setPreview(entry.id); }
                } else selectNode(entry.canonicalId || entry.stepId);
              }}
              onPaneClick={() => { if (!bracketMode) setSelectedId(undefined); setSelectedInstance(''); setContextMenu(null); }}
              onPaneContextMenu={(event: MouseEvent | ReactMouseEvent) => {
                event.preventDefault();
                const bounds = viewportElement.current?.getBoundingClientRect();
                if (!bounds) return;
                const flowPos = flow.current?.screenToFlowPosition({ x: event.clientX, y: event.clientY }) || { x: 0, y: 0 };
                setContextMenu({ surface: 'pane', x: event.clientX - bounds.left, y: event.clientY - bounds.top, flowPos });
              }}
              onNodeContextMenu={(event: ReactMouseEvent, node: CanvasFlowNode) => {
                event.preventDefault();
                const bounds = viewportElement.current?.getBoundingClientRect();
                if (!bounds) return;
                if (bracketMode) {
                  if (node.type === 'bracketZone') return;
                  const bracketData = 'stage' in node.data ? node.data : undefined;
                  if (bracketData?.canonicalNodeId) setSelectedId(bracketData.canonicalNodeId);
                  setContextMenu({ surface: 'node', x: event.clientX - bounds.left, y: event.clientY - bounds.top, flowNodeId: node.id, canonicalId: bracketData?.canonicalNodeId });
                  return;
                }
                if (turnMode) {
                  const entry = turnCanvas.items.find(item => item.id === node.id);
                  if (!entry || entry.role === 'heading') return;
                  setActiveTurnId(entry.turnId);
                  setSelectedInstance(entry.id);
                  if (entry.canonicalId || entry.role === 'output') setSelectedId(entry.canonicalId || entry.stepId);
                  setContextMenu({ surface: 'node', x: event.clientX - bounds.left, y: event.clientY - bounds.top, flowNodeId: node.id, canonicalId: entry.canonicalId || (entry.role === 'output' ? entry.stepId : undefined), turnEntry: entry });
                  return;
                }
                setSelectedId(node.id);
                setContextMenu({ surface: 'node', x: event.clientX - bounds.left, y: event.clientY - bounds.top, flowNodeId: node.id, canonicalId: node.id });
              }}
              onEdgeContextMenu={(event: ReactMouseEvent, edge: Edge) => {
                event.preventDefault();
                if (bracketMode) return;
                const bounds = viewportElement.current?.getBoundingClientRect();
                if (!bounds) return;
                setContextMenu({ surface: 'edge', x: event.clientX - bounds.left, y: event.clientY - bounds.top, edgeId: edge.id, source: edge.source, target: edge.target });
              }}
              onNodeDragStart={() => { setContextMenu(null); }}
              onNodeDragStop={(event, node, draggedNodes) => {
                if (bracketMode) return;
                const point = 'changedTouches' in event ? event.changedTouches[0] : event;
                const panel = viewportElement.current?.querySelector('.lab-floating-composer[data-composer-step]')?.getBoundingClientRect();
                if (composerOpen && composerTarget && panel && point && point.clientX >= panel.left && point.clientX <= panel.right && point.clientY >= panel.top && point.clientY <= panel.bottom && node.id !== composerTarget.id) {
                  const entry = turnCanvas.items.find(item => item.id === node.id);
                  setDroppedReference({ nodeId: turnMode ? entry?.canonicalId || entry?.item.sourceId || node.id : node.id, at: performance.now() }); setNodes(current => current.map(item => ({ ...item, position: turnMode ? turnCanvas.items.find(saved => saved.id === item.id)?.position || item.position : graphRef.current.nodes.find(saved => saved.id === item.id)?.position || item.position }))); return;
                }
                if (!busy) {
                  const moved = draggedNodes.length ? draggedNodes : [node];
                  if (turnMode) setTurnPositions(current => ({ ...current, ...Object.fromEntries(moved.map(item => [item.id, { ...current[item.id], ...item.position }])) }));
                  else void mutate({ op: 'move', positions: moved.map(item => ({ id: item.id, position: item.position })) });
                }
              }}
              onConnect={connection => {
                if (busy || bracketMode || !connection.source || !connection.target) return;
                if (!turnMode) { void connectFrom(connection.source, connection.target).catch(failure => setError(failure instanceof Error ? failure.message : '连接失败。')); return; }
                const source = turnCanvas.items.find(item => item.id === connection.source), target = turnCanvas.items.find(item => item.id === connection.target);
                if (!source || !target || (target.role !== 'output' && target.role !== 'step')) return;
                if (turnCanvas.turns.find(turn => turn.id === target.turnId)?.runId) { setNotice('这一轮已有执行记录。点击输出节点的 +，创建备选做法后再连接素材。'); return; }
                void connectFrom(source.canonicalId || source.item.sourceId || source.item.id, target.stepId).catch(failure => setError(failure instanceof Error ? failure.message : '连接失败。'));
              }}
              nodesDraggable={!busy && !bracketMode} nodesConnectable={!busy && !bracketMode} panOnDrag onMoveStart={() => setContextMenu(null)} onMove={handleCanvasMove} onMoveEnd={handleCanvasMoveEnd} colorMode={theme === 'dark' ? 'dark' : 'light'} connectionLineStyle={{ stroke: 'var(--lab-accent)', strokeWidth: 1.8 }} edgesReconnectable={false} deleteKeyCode={null} minZoom={0.2 * graphScale} maxZoom={1.5 * graphScale} fitView={!turnMode} defaultViewport={{ x: 60 * graphScale, y: 40 * graphScale, zoom: .85 * graphScale }} fitViewOptions={{ padding: 0.18, maxZoom: pageZoom() }} proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={theme === 'studio-white' ? 20 : 22} size={theme === 'studio-white' ? 1 : .7} color="var(--lab-dot)" bgColor="var(--lab-bg)" />
              {minimapOpen && <MiniMap<CanvasFlowNode> pannable zoomable nodeColor="var(--lab-minimap-node)" bgColor="var(--lab-paper)" maskColor="var(--lab-minimap-mask)" />}
            </ReactFlow>
          );
          const zoomOverlay = (
            <div className="lab-canvas-zoom" role="group" aria-label="缩放与导航">
              <button type="button" onClick={() => void flow.current?.zoomOut()} title="缩小" aria-label="缩小"><Minus size={15} /></button>
              <button type="button" className="lab-canvas-zoom-value" onClick={() => void flow.current?.zoomTo(pageZoom())} title="恢复 100% 缩放">{Math.round(canvasZoom * 100)}%</button>
              <button type="button" onClick={() => void flow.current?.zoomIn()} title="放大" aria-label="放大"><Plus size={15} /></button>
              <button type="button" onClick={fit} title="适应画布" aria-label="适应画布"><Maximize2 size={15} /></button>
              <button type="button" aria-pressed={minimapOpen} onClick={() => setMinimapOpen(value => !value)} title="切换小地图" aria-label="切换小地图"><MapIcon size={15} /></button>
            </div>
          );
          const canvasToolsOverlay = (
            <div className="lab-canvas-tools" role="toolbar" aria-label="画布工具">
              <button type="button" className="lab-canvas-add" disabled={busy} onClick={event => { if (selected) { const rect = event.currentTarget.getBoundingClientRect(); const turnEntry = turnMode && selectedInstance ? turnCanvas.items.find(item => item.id === selectedInstance) : undefined; openNodeMenu({ flowNodeId: turnEntry?.id || selected.id, canonicalId: selected.id, turnEntry }, { x: rect.left, y: rect.top - 12 }); } else void addNode(false); }} title={selected ? '节点操作' : '添加制作步骤'} aria-label={selected ? '节点操作' : '添加制作步骤'}><Plus size={22} strokeWidth={1.6} /></button>
              <span className="lab-canvas-divider" />
              <WorkbenchPopover className="lab-canvas-more" label="更多画布操作" summary={<Ellipsis size={18} />} closeOnAction><button type="button" disabled={busy} onClick={() => void addPlan()}><Plus size={15} />新建方案</button>{hasVideoContext && <button type="button" disabled={busy || completedImageIds.length < 2} title={completedImageIds.length < 2 ? '至少需要 2 张已完成关键帧图片' : '免费用本地 FFmpeg 合成动态分镜预演'} onClick={() => void buildAnimatic()}><Clapperboard size={15} />生成 Animatic 预演{completedImageIds.length >= 2 ? `（${Math.min(completedImageIds.length, 12)} 镜）` : ''}</button>}<button type="button" disabled={busy} onClick={() => setDrawer('recipes')}><Workflow size={15} />添加制作路径</button><button type="button" disabled={busy} onClick={() => { setDrawer('skill'); setChoices([]); setSkillPath(''); }}><Github size={15} />导入 Skill</button><button type="button" disabled={busy || !graph.nodes.length} onClick={() => { setTemplateTitle(plan?.title || graph.title); setDrawer('save'); }}><Save size={15} />保存配方</button><button type="button" onClick={() => setDrawer('templates')}><BookOpen size={15} />已保存的配方</button><button type="button" disabled={busy} onClick={organize}><Boxes size={15} />自动整理节点</button><button type="button" onClick={exportGraph}><ArrowDownToLine size={15} />导出实验台</button></WorkbenchPopover>
            </div>
          );
          if (bracketMode) {
            const drawerOpen = splitSelection !== null;
            return (
              <div className={`lab-dual-shell${drawerOpen ? ' has-split-drawer' : ''}`}>
                <div className="lab-split-left">
                  {flowElement}
                  {zoomOverlay}
                  <div className="lab-canvas-hint">悬浮节点大预览 · 点击缩略图审片 · 点击节点右侧弹出完整路线提案</div>
                  {!drawerOpen && proposal && (
                    <button
                      type="button"
                      className="lab-split-open-proposal-fab"
                      onClick={() => setSplitSelection({
                        stage: 'proposal',
                        kicker: 'PROPOSAL',
                        title: proposal.brief.goal,
                        subtitle: '方案提案',
                        palette: { bg: '#EFF6FF', ink: '#1E3A5F', muted: '#64748B', ring: '#DBEAFE', pillBg: 'rgba(30,58,95,0.08)', accent: '#60A5FA', border: '#BFDBFE' },
                        avatars: [],
                        proposalId: proposal.id,
                        status: 'planned',
                        roundIndex: 0,
                        roundCount: 1,
                      } as BracketNodeData)}
                    >
                      <GitBranch size={13} />
                      <span>查看完整提案</span>
                    </button>
                  )}
                </div>
                {drawerOpen && (
                  <>
                    <div className="lab-split-resizer" onPointerDown={startSplitResize} role="separator" aria-orientation="vertical" aria-label="拖拽调整右侧路线提案宽度（1/3 至 2/3）" />
                    <ExperimentSplitWorkbench
                      graph={graph}
                      sources={sources}
                      selection={splitSelection}
                      busy={busy}
                      hasVideoContext={hasVideoContext}
                      taxonomy={taxonomy}
                      mutate={mutate}
                      onDraft={onDraft}
                      onExecute={onExecute}
                      onExecuteAction={onExecuteAction}
                      drawerPct={splitDrawerPct}
                      onSetDrawerPct={pct => setSplitDrawerPct(Math.max(33, Math.min(67, pct)))}
                      onClose={() => setSplitSelection(null)}
                      onSelectStep={stepId => {
                        const target = bracketCanvas.nodes.find(n => n.data.stage === 'execution' && n.data.stepId === stepId);
                        if (target) setSplitSelection(target.data);
                        setSelectedId(stepId);
                      }}
                      onExecuteStep={stepId => requestStep(false, stepId)}
                      onExecuteRoute={(pId, rId) => void executeProposalRoute(pId, rId)}
                      onBranchMethod={stepId => void mutate({ op: 'branch-method', stepId })}
                      onAdoptArtifact={(pId, aId) => void mutate({ op: 'adopt-artifact', planId: pId, artifactId: aId })}
                      onOpenEditor={nodeId => { setSelectedId(nodeId); setInspectorOpen(true); setComposerOpen(false); setDrawer(null); }}
                      onOpenRoutes={() => { setView('routes'); setDrawer(null); }}
                      onPreview={nodeId => setPreview(nodeId)}
                      checkingImages={checkingImages}
                      onQualityCheck={node => void requestQualityCheck(node)}
                      onProposeFromNode={nodeId => proposeFromNode(nodeId)}
                    />
                  </>
                )}
              </div>
            );
          }
          if (turnMode) {
            return (
              <div className="lab-dual-shell">
                {turnDrawerOpen && <ExperimentTreeFilterDrawer
                  summaries={stepSummaries}
                  planGroups={planGroups}
                  proposalGroups={proposalGroups}
                  planScope={activePlanScope}
                  onPlanScope={selectPlanScope}
                  filter={turnFilter}
                  currentStepId={filteredTurnCanvas.turns.find(turn => turn.id === activeOutlineId)?.stepId}
                  hasVideoContext={hasVideoContext}
                  taxonomy={taxonomy}
                  allSteps={allSteps}
                  onClose={() => setTurnDrawerOpen(false)}
                  onFilter={selectTurnFilter}
                  previewByRun={previewByRun}
                  onOpenCodeRun={onOpenCodeRun}
                  theme={theme}
                />}
                <div className="lab-turns-right">
                  {flowElement}
                  {canvasToolsOverlay}
                  {zoomOverlay}
                  {outlineItems.length > 1 && !inspectorOpen && !drawer && (
                    <ExperimentCanvasOutlineRail items={outlineItems} activeId={activeOutlineId} onSelect={handleOutlineSelect} />
                  )}
                </div>
              </div>
            );
          }
          return (
            <>
              {flowElement}
              {canvasToolsOverlay}
              {zoomOverlay}
              {!!outlineItems.length && !inspectorOpen && !drawer && (
                <ExperimentCanvasOutlineRail items={outlineItems} activeId={activeOutlineId} onSelect={handleOutlineSelect} />
              )}
              <div className="lab-canvas-hint">右键画布创建 · 右键节点/连线操作 · 拖动节点移动 · 拖动 + 连接</div>
            </>
          );
        })()}
        <input
          ref={paneUploadRef}
          type="file"
          accept="image/*"
          hidden
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file && uploadReferenceAt) void uploadReferenceAt(file, paneUploadPosRef.current || undefined);
            paneUploadPosRef.current = null;
          }}
        />
        {contextMenu && (() => {
          let menuTitle = '画布操作';
          let menuSubtitle: string | undefined;
          const menuItems: CanvasContextMenuEntry[] = [];

          if (contextMenu.surface === 'pane') {
            menuTitle = bracketMode ? '演进视图' : '画布操作';
            if (!bracketMode) {
              menuItems.push({ kind: 'label', id: 'sec-create', text: '在此处新建' });
              if (models.some(m => m.kind === 'image')) {
                menuItems.push({
                  kind: 'item', id: 'new-image', label: '新建图片创作步骤', hint: '在当前位置创建生图节点', icon: <Image size={14} />, disabled: busy,
                  onSelect: () => void createNodeAt('image', contextMenu.flowPos),
                });
              }
              if (models.some(m => m.kind === 'video') || hasVideoContext) {
                menuItems.push({
                  kind: 'item', id: 'new-video', label: '新建视频创作节点', hint: '支持拉线接入多张参考图', icon: <Film size={14} />, disabled: busy,
                  onSelect: () => void createNodeAt('video', contextMenu.flowPos),
                });
                menuItems.push({
                  kind: 'item', id: 'new-video-frames', label: '新建首尾帧视频节点', hint: '拉线自动绑定首帧 / 尾帧', icon: <Film size={14} />, disabled: busy,
                  onSelect: () => void createNodeAt('video-frames', contextMenu.flowPos),
                });
              }
              menuItems.push({
                kind: 'item', id: 'new-step', label: '新建通用制作步骤', hint: '空白步骤，可自由配置方法与参考', icon: <Plus size={14} />, disabled: busy,
                onSelect: () => void createNodeAt('step', contextMenu.flowPos),
              });
              if (uploadReferenceAt) {
                menuItems.push({
                  kind: 'item', id: 'upload-ref', label: '上传参考图到此处', icon: <Upload size={14} />, disabled: busy,
                  onSelect: () => { paneUploadPosRef.current = contextMenu.flowPos; paneUploadRef.current?.click(); },
                });
              }
              menuItems.push({ kind: 'divider', id: 'div-workflow' });
              menuItems.push({ kind: 'label', id: 'sec-workflow', text: '流程与方法' });
              menuItems.push({
                kind: 'item', id: 'open-skill', label: '导入 GitHub Skill', icon: <Github size={14} />, disabled: busy,
                onSelect: () => { setDrawer('skill'); setChoices([]); setSkillPath(''); },
              });
              menuItems.push({ kind: 'divider', id: 'div-view' });
            } else {
              menuItems.push({
                kind: 'item', id: 'switch-turns', label: taxonomy.switchViewLabel, icon: <LayoutGrid size={14} />,
                onSelect: () => switchMode('turns'),
              });
              menuItems.push({ kind: 'divider', id: 'div-bracket-view' });
            }
            menuItems.push({ kind: 'label', id: 'sec-view', text: '视图与布局' });
            if (!bracketMode) {
              menuItems.push({
                kind: 'item', id: 'organize', label: '自动整理节点', icon: <Boxes size={14} />, disabled: busy,
                onSelect: organize,
              });
            }
            menuItems.push({ kind: 'item', id: 'fit-view', label: '适应画布', icon: <Maximize2 size={14} />, onSelect: fit });
            menuItems.push({ kind: 'item', id: 'zoom-100', label: '重置缩放到 100%', icon: <Crosshair size={14} />, onSelect: () => void flow.current?.zoomTo(pageZoom()) });
            menuItems.push({ kind: 'item', id: 'toggle-minimap', label: minimapOpen ? '隐藏小地图' : '显示小地图', icon: <MapIcon size={14} />, onSelect: () => setMinimapOpen(v => !v) });
            menuItems.push({ kind: 'item', id: 'export-json', label: '导出实验台 JSON', icon: <ArrowDownToLine size={14} />, onSelect: exportGraph });
          } else if (contextMenu.surface === 'edge') {
            const sourceTurnItem = turnMode ? turnCanvas.items.find(item => item.id === contextMenu.source) : undefined;
            const targetTurnItem = turnMode ? turnCanvas.items.find(item => item.id === contextMenu.target) : undefined;
            const sourceNode = !turnMode ? graph.nodes.find(n => n.id === contextMenu.source) : undefined;
            const targetNode = !turnMode ? graph.nodes.find(n => n.id === contextMenu.target) : undefined;
            const sourceTitle = sourceTurnItem?.item.title || sourceNode?.title || '上游节点';
            const targetTitle = targetTurnItem?.item.title || targetNode?.title || '下游节点';
            const ownerTurn = targetTurnItem ? turnCanvas.turns.find(t => t.id === targetTurnItem.turnId) : undefined;
            const edgeLocked = turnMode ? !!ownerTurn?.runId : !!(targetNode?.kind === 'step' && graph.runs?.some(r => r.stepId === targetNode.id && r.status === 'running'));
            menuTitle = '连线操作';
            menuSubtitle = `${sourceTitle.slice(0, 14)} → ${targetTitle.slice(0, 14)}`;
            menuItems.push({
              kind: 'item', id: 'focus-source', label: `定位到源节点「${sourceTitle.slice(0, 12)}」`, icon: <Crosshair size={14} />,
              onSelect: () => focusFlowNode(contextMenu.source),
            });
            menuItems.push({
              kind: 'item', id: 'focus-target', label: `定位到目标节点「${targetTitle.slice(0, 12)}」`, icon: <Crosshair size={14} />,
              onSelect: () => focusFlowNode(contextMenu.target),
            });
            if (edgeLocked && targetTurnItem) {
              menuItems.push({ kind: 'divider', id: 'div-edge-branch' });
              menuItems.push({
                kind: 'item', id: 'branch-for-edge', label: '创建备选方法以调整连线', icon: <GitBranch size={14} />, disabled: busy,
                onSelect: () => void mutate({ op: 'branch-method', stepId: targetTurnItem.stepId }).then(updated => { if (updated) { selectNode(targetTurnItem.stepId); setOverviewFocus(targetTurnItem.stepId); } }),
              });
            }
            menuItems.push({ kind: 'divider', id: 'div-edge-danger' });
            menuItems.push({
              kind: 'item', id: 'disconnect-edge', label: '断开连线', icon: <Unlink size={14} />, danger: true,
              disabled: busy || edgeLocked,
              disabledReason: edgeLocked ? (turnMode ? '该轮次已有执行记录，不可更改历史输入' : '目标步骤正在执行中') : undefined,
              onSelect: () => void disconnectEdge(contextMenu.source, contextMenu.target),
            });
          } else {
            const turnEntry = contextMenu.turnEntry;
            const ownerTurn = turnEntry ? turnCanvas.turns.find(t => t.id === turnEntry.turnId) : undefined;
            const turnTargetOutput = turnEntry?.role === 'input' && !ownerTurn?.runId
              ? filteredTurnCanvas.items.find(i => i.turnId === turnEntry.turnId && i.role === 'output')
              : undefined;
            const nodeMenuSpec = buildNodeContextMenuSpec({
              graph,
              canonicalId: contextMenu.canonicalId,
              turnEntry,
              ownerTurn,
              turnTargetOutputId: turnTargetOutput?.id,
              bracketMode,
              busy,
              hasVideoContext,
              models,
            });
            const renderNodeMenuIcon = (icon: NodeMenuIconName): ReactNode => {
              switch (icon) {
                case 'play': return <Play size={14} />;
                case 'eye': return <Eye size={14} />;
                case 'side-chat': return <MessagesSquare size={14} />;
                case 'layout-grid': return <LayoutGrid size={14} />;
                case 'rotate-ccw': return <RotateCcw size={14} />;
                case 'image': return <Image size={14} />;
                case 'film': return <Film size={14} />;
                case 'pencil': return <Pencil size={14} />;
                case 'sparkles': return <Sparkles size={14} />;
                case 'copy': return <Copy size={14} />;
                case 'bookmark': return <Bookmark size={14} />;
                case 'unlink': return <Unlink size={14} />;
                case 'trash': return <Trash2 size={14} />;
              }
            };
            const dispatchNodeMenuAction = (action: NodeMenuAction) => {
              switch (action.type) {
                case 'run-step':
                  requestStep(false, action.stepId);
                  break;
                case 'preview-node':
                  setPreview(action.targetId);
                  break;
                case 'open-side-chat': {
                  const target = graph.nodes.find(n => n.id === action.nodeId);
                  if (target) openSideChatForNode(target);
                  break;
                }
                case 'bracket-to-turns':
                  initialTurnFit.current = false;
                  setCanvasMode('turns');
                  setOverviewFocus(action.nodeId);
                  break;
                case 'regen-branch': {
                  const step = action.stepId ? graph.nodes.find(n => n.id === action.stepId) : undefined;
                  if (step) {
                    const recorded = action.recordedRunId ? graph.runs?.find(r => r.id === action.recordedRunId) : undefined;
                    void mutate(recorded ? { op: 'method', stepId: step.id, method: { ...structuredClone(recorded.method), id: crypto.randomUUID(), title: `v${(step.methods?.length || 0) + 1}` } } : { op: 'branch-method', stepId: step.id }).then(updated => { if (updated) { selectNode(step.id); setOverviewFocus(step.id); } });
                  } else if (action.canonicalId) {
                    void nextFrom(action.canonicalId, 'step');
                  }
                  break;
                }
                case 'next-from':
                  void nextFrom(action.nodeId, action.kind);
                  break;
                case 'propose-from':
                  proposeFromNode(action.nodeId);
                  break;
                case 'duplicate-node':
                  void duplicateNode(action.nodeId);
                  break;
                case 'toggle-pin':
                  void mutate({ op: 'pin-asset', id: action.nodeId, assetRole: action.nextRole });
                  break;
                case 'unlink-turn-input':
                  void disconnectEdge(action.sourceId, action.targetId);
                  break;
                case 'delete-node':
                  void removeCanvasNode(action.targetId, turnEntry);
                  break;
              }
            };
            menuTitle = nodeMenuSpec.title;
            menuSubtitle = nodeMenuSpec.subtitle;
            for (const entry of nodeMenuSpec.items) {
              if (entry.kind === 'divider') {
                menuItems.push(entry);
              } else {
                menuItems.push({
                  kind: 'item',
                  id: entry.id,
                  label: entry.label,
                  hint: entry.hint,
                  shortcut: entry.shortcut,
                  icon: renderNodeMenuIcon(entry.icon),
                  accent: entry.accent,
                  danger: entry.danger,
                  disabled: entry.disabled,
                  disabledReason: entry.disabledReason,
                  onSelect: () => dispatchNodeMenuAction(entry.action),
                });
              }
            }
          }

          return (
            <ExperimentCanvasContextMenu
              x={contextMenu.x / graphScale}
              y={contextMenu.y / graphScale}
              title={menuTitle}
              subtitle={menuSubtitle}
              items={menuItems}
              onClose={() => setContextMenu(null)}
            />
          );
        })()}
        {!bracketMode && selected && composerOpen && !inspectorOpen && !drawer && <ExperimentCanvasComposer projectId={project.id} selected={selected} step={composerTarget} graph={graph} sources={sources} models={models} busy={busy || !!graph.runs?.some(run => run.stepId === composerTarget?.id && run.status === 'running')} dropped={droppedReference} mutate={mutate} onExecute={(id, updated) => requestStep(false, id, updated)} onDetails={() => { setInspectorOpen(true); setComposerOpen(false); }} onPreview={selected.url ? () => setPreview(selectedInstance || selected.id) : undefined} onPreviewReference={setPreview} onClose={() => setComposerOpen(false)} onNext={(id, kind) => void nextFrom(id, kind)} onUpload={uploadReference} onReplaceAsset={replaceAsset} onSelectArtifact={id => { selectNode(id); setSelectedInstance(''); }} onImageQualityCheck={requestQualityCheck} imageChecking={checkingImages.has(selected.id)} onRepairQualityCheck={repairFromQualityCheck} onDirty={setMethodDirty} />}
      </div>
      {selected && inspectorOpen && <aside className="lab-inspector" aria-label="节点详情">
        <header><span>{experimentKindLabels[selected.kind]}</span><button type="button" className="lab-icon-button" onClick={() => { setInspectorOpen(false); setComposerOpen(true); }}>回到创作</button><button type="button" className="lab-icon-button" onClick={() => setInspectorOpen(false)} aria-label="关闭节点详情"><X size={17} /></button></header>
        <div className="lab-inspector-scroll">
          <div className="lab-inspector-heading"><h2>{selected.title}</h2><span className={`lab-status lab-status-${selected.status}`}>{selectedPresentation?.label}</span></div>
          {selected.qualityCheck && (
            <section className={`lab-qc-card is-${selected.qualityCheck.status}`} aria-label="VLM 质检报告">
              <div className="lab-qc-card-head">
                <strong>{selected.qualityCheck.status === 'pass' ? <ShieldCheck size={14} /> : selected.qualityCheck.status === 'warn' ? <AlertTriangle size={14} /> : <XCircle size={14} />}VLM 质检 · {Math.round(selected.qualityCheck.score)} 分</strong>
                <span>{selected.qualityCheck.status === 'pass' ? '通过' : selected.qualityCheck.status === 'warn' ? '建议微调' : '建议重跑'}</span>
              </div>
              <p>{selected.qualityCheck.summary}</p>
              {!!selected.qualityCheck.issues.length && <ul>{selected.qualityCheck.issues.map((issue, idx) => <li key={idx}>{issue}</li>)}</ul>}
              {selected.qualityCheck.suggestion && <small>修复建议：{selected.qualityCheck.suggestion}</small>}
              {selected.qualityCheck.status !== 'pass' && <button type="button" className="lab-primary" disabled={busy} onClick={() => repairFromQualityCheck(selected)}><Sparkles size={13} />{selected.mediaType === 'video' ? '按质检建议单镜重跑' : '按质检建议定向重绘'}</button>}
              {selected.mediaType === 'image' && selected.status === 'completed' && (
                <button type="button" disabled={busy || checkingImages.has(selected.id)} onClick={() => void requestQualityCheck(selected)}>
                  <ShieldCheck size={14} />{checkingImages.has(selected.id) ? '质检中…' : '重新质检'}
                </button>
              )}
            </section>
          )}
          {selectedPresentation?.hint && <p className="lab-help">{selectedPresentation.hint}</p>}
          {selectedPresentation?.completedArtifactId && <button type="button" className="lab-link-button" onClick={() => selectNode(selectedPresentation.completedArtifactId!)}>查看已有完成结果<ArrowRight size={13} /></button>}
          {selected.kind === 'step' && <div className="lab-step-actions lab-step-run"><button type="button" className="lab-primary" disabled={busy || dirty || methodDirty || conflict || graph.runs?.some(run => run.stepId === selected.id && run.status === 'running')} onClick={() => requestStep()}><Sparkles size={14} />{onExecute ? '执行当前步骤' : '将任务填入对话'}</button>{dirty || methodDirty ? <span className="lab-help">请先保存修改，再执行。</span> : <span className="lab-help">使用已保存的「{activeExperimentMethod(selected)?.title || selected.method}」执行，结果单独保留。</span>}{onExecute && <button type="button" disabled={busy || dirty || methodDirty || conflict} onClick={() => requestStep(true)}>先编辑执行要求</button>}</div>}
          <label>所属方案<select value={selected.planId || ''} disabled={busy || dirty || methodDirty || !!selected.runId} onChange={event => { if (event.target.value) void mutate({ op: 'assign-plan', planId: event.target.value, nodeIds: [selected.id] }); }}><option value="">共享素材 / 尚未归入方案</option>{graph.plans?.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          {selected.planId && <button type="button" className="lab-link-button" onClick={() => { setPlanId(selected.planId!); setDrawer('plan'); }}>查看方案目标与全部步骤<ArrowRight size={13} /></button>}
          {selected.status === 'stale' && <p className="lab-stale-note">上游输入或制作方法已改变。已有结果仍然保留，请重新检查并执行受影响的步骤。</p>}
          {selected.error && <p className="lab-stale-note">{selected.error}</p>}
          {selected.kind === 'compare' ? <div className="lab-comparisons">{selected.inputs.map(id => {
            const option = graph.nodes.find(n => n.id === id);
            if (!option) return null;
            const outputs = graph.nodes.filter(n => n.inputs.includes(id) && n.kind === 'artifact');
            return <section key={id}><button type="button" onClick={() => setSelectedId(id)}><GitBranch size={14} />{option.title}<ArrowRight size={14} /></button><p>{option.method || '待选择制作方法'}</p><span className={`lab-status lab-status-${option.status}`}>{experimentStatusLabels[option.status]}</span>{outputs.map(output => output.url ? output.mediaType === 'video' ? <video controls preload="metadata" key={output.id} src={output.url} /> : <img key={output.id} src={output.url} alt={output.title} /> : <p key={output.id}>{output.content || experimentStatusLabels[output.status]}</p>)}<button type="button" disabled={busy || selected.inputs.some(inputId => graph.nodes.find(n => n.id === inputId)?.status !== 'completed')} onClick={() => void mutate({ op: 'patch', id: selected.id, changes: { selectedInput: id, status: 'completed', description: `已选用「${option.title}」` } })}>{selected.selectedInput === id ? <Check size={13} /> : <GitBranch size={13} />}{selected.selectedInput === id ? '已选用此方案' : '选用此方案'}</button></section>;
          })}</div> : <>
            <label>节点名称<input value={draft.title} maxLength={120} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} /></label>
            <label>{selected.kind === 'skill' ? '说明' : '目标与约束'}<textarea rows={3} value={draft.description} maxLength={2000} onChange={e => setDraft(d => ({ ...d, description: e.target.value }))} placeholder="写清这一步要解决什么。" /></label>
            {(selected.kind === 'artifact' || selected.kind === 'asset') && <label>{selected.kind === 'artifact' ? '文本 / 代码结果' : '素材与创作说明'}<textarea rows={6} value={draft.content} readOnly={!!selected.runId} maxLength={30000} onChange={e => setDraft(d => ({ ...d, content: e.target.value }))} placeholder="脚本、分析、代码或明确的创作输入。" />{selected.runId && <span>保留本次执行的原始内容；修改做法后会创建新的独立产物。</span>}</label>}
            {conflict && <div className="lab-conflict">这个节点已被更新。<button type="button" onClick={() => reloadEditor(selected)}>重新读取</button></div>}
            <button type="button" className="lab-primary lab-save-edit" disabled={busy || !dirty || conflict || !draft.title.trim()} onClick={async () => { const updated = await mutate({ op: 'patch', id: selected.id, changes: draft }); const n = updated?.nodes.find(n => n.id === selected.id); if (n) { reloadEditor(n); setNotice('节点已保存，受影响的结果会提示更新。'); } }}><Check size={14} />保存修改</button>
          </>}
          {selected.kind === 'step' && <ExperimentMethodEditor key={selected.id} node={selected} graph={graph} sources={sources} busy={busy || dirty} mutate={mutate} onUpload={uploadReference} onDirty={setMethodDirty} />}
          {selected.runId && graph.runs?.find(run => run.id === selected.runId) && <ExperimentRunDetails run={graph.runs.find(run => run.id === selected.runId)!} graph={graph} sources={sources} onSelect={selectNode} />}
          {selected.kind === 'artifact' && selected.planId && <button type="button" className="lab-primary lab-adopt-button" disabled={busy || selected.status !== 'completed' || (!selected.sourceId && !selected.content.trim()) || graph.plans?.some(item => item.adopted && item.selectedArtifactId === selected.id)} onClick={async () => { const updated = await mutate({ op: 'adopt-artifact', planId: selected.planId!, artifactId: selected.id }); if (updated) setNotice('已采用这份产物，后续创作可继续使用；受影响的已有步骤会提示更新。'); }}><Check size={14} />{graph.plans?.some(item => item.adopted && item.selectedArtifactId === selected.id) ? '已采用此产物' : '采用此产物'}</button>}
          {(selected.kind === 'asset' || selected.kind === 'artifact') && (
            <label>Asset Bible 共享锚点<select value={selected.assetRole || ''} disabled={busy} onChange={event => void mutate({ op: 'pin-asset', id: selected.id, assetRole: (event.target.value || null) as AssetRole | null })}><option value="">未固定为共享锚点</option>{assetRoles.map(role => <option key={role} value={role}>{assetRoleLabels[role]}</option>)}</select></label>
          )}
          {selected.kind === 'artifact' && selected.status === 'completed' && <div className="lab-step-actions"><button type="button" disabled={busy} onClick={() => proposeFromNode(selected.id)}><Sparkles size={14} />基于此产物发起新路线提案</button>{(selected.mediaType === 'video' || selected.mediaType === 'image' && !selected.qualityCheck) && <button type="button" disabled={busy || checkingImages.has(selected.id)} onClick={() => void requestQualityCheck(selected)}><ShieldCheck size={14} />{selected.mediaType === 'video' ? (selected.qualityCheck ? '重新 VLM 抽帧质检' : '发起 VLM 抽帧质检') : (checkingImages.has(selected.id) ? '质检中…' : '图片质检')}</button>}{!!graph.proposals?.length && <button type="button" disabled={busy} onClick={() => void backtrackProposalForNode(selected.id)}><Workflow size={14} />回溯路线提案</button>}</div>}
          {selected.skill && <section className="lab-skill-details"><h3>方法来源</h3><a href={selected.skill.url} target="_blank" rel="noreferrer">{selected.skill.repository}<ExternalLink size={13} /></a><code>{selected.skill.commit}</code><p>{selected.skill.path}</p><details><summary>查看 SKILL.md 原文</summary><pre>{selected.skill.content}</pre></details><button type="button" disabled={busy} onClick={() => { setSkillURL(selected.skill!.url); setSkillPath(''); setChoices([]); setDrawer('skill'); }}><Github size={14} />更换 Skill</button><small>已读取方法文件。执行所需的工具、依赖和服务由具体步骤核对。</small></section>}
          {selected.url && <section className="lab-result-preview"><h3>真实素材 / 产物</h3>{selected.mediaType === 'video' ? <video src={selected.url} controls preload="metadata" /> : selected.mediaType === 'image' ? <img src={selected.url} alt={selected.title} /> : <a href={selected.url} target="_blank" rel="noreferrer">打开文件<ExternalLink size={13} /></a>}</section>}
          <section className="lab-inputs"><h3>上游输入 <span>{selected.inputs.length}</span></h3>{selected.inputs.length ? selected.inputs.map(id => { const input = graph.nodes.find(n => n.id === id); return input ? <div key={id}><button type="button" onClick={() => setSelectedId(id)}><Link2 size={13} /><span>{input.title}</span></button><button type="button" disabled={busy} aria-label={`断开${input.title}`} onClick={() => void mutate({ op: 'patch', id: selected.id, changes: { inputs: selected.inputs.filter(value => value !== id) } })}><X size={12} /></button></div> : null; }) : <p>这是一个流程起点。拖动画布上的连接圆点可添加依赖。</p>}</section>
          {['asset', 'step', 'artifact'].includes(selected.kind) && <section className="lab-bind"><h3>连接已有素材或产物</h3><select aria-label="选择当前创意素材" value={sourceId} onChange={e => setSourceId(e.target.value)}><option value="">选择当前创意里的真实结果</option>{sources.map(source => <option key={source.id} value={source.id}>{source.title}</option>)}</select><button type="button" disabled={busy || !sourceId} onClick={() => void bind()}><Link2 size={14} />连接到此节点</button></section>}
          {selected.kind !== 'compare' && selected.kind !== 'skill' && !!selected.content && !selected.sourceId && selected.status !== 'completed' && <button type="button" disabled={busy || dirty} onClick={() => void mutate({ op: 'patch', id: selected.id, changes: { status: 'completed' } })}><CheckCheck size={14} />确认这份文本输入 / 结果</button>}
          {selected.kind === 'step' && <section className="lab-step-results"><div className="lab-section-title"><h3>执行记录与独立产物</h3><button type="button" onClick={() => setDrawer('methods')}>比较方法<ArrowRight size={13} /></button></div>{(graph.runs || []).filter(run => run.stepId === selected.id).slice().reverse().map(run => <div className="lab-run-row" key={run.id}><div><strong>{run.method.title}</strong><span className={`lab-status lab-status-${run.status}`}>{experimentStatusLabels[run.status]}</span></div><small>{new Date(run.startedAt).toLocaleString('zh-CN')}</small>{run.artifactIds.map(id => { const output = graph.nodes.find(node => node.id === id); return output && <button type="button" key={id} onClick={() => selectNode(id)}>{output.url && output.mediaType === 'image' && <img src={output.url} alt="" />}<span>{output.title}</span><ArrowRight size={12} /></button>; })}{run.error && <p className="lab-help">{run.error}</p>}</div>)}{!graph.runs?.some(run => run.stepId === selected.id) && <p className="lab-help">每次执行都会保存当时的方法与参考图，产物单独成节点。</p>}</section>}
          {selected.kind === 'step' && <div className="lab-step-actions"><button type="button" disabled={busy || dirty || methodDirty} onClick={() => void branchPlan()}><GitBranch size={14} />创建整套备选方案</button><button type="button" disabled={busy || dirty || methodDirty} onClick={() => { setSkillPath(''); setChoices([]); setDrawer('skill'); }}><Github size={14} />为此步骤连接 Skill</button></div>}
          {(() => {
            const inspectorDelete = evaluateExperimentNodeDeletion(graph, selected.id);
            return <button type="button" className="lab-remove" disabled={busy || !inspectorDelete.deletable} title={!inspectorDelete.deletable ? inspectorDelete.reason : undefined} onClick={async () => { const updated = await mutate({ op: 'remove', id: selected.id }); if (updated) setSelectedId(undefined); }}><Trash2 size={13} />移除此节点</button>;
          })()}
        </div>
        <footer className="lab-inspector-footer">节点 v{selected.revision} · {selected.id.slice(0, 12)}</footer>
      </aside>}
      {drawer && <aside className={`lab-drawer${drawer === 'compare' || drawer === 'methods' ? ' lab-drawer-wide' : ''}`} aria-label={drawer === 'plan' ? '方案详情' : drawer === 'compare' ? '比较方案' : drawer === 'methods' ? '比较方法' : drawer === 'skill' ? '导入 GitHub Skill' : drawer === 'save' ? '保存流程配方' : drawer === 'templates' ? '已保存配方' : '添加制作路径'}>
        <header><h2>{drawer === 'plan' ? '方案目标、步骤与产物' : drawer === 'compare' ? '比较方案与产物' : drawer === 'methods' ? '比较方法与执行结果' : drawer === 'skill' ? '把一种新方法，放上实验台。' : drawer === 'save' ? '让这次探索成为下次的起点。' : drawer === 'templates' ? '你的流程配方' : '选择这次创作的起点'}</h2><button type="button" className="lab-icon-button" onClick={() => setDrawer(null)} aria-label="关闭面板"><X size={18} /></button></header>
        {drawer === 'plan' && plan && <ExperimentPlanEditor key={plan.id} plan={plan} graph={graph} busy={busy} mutate={mutate} onSelect={selectNode} onAddStep={() => { setSelectedId(undefined); setDrawer(null); void addNode(false); }} onBranch={() => void branchPlan()} onCompare={() => setDrawer('compare')} />}
        {(drawer === 'compare' || drawer === 'methods') && <ExperimentComparisons graph={graph} plan={drawer === 'compare' ? plan : undefined} step={drawer === 'methods' && selected?.kind === 'step' ? selected : undefined} busy={busy} mutate={mutate} onSelect={selectNode} />}
        {drawer === 'recipes' && <><p>这些路径用于开始规划。Agent 可以按任务增删、重组步骤。</p><div className="lab-recipe-list">{experimentRecipes.map(recipe => { const Icon = recipeIcons[recipe.id]; return <button type="button" disabled={busy} key={recipe.id} onClick={() => void addRecipe(recipe.id)}><Icon size={20} /><span><strong>{recipe.title}</strong><small>{recipe.steps.join(' → ')}</small></span><Plus size={15} /></button>; })}</div></>}
        {drawer === 'skill' && <form onSubmit={e => { e.preventDefault(); void importSkill(); }}><p>{selected?.kind === 'skill' ? `替换「${selected.title}」的方法版本，保留已有结果并标记受影响的下游。` : selected?.kind === 'step' ? `读取后会连接到「${selected.title}」。` : '粘贴公开 GitHub 仓库或 SKILL.md 链接，读取方法并固定到具体版本。'}</p><label>GitHub 地址<input type="url" required placeholder="https://github.com/owner/repo" value={skillURL} onChange={e => { setSkillURL(e.target.value); setChoices([]); setSkillPath(''); }} /></label>{choices.length ? <label>选择 Skill 文件<select required value={skillPath} onChange={e => setSkillPath(e.target.value)}><option value="">这个仓库中找到 {choices.length} 个 Skill</option>{choices.map(path => <option key={path} value={path}>{path}</option>)}</select></label> : <label>Skill 文件路径 <span>可选</span><input value={skillPath} placeholder="skills/my-workflow/SKILL.md" onChange={e => setSkillPath(e.target.value)} /></label>}<button type="submit" className="lab-primary" disabled={busy || !skillURL || (!!choices.length && !skillPath)}>{working ? <LoaderCircle size={15} className="lab-spin" /> : <Github size={15} />}读取并添加 Skill</button><small>保留来源、文件原文与 commit。导入后可查看、连接或更换。</small></form>}
        {drawer === 'save' && <form onSubmit={async e => { e.preventDefault(); const updated = await mutate({ op: 'freeze', title: templateTitle, planId: plan?.id }); if (updated) { setDrawer('templates'); setNotice(updated.templates.at(-1)?.verified ? '已保存有完成记录的流程。' : '已保存流程草稿，尚未完成的步骤会保留。'); } }}><p>{plan ? `保存「${plan.title}」的目标、步骤、备选方法、输入关系与 Skill 版本。` : '保存全部方案的目标、步骤、备选方法、输入关系与 Skill 版本。'}复用时创建新方案，重新连接素材和生成结果。</p><label>配方名称<input value={templateTitle} required maxLength={120} onChange={e => setTemplateTitle(e.target.value)} /></label><button type="submit" className="lab-primary" disabled={busy || !templateTitle.trim()}><Save size={15} />保存当前流程</button><small>步骤完成且存在真实产物时标为“已跑通”；尚未完成的流程保存为草稿。历史失败结果会保留。</small></form>}
        {drawer === 'templates' && <div className="lab-templates">{!graph.templates.length ? <p>成功的方法值得留下。打开一个流程，点击“保存配方”。</p> : graph.templates.map(template => <section key={template.id}><div><BookOpen size={18} /><strong>{template.title}</strong></div><p>{template.nodes.length} 个节点 · {template.verified ? '已跑通' : '流程草稿'} · {new Date(template.createdAt).toLocaleDateString('zh-CN')}</p><button type="button" disabled={busy} onClick={async () => { const updated = await mutate({ op: 'instantiate', templateId: template.id }); if (updated) { setPlanId(updated.plans!.at(-1)!.id); setSelectedId(undefined); setDrawer(null); setNotice('已创建新方案，请连接新素材并继续执行。'); } }}>复用这份配方<ArrowRight size={14} /></button></section>)}</div>}
      </aside>}
    </div>}

    </div>
    {previewMedia && <MediaPreviewDialog key={previewMedia.url} media={previewMedia} hint="关闭后返回原画布位置" onClose={() => setPreview(undefined)} />}
    {(working || dirty || methodDirty) && <footer className="lab-footer">
      <span className="lab-live-dot" aria-hidden="true" />
      {working ? '正在保存…' : '当前节点或方法有未保存的修改'}
    </footer>}
  </section>;
}
