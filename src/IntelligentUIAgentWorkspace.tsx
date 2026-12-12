import { Component, Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { Activity, ArrowRight, Check, ChevronDown, ChevronRight, Code2, CornerUpRight, Film, FlaskConical, FolderOpen, GitBranch, History, ImagePlus, Layers, LayoutDashboard, ListFilter, ListPlus, ListX, LoaderCircle, MessagesSquare, Mic, PanelRightClose, PanelRightOpen, Pin, Play, Plus, SlidersHorizontal, Sparkles, Square, X } from 'lucide-react';
import type { SideChatSession, SideChatTarget } from '../shared/side-chat';
import AgentSideChatPane from './AgentSideChatPane';
import { BloubAvatar } from './bloub/BloubAvatar';
import { BloubCustomizer } from './bloub/BloubCustomizer';
import { DEFAULT_BLOUB_CONFIG, readStoredBloubConfig, resolveAgentBloubState, writeStoredBloubConfig, type BloubAvatarConfig } from './bloub/bloubConfig';
import type { GeneratedVideo, Project } from '../shared/domain';
import type { CanvasComponentInput } from '../shared/agent-canvas-ui';
import { legacyActionMeta, type AgentMessage, type AgentMessageAction } from '../shared/agent-message';
import { agentWorkHistory, createAgentWork } from '../shared/agent-work';
import { summarizeAgentActivity, type AgentActivity } from '../shared/agent-activity';
import type { AgentState } from '../shared/intelligent-ui';
import { agentPanelId, htmlPageTitle, parseAgentAnswer, type AgentAnswerPanel } from '../shared/agent-answer';
import { AGENT_MODELS, DEFAULT_AGENT_EFFORT, DEFAULT_AGENT_MODEL } from '../shared/agent-models';
import { PLATFORM_TOOL_PREFIXES } from '../shared/agent-tools';
import { AGENT_ADAPTATIONS, normalizeAgentAdaptation, type AgentAdaptation } from '../shared/agent-adaptation';
import { AGENT_PRESENTATIONS, normalizeAgentPresentation, type AgentPresentation } from '../shared/agent-presentation';
import type { SkillAssetSummary } from '../shared/skill-assets';
import type { LibraryMedia } from '../shared/media-library';
import type { ExperimentGraph } from '../shared/experiment';
import type { AgentTurnAction, ExperimentProposal, ExperimentRoute } from '../shared/experiment-planning';
import { api } from './api';
import { openComponentLibrary, routePath } from './useUrlSync';
import { libraryFile, mediaChanged } from './mediaLibrary';
import { AgentMessageAttachments, AgentPromptMedia, promptMediaAccept, useAgentPromptMedia } from './AgentPromptMedia';
import { clipboardMediaFiles } from '../shared/prompt-media';
import { groupAgentDeliverables, UNASSIGNED_MEDIA, type MessageDeliverableGroup } from './agentMediaTimeline';
import { library as defaultIntelligentLibrary, quoteOpenUIObjectKeys } from './intelligent-ui/library';
import { runLibraryAction } from './intelligent-ui/actions';
import { buildMixedRuntimeLibrary } from './component-comparison/shadcn-kit';
import { comparisonChangeEvent, comparisonStorageKey, type ComparisonSelection } from './component-comparison/preferences';
import { comparisonSamples } from './component-comparison/samples';
import type { AgentThemeController } from './intelligent-ui/useAgentTheme';
import { agentContrastColor } from './intelligent-ui/theme';
import { AgentWorkSummary } from './intelligent-ui/AgentWorkSummary';
import { AgentConversationText } from './intelligent-ui/AgentConversationText';
import { AgentChatDeliverables } from './intelligent-ui/AgentChatDeliverables';
import { AgentAdaptationControl } from './intelligent-ui/AgentAdaptationControl';
import { AgentPresentationControl } from './intelligent-ui/AgentPresentationControl';
import { AgentMentionPopover, type AgentMentionPopoverHandle } from './intelligent-ui/AgentMentionPopover';
import { AgentModelMenu, formatEffortLabel } from './intelligent-ui/AgentModelMenu';
import { AgentSlashMenu, type AgentSlashMenuHandle, type SlashActionId } from './intelligent-ui/AgentSlashMenu';
import { FrostCornerFiligree, GaugeMeterIcon, LiveWaveSparkleIcon, ProviderModelIcon, ShieldAlertOutlineIcon } from './intelligent-ui/AgentComposerIcons';
import { AgentSeasonalSnow, useSeasonalSnow } from './intelligent-ui/AgentSeasonalSnow';
import { LAUNCHPAD_BG_STORAGE_KEY, LaunchpadColorPlayground } from './intelligent-ui/LaunchpadColorPlayground';
import { loadActiveBackgroundBase } from './landing-background-config';
import { SandboxedHtml } from './intelligent-ui/components/html-view';
import { AgentArtifacts, AgentArtifactIcon, AgentArtifactPreview, AgentTaskAssets, collectAgentArtifacts, type AgentArtifact } from './intelligent-ui/AgentArtifacts';
import { useAgentWorkspaceSplit, type WorkspaceLayoutMode } from './intelligent-ui/useAgentWorkspaceSplit';
import { WorkspaceLayoutMenu, readStoredWorkspaceLayout, writeStoredWorkspaceLayout } from './intelligent-ui/WorkspaceLayoutMenu';
import { hasAgentMediaTask } from './intelligent-ui/media-task';
import { recreateVideoDraft } from './intelligent-ui/video-artifact';
import 'katex/dist/katex.min.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './shadcn.css';
import './intelligent-ui/components/theme.css';
import './intelligent-ui/components/components.css';
import './intelligent-ui/components/map/map.css';
import './component-comparison/shadcn.css';
import './intelligent-ui-agent.css';
import './intelligent-ui/agent-launchpad.css';
import './intelligent-ui/agent-composer-v2.css';
import ExperimentWorkbench from './ExperimentWorkbench';
import type { CanvasStatus } from './experiment-canvas-model';
import AgentCanvasUI from './AgentCanvasUI';
import SkillAssetCenter from './SkillAssetCenter';
import AgentQueuedMessages from './AgentQueuedMessages';
import LangfuseUserPanel from './LangfuseUserPanel';
import OrcaCodeLabPanel from './OrcaCodeLabPanel';
import { useChatLayoutPreferences } from './chatLayoutPreferences';

type AgentModelOption = { model: string; displayName?: string; provider?: string; supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[] };
let cachedAgentModels: AgentModelOption[] | null = null;

const workspaceTabs = [
  { id: 'lab', title: '创作实验台', icon: FlaskConical },
  { id: 'code', title: 'Code Lab', icon: Code2 },
  { id: 'assets', title: '资产中心', icon: Layers },
  { id: 'ui', title: '生成结果', icon: LayoutDashboard },
  { id: 'langfuse', title: 'Trajectory', icon: Activity },
] as const;
const isWorkspaceTab = (tab: string) => workspaceTabs.some(item => item.id === tab);
const isMediaTab = (tab: string) => tab === 'assets';

function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef)) cjk++;
  }
  const other = text.length - cjk;
  return Math.ceil(cjk / 1.5 + other / 4);
}

function modelContextLimit(model: string): number {
  const id = model.toLowerCase();
  if (id.includes('gemini-2.5') || id.includes('gemini-3') || id.includes('gemini-1.5')) return 1_000_000;
  if (id.includes('claude') || id.includes('opus') || id.includes('sonnet') || id.includes('haiku') || id.includes('gpt-5') || id.includes('o3')) return 200_000;
  return 128_000;
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(tokens >= 100_000 ? 0 : 1)}K`;
  return String(tokens);
}

class PanelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert">界面未能显示，请让 Agent 修正这次界面。</p> : this.props.children; }
}

type SessionMode = 'chat' | 'task';

const LAUNCHPAD_STARTERS: Record<SessionMode, { icon: 'film' | 'image' | 'sparkles'; label: string; prompt: string; mode: SessionMode }[]> = {
  task: [
    { icon: 'film', label: '拆解一条参考视频的分镜、节奏与镜头语言', prompt: '请帮我拆解参考视频的分镜节奏、镜头语言和核心钩子，并给出一套可复用的翻拍方案：', mode: 'task' },
    { icon: 'image', label: '为产品生成一组 4K 电商场景主图并对比构图', prompt: '请为我的产品设计 3 套不同风格的高质感电商场景主图方案并生成对比图：', mode: 'task' },
    { icon: 'sparkles', label: '基于素材库批量规划一组短视频分镜与提示词', prompt: '请结合我素材库中的参考素材，帮我规划一组 15 秒短视频的完整分镜脚本和生图提示词：', mode: 'task' },
  ],
  chat: [
    { icon: 'sparkles', label: '头脑风暴 5 个高完播率的短视频创意脚本', prompt: '帮我头脑风暴 5 个适合 TikTok / 短视频平台的高完播率创意脚本，包含前 3 秒钩子和分镜大纲：', mode: 'chat' },
    { icon: 'film', label: '帮我构思一条品牌短片的开场画面与叙事节奏', prompt: '帮我构思一条 30 秒品牌短片的开场画面、氛围光影与叙事节奏：', mode: 'chat' },
    { icon: 'image', label: '聊聊工业风与极简玻璃态的视觉美学拆解', prompt: '从构图、材质光影和信息层级三个维度，帮我拆解工业风与极简玻璃态的视觉美学特点：', mode: 'chat' },
  ],
};

const EXECUTION_MODES: { id: 'turbo' | 'balanced' | 'guided' | 'native'; label: string; desc: string; adaptation: AgentAdaptation }[] = [
  { id: 'turbo', label: 'Turbo', desc: '自动编排与高速创作优先执行', adaptation: 3 },
  { id: 'balanced', label: 'Balanced', desc: '充分解释背景、方案与执行步骤', adaptation: 2 },
  { id: 'guided', label: 'Guided', desc: '轻适配语境，保持自然节奏', adaptation: 1 },
  { id: 'native', label: 'Native', desc: '原生模型默认表达与行为', adaptation: 0 },
];



export default function IntelligentUIAgentWorkspace({ theme, workspaceBackgroundAvailable = false, project, disabled, steerDisabled = disabled, onProjectUpdate, onActivity, liveAgent, cachedAgent, canvasStatus, connected, historyError, taskAssetsOpen: taskAssetsRequested, onOpenTaskAssets, onCloseTaskAssets, onTaskAssetCountChange, entryDraft, onEntryDraftConsumed, bloubConfig, onBloubChange, onOpenLangfuseDev, onOpenAssetLibrary, onFirstMessageSent, onLaunchpadChange, onRightWorkbenchChange }: {
  theme: AgentThemeController;
  workspaceBackgroundAvailable?: boolean;
  project: Project; disabled: boolean; steerDisabled?: boolean;
  onProjectUpdate: (project: Project) => void;
  onActivity?: (id: string, activity: AgentActivity) => void;
  liveAgent?: AgentState; cachedAgent?: AgentState; canvasStatus?: CanvasStatus; connected?: boolean; historyError?: string;
  taskAssetsOpen: boolean; onOpenTaskAssets: () => void; onCloseTaskAssets: () => void;
  onTaskAssetCountChange: (projectId: string, count: number | null) => void;
  entryDraft?: { id: string; text: string } | null; onEntryDraftConsumed?: () => void;
  bloubConfig?: BloubAvatarConfig | null;
  onBloubChange?: (next: BloubAvatarConfig) => void;
  onOpenLangfuseDev?: () => void;
  onOpenAssetLibrary?: () => void;
  onFirstMessageSent?: (projectId: string, prompt: string) => void;
  onLaunchpadChange?: (active: boolean) => void;
  onRightWorkbenchChange?: (active: boolean) => void;
}) {
  const [agent, setAgent] = useState<AgentState>(() => liveAgent || cachedAgent || { status: 'idle', messages: [] });
  const [historyLoaded, setHistoryLoaded] = useState(!!(liveAgent || cachedAgent));
  const [showReconnecting, setShowReconnecting] = useState(false);
  useEffect(() => {
    if (connected) { setShowReconnecting(false); return; }
    const timer = window.setTimeout(() => setShowReconnecting(true), 1500);
    return () => window.clearTimeout(timer);
  }, [connected]);
  const [uiKitSelection, setUiKitSelection] = useState<ComparisonSelection>(() => {
    try {
      const raw = localStorage.getItem(comparisonStorageKey);
      const parsed = raw ? JSON.parse(raw) as Partial<ComparisonSelection> : null;
      if (parsed && parsed.version === 1 && parsed.selections && typeof parsed.selections === 'object') {
        return { version: 1, defaultCatalog: parsed.defaultCatalog, selections: parsed.selections };
      }
    } catch { /* fallback to default */ }
    return { version: 1, defaultCatalog: 'intelligent', selections: {} };
  });
  useEffect(() => {
    const refresh = () => {
      try {
        const raw = localStorage.getItem(comparisonStorageKey);
        const parsed = raw ? JSON.parse(raw) as Partial<ComparisonSelection> : null;
        if (parsed && parsed.version === 1 && parsed.selections && typeof parsed.selections === 'object') {
          setUiKitSelection({ version: 1, defaultCatalog: parsed.defaultCatalog, selections: parsed.selections });
          return;
        }
      } catch { /* ignore */ }
      setUiKitSelection({ version: 1, defaultCatalog: 'intelligent', selections: {} });
    };
    const onStorage = (event: StorageEvent) => { if (event.key === comparisonStorageKey) refresh(); };
    refresh();
    window.addEventListener('storage', onStorage);
    window.addEventListener(comparisonChangeEvent, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(comparisonChangeEvent, refresh);
    };
  }, []);
  const activeUiKit = useMemo(() => {
    const defaultCatalog = uiKitSelection.defaultCatalog || 'intelligent';
    const overrideEntries = Object.entries(uiKitSelection.selections || {});
    if (!overrideEntries.length && defaultCatalog !== 'shadcn') {
      return { defaultCatalog, overrideCount: 0, library: defaultIntelligentLibrary };
    }
    const typeToComponents = new Map<string, readonly string[]>();
    for (const sample of comparisonSamples(window.location.origin)) {
      const names = sample.variants.intelligent?.components ?? [];
      if (names.length) typeToComponents.set(sample.id, names);
    }
    const componentOverrides: Record<string, string> = {};
    for (const [typeId, catalogId] of overrideEntries) {
      const names = typeToComponents.get(typeId) ?? (typeId.startsWith('component:') ? [typeId.slice('component:'.length)] : []);
      for (const name of names) componentOverrides[name] = catalogId;
    }
    return {
      defaultCatalog,
      overrideCount: overrideEntries.length,
      library: buildMixedRuntimeLibrary(defaultCatalog, componentOverrides),
    };
  }, [uiKitSelection]);
  useEffect(() => {
    if (!liveAgent) return;
    setAgent(liveAgent);
    setHistoryLoaded(true);
  }, [liveAgent]);
  useEffect(() => {
    if (liveAgent || !cachedAgent) return;
    setAgent(cachedAgent);
    setHistoryLoaded(true);
  }, [liveAgent, cachedAgent]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [queueSaving, setQueueSaving] = useState(false);
  const queueSavingRef = useRef(false);
  const [queueEnabled, setQueueEnabled] = useState(() => {
    try { return localStorage.getItem(`sail-agent-queue-enabled:${project.id}`) !== 'false'; }
    catch { return true; }
  });
  const [error, setError] = useState('');
  const activity = summarizeAgentActivity(agent);
  useEffect(() => {
    if (historyLoaded) onActivity?.(project.id, activity);
  }, [project.id, historyLoaded, activity.status, activity.updatedAt, activity.completedAt, onActivity]);
  const [pendingUser, setPendingUser] = useState<(AgentMessage & { afterCount: number }) | null>(null);
  const [modelMenu, setModelMenu] = useState(false);
  const [modelSaving, setModelSaving] = useState(false);
  const [orchestratorEnabled, setOrchestratorEnabledState] = useState<boolean>(() => {
    try { return localStorage.getItem('sail-agent-orchestrator-enabled') !== 'false'; }
    catch { return true; }
  });
  const setOrchestratorEnabled = useCallback((next: boolean) => {
    setOrchestratorEnabledState(next);
    try { localStorage.setItem('sail-agent-orchestrator-enabled', String(next)); } catch { /* ignore */ }
  }, []);
  const [seasonalSnow, setSeasonalSnow] = useSeasonalSnow();
  const [turboMenuOpen, setTurboMenuOpen] = useState(false);
  const [executionMode, setExecutionMode] = useState<'turbo' | 'balanced' | 'guided' | 'native'>('turbo');
  const turboPickerRef = useRef<HTMLDivElement>(null);
  const turboToggleRef = useRef<HTMLButtonElement>(null);
  const turboPopoverRef = useRef<HTMLDivElement>(null);
  const [turboMenuPos, setTurboMenuPos] = useState<{ top?: number; bottom?: number; right: number }>({ top: 0, right: 0 });
  const [listening, setListening] = useState(false);
  const speechRef = useRef<{ stop: () => void } | null>(null);
  const modelMenuId = useId();
  const modelPicker = useRef<HTMLDivElement>(null);
  const modelToggle = useRef<HTMLButtonElement>(null);
  const { preferences: chatLayout } = useChatLayoutPreferences();
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const contextPickerRef = useRef<HTMLDivElement>(null);
  const contextToggleRef = useRef<HTMLButtonElement>(null);
  const [adaptationSaving, setAdaptationSaving] = useState(false);
  const [presentationSaving, setPresentationSaving] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const preferencesId = useId();
  const preferencesToggle = useRef<HTMLButtonElement>(null);
  const preferencesPanel = useRef<HTMLDivElement>(null);
  const [bloubOpen, setBloubOpen] = useState(false);
  const bloubToggle = useRef<HTMLButtonElement>(null);
  const bloubPanel = useRef<HTMLDivElement>(null);
  const workspaceLayout = 'chat-left' as WorkspaceLayoutMode;
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const layoutToggle = useRef<HTMLButtonElement>(null);
  const layoutPanel = useRef<HTMLDivElement>(null);
  const [leftWingTab, setLeftWingTab] = useState<'preview' | 'artifacts' | 'results'>('preview');
  const [leftWingArtifactId, setLeftWingArtifactId] = useState<string | null>(null);
  const preferenceSavingRef = useRef(false);
  const [models, setModels] = useState<AgentModelOption[]>(() => cachedAgentModels || []);
  const [selectedTab, setSelectedTab] = useState('lab');
  const [openArtifactTabs, setOpenArtifactTabs] = useState<string[]>([]);
  const [previewTabId, setPreviewTabId] = useState<string | null>(null);
  const lastWorkspaceView = useRef('lab');
  const mediaTask = hasAgentMediaTask(project, agent);
  const taskAssetsOpen = mediaTask && taskAssetsRequested;
  const coreTabs = useMemo(() => workspaceTabs.filter(tab => mediaTask || !isMediaTab(tab.id)), [mediaTask]);
  const coreTabIds = useMemo(() => coreTabs.map(tab => tab.id), [coreTabs]);
  const fallbackCoreView = coreTabIds.includes(lastWorkspaceView.current as (typeof coreTabIds)[number]) ? lastWorkspaceView.current : 'lab';
  const rightView = coreTabIds.includes(selectedTab as (typeof coreTabIds)[number]) || openArtifactTabs.includes(selectedTab)
    ? selectedTab
    : fallbackCoreView;
  const [tabMenu, setTabMenu] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const split = useAgentWorkspaceSplit(workspaceLayout);
  const summaryToggle = useRef<HTMLButtonElement>(null);
  const tabMenuContainer = useRef<HTMLDivElement>(null);
  const panelHistory = useRef<{ loaded: boolean; id?: string }>({ loaded: false });
  const output = useRef<HTMLDivElement>(null);
  const tabStrip = useRef<HTMLElement>(null);
  const taskAssetsPanel = useRef<HTMLDivElement>(null);
  const closeTaskAssets = useRef(onCloseTaskAssets);
  closeTaskAssets.current = onCloseTaskAssets;
  const scroll = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const sendingRef = useRef(false);
  const mediaInput = useRef<HTMLInputElement>(null);
  const composerText = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!entryDraft) return;
    setDraft(entryDraft.text);
    composerText.current?.focus({ preventScroll: true });
    onEntryDraftConsumed?.();
  }, [entryDraft?.id]);
  const loadVideoDetails = useCallback((id: string, signal: AbortSignal) => api<GeneratedVideo>(`/api/projects/${project.id}/agent/videos/${id}/details`, { signal }), [project.id]);
  const running = sending || agent.status === 'running';
  const steering = agent.status === 'running';
  const queueByDefault = steering && queueEnabled;
  const queuedMessages = agent.queue || [];
  const currentModel = agent.model || DEFAULT_AGENT_MODEL;
  const currentEffort = agent.effort || DEFAULT_AGENT_EFFORT;
  const modelOptions = (models.length ? models : [{ model: currentModel, displayName: AGENT_MODELS.find(model => model.id === currentModel)?.label }]).map(model => ({
    ...model,
    label: (model.displayName !== model.model && model.displayName) || AGENT_MODELS.find(option => option.id === model.model)?.label || model.model,
  }));
  const currentModelEntry = modelOptions.find(model => model.model === currentModel);
  const currentModelLabel = currentModelEntry?.label || currentModel;
  const adaptation = normalizeAgentAdaptation(agent.adaptation);
  useEffect(() => {
    if (adaptation === 3) setExecutionMode('turbo');
    else if (adaptation === 2) setExecutionMode('balanced');
    else if (adaptation === 1) setExecutionMode('guided');
    else if (adaptation === 0) setExecutionMode('native');
  }, [adaptation]);

  useLayoutEffect(() => {
    if (!turboMenuOpen) return;
    const updatePosition = () => {
      const rect = turboToggleRef.current?.getBoundingClientRect();
      if (!rect) return;
      const right = Math.max(12, Math.round(window.innerWidth - rect.right));
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow >= 290) {
        setTurboMenuPos({ top: Math.round(rect.bottom + 10), right });
      } else {
        setTurboMenuPos({ bottom: Math.round(window.innerHeight - rect.top + 10), right });
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [turboMenuOpen]);
  const presentation = normalizeAgentPresentation(agent.presentation);
  const preferencesTitle = `结果呈现：${AGENT_PRESENTATIONS.find(option => option.value === presentation)!.label}；创作适配：${AGENT_ADAPTATIONS[adaptation].label}`;
  const media = useAgentPromptMedia({ project, messages: agent.messages, disabled: disabled || running || !historyLoaded, onProjectUpdate, onError: setError });
  const mediaDisabled = disabled || running || media.working || !historyLoaded;
  const queueDisabled = steerDisabled || sending || queueSaving || !historyLoaded || media.working || adaptationSaving || presentationSaving || modelSaving;
  const sendDisabled = (steering ? steerDisabled : disabled) || sending || queueSaving || !historyLoaded || media.working || adaptationSaving || presentationSaving || modelSaving || (steering && !agent.turnId);
  const messages = useMemo(() => pendingUser && !agent.messages.slice(pendingUser.afterCount).some(message => message.role === 'user' && (message.text === pendingUser.text || (!!pendingUser.action?.proposalId && message.action?.proposalId === pendingUser.action.proposalId)))
    ? [...agent.messages, pendingUser] : agent.messages, [agent.messages, pendingUser]);
  const [sessionMode, setSessionModeState] = useState<SessionMode>(() => {
    try {
      const saved = localStorage.getItem(`sail-agent-session-mode:${project.id}`);
      if (saved === 'chat' || saved === 'task') return saved;
    } catch { /* ignore */ }
    return 'task';
  });
  const setSessionMode = useCallback((mode: SessionMode) => {
    setSessionModeState(mode);
    try { localStorage.setItem(`sail-agent-session-mode:${project.id}`, mode); } catch { /* ignore */ }
  }, [project.id]);
  const [rightPaneOpen, setRightPaneOpen] = useState<boolean>(() => sessionMode === 'task');
  const turnTouchedWorkbenchRef = useRef(false);
  const initialPaneSyncedRef = useRef(false);
  const prevRunningRef = useRef(running);
  const isLaunchpad = historyLoaded && !historyError && messages.length === 0 && !running;
  const isSingleColumn = isLaunchpad || (!rightPaneOpen && !taskAssetsOpen);
  const [launchpadBaseColor, setLaunchpadBaseColor] = useState(() => loadActiveBackgroundBase(LAUNCHPAD_BG_STORAGE_KEY));
  const launchpadIsLight = agentContrastColor(launchpadBaseColor) === '#000000';
  useEffect(() => {
    onLaunchpadChange?.(isLaunchpad && !launchpadIsLight);
    return () => { onLaunchpadChange?.(false); };
  }, [isLaunchpad, launchpadIsLight, onLaunchpadChange]);
  const rightWorkbenchVisible = !isSingleColumn;
  useEffect(() => {
    onRightWorkbenchChange?.(rightWorkbenchVisible);
    return () => { onRightWorkbenchChange?.(false); };
  }, [rightWorkbenchVisible, onRightWorkbenchChange]);
  useEffect(() => {
    if (!isLaunchpad) {
      document.documentElement.style.removeProperty('--launchpad-base');
      return;
    }
    document.documentElement.style.setProperty('--launchpad-base', launchpadBaseColor);
    return () => { document.documentElement.style.removeProperty('--launchpad-base'); };
  }, [isLaunchpad, launchpadBaseColor]);
  const [mountedSkills, setMountedSkills] = useState<SkillAssetSummary[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionFilter, setMentionFilter] = useState<'all' | 'skills'>('all');
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const mentionRef = useRef<AgentMentionPopoverHandle>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashRange, setSlashRange] = useState<{ start: number; end: number } | null>(null);
  const slashRef = useRef<AgentSlashMenuHandle>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);
  const syncMentionFromText = useCallback((text: string, caret: number | null) => {
    const pos = caret ?? text.length;
    const prefix = text.slice(0, pos);
    const atMatch = /(^|\s)@([^\s@]*)$/.exec(prefix);
    if (atMatch) {
      const start = pos - atMatch[2].length - 1;
      setMentionOpen(true);
      setMentionFilter('all');
      setMentionQuery(atMatch[2]);
      setMentionRange({ start, end: pos });
      setSlashOpen(false);
      setSlashRange(null);
      setSlashQuery('');
      return;
    }
    if (mentionRange) {
      setMentionOpen(false);
      setMentionRange(null);
      setMentionQuery('');
    }
    const slashMatch = /(^|\s)\/([^\s/]*)$/.exec(prefix);
    if (slashMatch) {
      const start = pos - slashMatch[2].length - 1;
      setSlashOpen(true);
      setSlashQuery(slashMatch[2]);
      setSlashRange({ start, end: pos });
    } else if (slashRange) {
      setSlashOpen(false);
      setSlashRange(null);
      setSlashQuery('');
    }
  }, [mentionRange, slashRange]);
  const stripSlashToken = useCallback(() => {
    if (!slashRange) return;
    setDraft(prev => {
      const before = prev.slice(0, slashRange.start);
      const after = prev.slice(slashRange.end);
      return `${before}${after}`.replace(/\s{2,}/g, ' ').trimStart();
    });
    setSlashRange(null);
    setSlashQuery('');
  }, [slashRange]);
  const toggleVoiceInput = useCallback(() => {
    if (listening && speechRef.current) {
      speechRef.current.stop();
      speechRef.current = null;
      setListening(false);
      return;
    }
    const SpeechCtor = (window as unknown as { SpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void }; webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void } }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void } }).webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError('当前浏览器暂不支持原生语音识别，请使用 Chrome 或 Safari 体验语音输入。');
      return;
    }
    try {
      const recognition = new SpeechCtor();
      recognition.lang = navigator.language || 'zh-CN';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = event => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0]?.transcript || '';
        }
        if (transcript.trim()) {
          setDraft(prev => prev ? `${prev.trimEnd()} ${transcript.trim()}` : transcript.trim());
          composerText.current?.focus({ preventScroll: true });
        }
      };
      recognition.onerror = () => {
        setListening(false);
        speechRef.current = null;
      };
      recognition.onend = () => {
        setListening(false);
        speechRef.current = null;
      };
      speechRef.current = recognition;
      setListening(true);
      setError('');
      recognition.start();
    } catch {
      setListening(false);
      speechRef.current = null;
    }
  }, [listening]);
  useEffect(() => () => { speechRef.current?.stop(); }, []);
  const handleSlashAction = useCallback((actionId: SlashActionId) => {
    stripSlashToken();
    setSlashOpen(false);
    switch (actionId) {
      case 'model':
        setModelMenu(true);
        setTurboMenuOpen(false);
        setPreferencesOpen(false);
        break;
      case 'orchestrator':
        setOrchestratorEnabled(!orchestratorEnabled);
        break;
      case 'turbo':
        setTurboMenuOpen(true);
        setModelMenu(false);
        break;
      case 'settings':
        setPreferencesOpen(true);
        setModelMenu(false);
        setTurboMenuOpen(false);
        break;
      case 'assets':
        if (onOpenAssetLibrary) onOpenAssetLibrary();
        else mediaInput.current?.click();
        break;
      case 'voice':
        toggleVoiceInput();
        break;
      case 'snow':
        setSeasonalSnow(!seasonalSnow);
        break;
      case 'clear':
        setDraft('');
        setMountedSkills([]);
        break;
    }
    composerText.current?.focus({ preventScroll: true });
  }, [stripSlashToken, orchestratorEnabled, setOrchestratorEnabled, onOpenAssetLibrary, toggleVoiceInput, seasonalSnow, setSeasonalSnow]);
  const stripMentionToken = useCallback(() => {
    if (!mentionRange) return;
    setDraft(prev => {
      const before = prev.slice(0, mentionRange.start);
      const after = prev.slice(mentionRange.end);
      return `${before}${after}`.replace(/\s{2,}/g, ' ');
    });
    setMentionRange(null);
    setMentionQuery('');
  }, [mentionRange]);
  const selectMentionSkill = useCallback((skill: SkillAssetSummary) => {
    setMountedSkills(prev => prev.some(item => item.id === skill.id) ? prev.filter(item => item.id !== skill.id) : [...prev, skill]);
    stripMentionToken();
    setMentionOpen(false);
    composerText.current?.focus({ preventScroll: true });
  }, [stripMentionToken]);
  const selectMentionMedia = useCallback(async (item: LibraryMedia) => {
    stripMentionToken();
    setMentionOpen(false);
    if (mediaDisabled) return;
    if (media.attachments.some(a => (a.mediaId && a.mediaId === item.id) || (item.filename && a.filename === item.filename))) {
      composerText.current?.focus({ preventScroll: true });
      return;
    }
    try {
      let updated: Project;
      if (item.filename) {
        updated = await api<Project>(`/api/projects/${project.id}/library-assets`, { method: 'POST', body: JSON.stringify({ mediaId: item.id }) });
      } else {
        const file = await libraryFile(item);
        const kind = item.kind === 'video' ? 'video' : 'product';
        const form = new FormData(); form.append('file', file);
        updated = await api<Project>(`/api/projects/${project.id}/assets/${kind}?source=library`, { method: 'POST', body: form });
      }
      onProjectUpdate(updated);
      mediaChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '素材引用失败，请重试。');
    }
    composerText.current?.focus({ preventScroll: true });
  }, [stripMentionToken, mediaDisabled, media.attachments, project.id, onProjectUpdate]);
  const { deliverablesByMessage, imageUrlsByMessage } = useMemo(() => groupAgentDeliverables(messages, project.agentImages || [], project.generatedVideos, project.composedVideos || [], agent.experiment), [messages, project.agentImages, project.generatedVideos, project.composedVideos, agent.experiment]);
  const workHistory = useMemo(() => agentWorkHistory(messages, running), [messages, running]);
  const artifacts = useMemo(() => collectAgentArtifacts(project, agent.messages, agent.intelligentPanel, agent.experiment, agent.orca), [project.assets, project.agentImages, project.generatedVideos, project.composedVideos, project.referenceSceneTable, project.productionStoryboards, project.videoProductionPlan, agent.messages, agent.intelligentPanel, agent.experiment, agent.orca]);
  const sceneTableArtifact = artifacts.find(artifact => artifact.kind === 'scene-table');
  const productionPlanArtifact = artifacts.find(artifact => artifact.kind === 'video-production');
  const taskAssetCount = mediaTask ? artifacts.filter(artifact => artifact.kind !== 'ui' || artifact.format === 'html').length : null;
  useEffect(() => { onTaskAssetCountChange(project.id, taskAssetCount); }, [project.id, taskAssetCount, onTaskAssetCountChange]);
  const activeArtifact = artifacts.find(artifact => artifact.id === rightView);
  const activate = (tab: string, options?: boolean | { automatic?: boolean; pin?: boolean }) => {
    const automatic = typeof options === 'boolean' ? options : !!options?.automatic;
    const pin = typeof options === 'object' ? !!options.pin : false;
    if ((automatic && taskAssetsOpen) || (!mediaTask && isMediaTab(tab))) return;
    if (automatic) turnTouchedWorkbenchRef.current = true;
    setRightPaneOpen(true);
    closeTaskAssets.current();
    if (isWorkspaceTab(tab)) {
      lastWorkspaceView.current = tab;
    } else {
      const alreadyOpen = openArtifactTabs.includes(tab);
      setOpenArtifactTabs(current => {
        if (current.includes(tab)) return current;
        if (!pin && previewTabId && current.includes(previewTabId)) {
          return current.map(item => item === previewTabId ? tab : item);
        }
        return [...current, tab];
      });
      if (pin) {
        setPreviewTabId(current => current === tab ? null : current);
      } else if (!alreadyOpen) {
        setPreviewTabId(tab);
      }
    }
    setSelectedTab(tab);
    setTabMenu(false);
  };
  const pinTab = (tab: string) => {
    if (previewTabId === tab) setPreviewTabId(null);
  };
  const closeTab = (tab: string) => {
    const index = openArtifactTabs.indexOf(tab);
    const next = openArtifactTabs.filter(value => value !== tab);
    setOpenArtifactTabs(next);
    if (previewTabId === tab) setPreviewTabId(null);
    if (rightView === tab) {
      setSelectedTab(next[Math.min(index, next.length - 1)] || fallbackCoreView);
    }
  };
  const closeAllArtifactTabs = () => {
    setOpenArtifactTabs([]);
    setPreviewTabId(null);
    setTabMenu(false);
    if (!isWorkspaceTab(rightView)) setSelectedTab(fallbackCoreView);
  };
  const closeOtherArtifactTabs = (keepTab: string) => {
    setOpenArtifactTabs([keepTab]);
    if (previewTabId && previewTabId !== keepTab) setPreviewTabId(null);
    setSelectedTab(keepTab);
    setTabMenu(false);
  };
  useEffect(() => {
    const strip = tabStrip.current;
    const active = strip?.querySelector<HTMLElement>('.active');
    if (!strip || !active) return;
    const viewport = strip.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < viewport.left) strip.scrollLeft += tab.left - viewport.left - 8;
    else if (tab.right > viewport.right) strip.scrollLeft += tab.right - viewport.right + 8;
  }, [rightView, openArtifactTabs, taskAssetsOpen]);
  const closeSummary = () => { setSummaryOpen(false); summaryToggle.current?.focus(); };
  const openArtifact = (artifact: AgentArtifact, pin = false) => {
    activate(artifact.id, { pin });
    if ((output.current?.clientWidth || 1200) <= 720) setSummaryOpen(false);
  };

  useEffect(() => {
    if (!taskAssetsOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = taskAssetsPanel.current;
    panel?.focus({ preventScroll: true });
    return () => {
      if ((document.activeElement === document.body || panel?.contains(document.activeElement)) && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [taskAssetsOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const target = event.target;
        const isEditable = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
        if (!isEditable) {
          const digitMatch = /^Digit([1-5])$/.exec(event.code);
          if (digitMatch) {
            const targetTab = coreTabs[Number(digitMatch[1]) - 1];
            if (targetTab) { event.preventDefault(); activate(targetTab.id); return; }
          }
          if (event.code === 'KeyW' && !taskAssetsOpen && !isWorkspaceTab(rightView) && openArtifactTabs.includes(rightView)) {
            event.preventDefault(); closeTab(rightView); return;
          }
        }
      }
      if (event.key !== 'Escape') return;
      if (layoutMenuOpen) { setLayoutMenuOpen(false); layoutToggle.current?.focus(); return; }
      if (bloubOpen) { setBloubOpen(false); bloubToggle.current?.focus(); return; }
      if (turboMenuOpen) { setTurboMenuOpen(false); turboToggleRef.current?.focus(); return; }
      if (contextMenuOpen) { setContextMenuOpen(false); contextToggleRef.current?.focus(); return; }
      if (modelMenu) { setModelMenu(false); modelToggle.current?.focus(); return; }
      if (preferencesOpen) { setPreferencesOpen(false); preferencesToggle.current?.focus(); return; }
      if (taskAssetsOpen) { closeTaskAssets.current(); return; }
      setModelMenu(false);
      setTurboMenuOpen(false);
      setContextMenuOpen(false);
      setTabMenu(false);
      if (summaryOpen) { setSummaryOpen(false); summaryToggle.current?.focus(); }
    };
    const onOutsideInteraction = (event: PointerEvent | FocusEvent) => {
      if (layoutMenuOpen && event.target instanceof Node && !layoutPanel.current?.contains(event.target) && !layoutToggle.current?.contains(event.target)) setLayoutMenuOpen(false);
      if (bloubOpen && event.target instanceof Node && !bloubPanel.current?.contains(event.target) && !bloubToggle.current?.contains(event.target)) setBloubOpen(false);
      if (turboMenuOpen && event.target instanceof Node && !turboPickerRef.current?.contains(event.target) && !turboPopoverRef.current?.contains(event.target)) setTurboMenuOpen(false);
      if (contextMenuOpen && event.target instanceof Node && !contextPickerRef.current?.contains(event.target)) setContextMenuOpen(false);
      if (preferencesOpen && event.target instanceof Node && !preferencesPanel.current?.contains(event.target) && !preferencesToggle.current?.contains(event.target)) setPreferencesOpen(false);
      if (tabMenu && event.target instanceof Node && !tabMenuContainer.current?.contains(event.target)) setTabMenu(false);
      if (mentionOpen && event.target instanceof Node && !composerFormRef.current?.contains(event.target)) { setMentionOpen(false); setMentionRange(null); }
      if (slashOpen && event.target instanceof Node && !composerFormRef.current?.contains(event.target)) { setSlashOpen(false); setSlashRange(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onOutsideInteraction);
    window.addEventListener('focusin', onOutsideInteraction);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('pointerdown', onOutsideInteraction); window.removeEventListener('focusin', onOutsideInteraction); };
  }, [summaryOpen, preferencesOpen, taskAssetsOpen, modelMenu, turboMenuOpen, contextMenuOpen, bloubOpen, layoutMenuOpen, tabMenu, mentionOpen, slashOpen, coreTabs, rightView, openArtifactTabs, previewTabId]);
  useEffect(() => {
    if (preferencesOpen) preferencesPanel.current?.querySelector<HTMLElement>('select:not(:disabled), button')?.focus();
  }, [preferencesOpen]);
  useEffect(() => {
    if (!modelMenu || cachedAgentModels?.length) return;
    let alive = true;
    void api<AgentModelOption[]>(`/api/projects/${project.id}/agent/models`).then(list => {
      cachedAgentModels = list;
      if (alive) setModels(list);
    }).catch(() => {});
    return () => { alive = false; };
  }, [project.id, modelMenu]);
  useEffect(() => {
    if (!nearBottom.current) return;
    const raf = window.requestAnimationFrame(() => {
      const el = scroll.current;
      if (!el || !nearBottom.current) return;
      const targetTop = Math.max(0, el.scrollHeight - el.clientHeight);
      if (targetTop - el.scrollTop > 1) el.scrollTop = targetTop;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [messages, agent.activity, sending]);

  const updateQueue = async (suffix: string, method: 'POST' | 'PATCH' | 'DELETE', body?: { prompt?: string; expectedTurnId?: string }) => {
    if (queueDisabled || queueSavingRef.current || sendingRef.current || media.busy.current || preferenceSavingRef.current) return false;
    queueSavingRef.current = true; setQueueSaving(true); setError('');
    try {
      await api<AgentState>(`/api/projects/${project.id}/agent/queue${suffix}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      try { setAgent(await api<AgentState>(`/api/projects/${project.id}/agent`)); }
      catch { /* The queue was saved; SSE restores the latest state on reconnect. */ }
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : '队列更新失败，请重试。'); return false; }
    finally { queueSavingRef.current = false; setQueueSaving(false); }
  };
  const queueDraft = async () => {
    const text = draft;
    if (!text.trim()) return;
    if (!steering && media.attachments.length) { setError('队列仅支持文字，请先发送或移除附件。'); return; }
    if (await updateQueue('', 'POST', { prompt: text })) setDraft(current => current === text ? '' : current);
  };
  const send = async (text: string, includeAttachments = true, referencePlanVideoId?: string) => {
    const attachments = steering || !includeAttachments ? [] : media.attachments.slice();
    const skillsToMount = steering ? [] : mountedSkills.slice();
    const rawPrompt = text.trim() ? text : attachments.length ? '请查看附件中的参考素材。' : skillsToMount.length ? `请使用已挂载的 Skill「${skillsToMount.map(s => s.name).join('、')}」开始创作。` : '';
    if (!rawPrompt.trim() || sendDisabled || (referencePlanVideoId && steering) || media.busy.current || sendingRef.current || queueSavingRef.current || preferenceSavingRef.current) return;
    const skillPrefix = skillsToMount.length && text.trim() ? `[已挂载 Skill: ${skillsToMount.map(s => s.name).join('、')}] ` : '';
    const prompt = `${skillPrefix}${rawPrompt}`;
    const wasEmpty = agent.messages.length === 0;
    const images = attachments.filter(asset => asset.kind === 'product');
    const videos = attachments.filter(asset => asset.kind === 'video');
    const audios = attachments.filter(asset => asset.kind === 'audio');
    const attachmentOrder = attachments.map(asset => asset.id);
    setMentionOpen(false);
    setMentionRange(null);
    if (!steering) turnTouchedWorkbenchRef.current = skillsToMount.length > 0;
    if (skillsToMount.length > 0) setRightPaneOpen(true);
    sendingRef.current = true; setSending(true); setError(''); nearBottom.current = true;
    const createdAt = new Date().toISOString();
    setPendingUser({ id: `pending:${crypto.randomUUID()}`, role: 'user', text: prompt, createdAt, images, videos, audios, attachmentOrder, attachmentsSent: false, work: createAgentWork(createdAt), afterCount: agent.messages.length });
    try {
      if (skillsToMount.length) {
        let currentRevision = agent.experiment?.revision || 0;
        for (const skill of skillsToMount) {
          try {
            const updatedGraph = await api<ExperimentGraph>(`/api/skill-assets/${skill.id}/use`, {
              method: 'POST',
              body: JSON.stringify({ projectId: project.id, releaseId: skill.releaseId, mode: 'skill', expectedRevision: currentRevision }),
            });
            currentRevision = updatedGraph.revision;
            setAgent(current => ({ ...current, experiment: updatedGraph }));
          } catch { /* Proceed with prompt even if graph mount fails. */ }
        }
        setMountedSkills([]);
      }
      const request = steering ? { prompt, expectedTurnId: agent.turnId } : {
        prompt, imageIds: images.map(image => image.id), videoIds: videos.map(video => video.id), audioIds: audios.map(audio => audio.id), attachmentOrder, referencePlanVideoId,
      };
      const accepted = await api<AgentState>(`/api/projects/${project.id}/agent/${steering ? 'steer' : 'turns'}`, { method: 'POST', body: JSON.stringify(request) });
      media.markSent(attachmentOrder);
      setDraft(current => current === text ? '' : current);
      if (wasEmpty) onFirstMessageSent?.(project.id, rawPrompt);
      if (connected) {
        setAgent(current => accepted.messages.length >= current.messages.length ? accepted : current);
        setPendingUser(null);
      } else {
        try {
          setAgent(await api<AgentState>(`/api/projects/${project.id}/agent`));
          setPendingUser(null);
        } catch {
          setAgent(current => accepted.messages.length >= current.messages.length ? accepted : current);
          setPendingUser(null);
        }
      }
    } catch (failure) { setPendingUser(null); setError(failure instanceof Error ? failure.message : '发送失败，请重试。'); }
    finally { sendingRef.current = false; setSending(false); }
  };
  const sendAction = async (action: AgentTurnAction, meta: AgentMessageAction) => {
    if (steering || sendDisabled || media.busy.current || sendingRef.current || queueSavingRef.current || preferenceSavingRef.current) return;
    const wasEmpty = agent.messages.length === 0;
    const displayText = meta.title;
    setMentionOpen(false);
    setMentionRange(null);
    turnTouchedWorkbenchRef.current = true;
    setRightPaneOpen(true);
    sendingRef.current = true; setSending(true); setError(''); nearBottom.current = true;
    const createdAt = new Date().toISOString();
    setPendingUser({ id: `pending:${crypto.randomUUID()}`, role: 'user', text: displayText, action: meta, createdAt, attachmentsSent: false, work: createAgentWork(createdAt), afterCount: agent.messages.length });
    try {
      const accepted = await api<AgentState>(`/api/projects/${project.id}/agent/turns`, {
        method: 'POST',
        body: JSON.stringify({ action, imageIds: [], videoIds: [], audioIds: [], attachmentOrder: [] }),
      });
      if (wasEmpty) onFirstMessageSent?.(project.id, displayText);
      if (connected) {
        setAgent(current => accepted.messages.length >= current.messages.length ? accepted : current);
        setPendingUser(null);
      } else {
        try {
          setAgent(await api<AgentState>(`/api/projects/${project.id}/agent`));
          setPendingUser(null);
        } catch {
          setAgent(current => accepted.messages.length >= current.messages.length ? accepted : current);
          setPendingUser(null);
        }
      }
    } catch (failure) { setPendingUser(null); setError(failure instanceof Error ? failure.message : '发送失败，请重试。'); }
    finally { sendingRef.current = false; setSending(false); }
  };
  const submitDraft = () => queueByDefault ? queueDraft() : send(draft);
  const toggleQueuing = () => setQueueEnabled(current => {
    const next = !current;
    try { localStorage.setItem(`sail-agent-queue-enabled:${project.id}`, String(next)); } catch { /* Keep the setting for this page. */ }
    return next;
  });
  const onAction = (event: ActionEvent) => {
    const local = runLibraryAction(event);
    if (local) { void local.then(ok => { if (!ok) setError('复制未成功，请重试。'); }); return; }
    const fields = Object.keys(event.params || {}).length || Object.keys(event.formState || {}).length
      ? `\n${JSON.stringify({ action: event.type, params: event.params, formState: event.formState })}` : '';
    void send(`${event.humanFriendlyMessage || event.type}${fields}`);
  };
  const tools = useMemo(() => Object.fromEntries(
    ['get_creative', 'discover_experiment_methods', 'read_experiment_method', 'show_intelligent_ui', 'show_canvas_component', 'analyze_reference', 'save_video_production', 'build_video_storyboard', 'compose_video', 'ffmpeg_skill', 'generate_image', 'generate_video', 'generate_minimax_video', 'generate_first_last_frame_video', 'recover_video', 'edit_grid_prompt', 'generate_grid_video', 'update_experiment', 'import_experiment_skill', 'bind_experiment_source', 'publish_coding_preview', 'run_coding_judge'].flatMap(name =>
      [name, ...PLATFORM_TOOL_PREFIXES.map(prefix => `${prefix}${name}`)].map(alias => [alias, (args: Record<string, unknown>) => api(`/api/projects/${project.id}/agent/intelligent-tool`, { method: 'POST', body: JSON.stringify({ name, args }) })]),
    ),
  ), [project.id]);
  const latestUser = messages.filter(message => message.role === 'user').at(-1);
  const programs = useMemo(() => agent.messages.flatMap(message => message.role === 'assistant'
    ? parseAgentAnswer(message.text).panels.map((panel, index) => ({ ...panel, id: agentPanelId(message.id, index), messageId: message.id, createdAt: message.createdAt })) : []), [agent.messages]);
  const latestProgram = programs.filter(program => !latestUser || program.createdAt >= latestUser.createdAt).at(-1);
  const currentPanels = programs.filter(program => !latestUser || program.createdAt >= latestUser.createdAt);
  const published = agent.intelligentPanel && (!latestUser || agent.intelligentPanel.createdAt >= latestUser.createdAt) ? agent.intelligentPanel : undefined;
  const shownPanels: (AgentAnswerPanel & { id: string })[] = activeArtifact?.kind === 'ui' && activeArtifact.source
    ? [{ id: activeArtifact.id, format: activeArtifact.format || 'openui', source: activeArtifact.source, complete: activeArtifact.complete ?? true }]
    : latestProgram && (!published || latestProgram.createdAt >= published.createdAt) ? currentPanels
    : published ? [{ ...published, format: 'openui', complete: true }] : [];
  const latestPanelId = latestProgram?.id || published?.id;
  useEffect(() => {
    if (!historyLoaded) return;
    const previous = panelHistory.current;
    panelHistory.current = { loaded: true, id: latestPanelId };
    if (previous.loaded && latestPanelId && latestPanelId !== previous.id) activate('ui', true);
  }, [historyLoaded, latestPanelId]);

  const [workflowRequest, setWorkflowRequest] = useState(0);
  const [componentError, setComponentError] = useState('');
  const canvasComponents = agent.canvasComponents || [];
  const componentIds = canvasComponents.map(component => component.id).join('|');
  const previousComponents = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!historyLoaded) return;
    if (mediaTask && !taskAssetsOpen && componentIds && previousComponents.current !== undefined && previousComponents.current !== componentIds) {
      const previousIds = new Set(previousComponents.current.split('|'));
      if (canvasComponents.some(component => !previousIds.has(component.id))) {
        activate('lab', true);
        setWorkflowRequest(request => request + 1);
      }
    }
    previousComponents.current = componentIds;
  }, [historyLoaded, componentIds, mediaTask, taskAssetsOpen]);

  const changeWorkflowComponent = (id: string, patch?: Partial<CanvasComponentInput>) => {
    setComponentError('');
    void api(`/api/projects/${project.id}/agent/canvas-components/${id}`, patch
      ? { method: 'PATCH', body: JSON.stringify(patch) }
      : { method: 'DELETE' })
      .catch(error => setComponentError(error instanceof Error ? error.message : '组件更新失败'));
  };
  const workflowControls = mediaTask && <div className="lab-flow-controls">
    <AgentCanvasUI components={canvasComponents} grids={project.storyboardGrids || []} onUpdate={changeWorkflowComponent} onClose={changeWorkflowComponent} onDraft={text => { setDraft(text); composerText.current?.focus({ preventScroll: true }); }} />
    {componentError && <p className="iua-error" role="alert">{componentError}</p>}
  </div>;
  const experimentRevision = agent.experiment?.revision;
  const previousExperiment = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (experimentRevision !== undefined && previousExperiment.current !== undefined && experimentRevision !== previousExperiment.current) activate('lab', true);
    previousExperiment.current = experimentRevision;
  }, [experimentRevision]);
  const latestOrcaRunStamp = agent.orca?.codingRuns?.length
    ? `${agent.orca.codingRuns.length}:${agent.orca.codingRuns[agent.orca.codingRuns.length - 1]?.updatedAt || ''}`
    : '';
  const previousOrcaRunStamp = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!historyLoaded) return;
    if (latestOrcaRunStamp && previousOrcaRunStamp.current !== undefined && latestOrcaRunStamp !== previousOrcaRunStamp.current) activate('code', true);
    previousOrcaRunStamp.current = latestOrcaRunStamp;
  }, [historyLoaded, latestOrcaRunStamp]);
  const previousSceneTable = useRef(sceneTableArtifact?.createdAt);
  useEffect(() => {
    if (sceneTableArtifact && previousSceneTable.current !== sceneTableArtifact.createdAt) activate(sceneTableArtifact.id, true);
    previousSceneTable.current = sceneTableArtifact?.createdAt;
  }, [sceneTableArtifact?.id, sceneTableArtifact?.createdAt]);
  const latestTurnHasWorkbench = useMemo(() => {
    if (!latestUser) return false;
    if (latestUser.action) return true;
    if (currentPanels.length > 0 || !!published) return true;
    const turnStart = latestUser.createdAt;
    const exp = agent.experiment;
    const hasExpContent = !!exp && (exp.revision > 0 || exp.nodes.length > 0 || (exp.proposals?.length ?? 0) > 0);
    if (hasExpContent && exp.updatedAt >= turnStart) return true;
    if (agent.orca?.codingRuns?.some(run => (run.updatedAt || run.createdAt) >= turnStart)) return true;
    if (sceneTableArtifact?.createdAt && sceneTableArtifact.createdAt >= turnStart) return true;
    const latestAssistantWithDeliverables = messages.some(message =>
      message.role === 'assistant' && message.createdAt >= turnStart && (deliverablesByMessage.get(message.id)?.items.length ?? 0) > 0,
    );
    if (latestAssistantWithDeliverables) return true;
    return false;
  }, [latestUser, currentPanels.length, published, agent.experiment, agent.orca?.codingRuns, sceneTableArtifact?.createdAt, messages, deliverablesByMessage]);
  const hasAnyHistoricalWorkbench = useMemo(() => {
    const exp = agent.experiment;
    return Boolean(
      (exp && (exp.revision > 0 || exp.nodes.length > 0 || (exp.proposals?.length ?? 0) > 0))
      || (agent.orca?.codingRuns?.length ?? 0) > 0
      || programs.length > 0
      || agent.intelligentPanel
      || artifacts.length > 0,
    );
  }, [agent.experiment, agent.orca?.codingRuns?.length, programs.length, agent.intelligentPanel, artifacts]);
  const historicalTopicLabel = useMemo(() => {
    const activeProposal = agent.experiment?.proposals?.find(p => p.id === agent.experiment?.activeProposalId) || agent.experiment?.proposals?.at(-1);
    const earlierUser = messages.filter(m => m.role === 'user' && m.id !== latestUser?.id && m.text.trim()).at(-1);
    const raw = (rightView === 'code' ? agent.orca?.codingRuns?.at(-1)?.title : undefined)
      || activeArtifact?.title
      || activeProposal?.brief.originalPrompt
      || activeProposal?.brief.goal
      || (agent.experiment?.title && agent.experiment.title !== '创作实验台' ? agent.experiment.title : undefined)
      || agent.orca?.codingRuns?.at(-1)?.title
      || earlierUser?.text
      || '';
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    return cleaned.length > 26 ? `${cleaned.slice(0, 26)}…` : cleaned;
  }, [agent.experiment, agent.orca?.codingRuns, rightView, activeArtifact?.title, messages, latestUser?.id]);
  useEffect(() => {
    if (!historyLoaded || initialPaneSyncedRef.current) return;
    initialPaneSyncedRef.current = true;
    if (messages.length > 0 && !running) {
      setRightPaneOpen(latestTurnHasWorkbench);
    }
  }, [historyLoaded, messages.length, running, latestTurnHasWorkbench]);
  useEffect(() => {
    const wasRunning = prevRunningRef.current;
    prevRunningRef.current = running;
    if (wasRunning && !running && !sending && !turnTouchedWorkbenchRef.current && !latestTurnHasWorkbench) {
      setRightPaneOpen(false);
    }
  }, [running, sending, latestTurnHasWorkbench]);
  const showHistoricalBanner = !isLaunchpad && !isSingleColumn && !running && !sending && !!latestUser && !latestTurnHasWorkbench && hasAnyHistoricalWorkbench && rightView !== 'langfuse';
  const changeModel = async (model: string, effort?: string, keepMenuOpen = false) => {
    if (disabled || running || preferenceSavingRef.current) return;
    preferenceSavingRef.current = true; setModelSaving(true);
    try {
      const state = await api<AgentState>(`/api/projects/${project.id}/agent/model`, { method: 'POST', body: JSON.stringify({ model, ...(effort ? { effort } : {}) }) });
      setAgent(current => ({ ...current, provider: state.provider, model: state.model, effort: state.effort }));
      if (!keepMenuOpen) { setModelMenu(false); modelToggle.current?.focus(); }
      setError('');
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : '切换模型失败'); }
    finally { preferenceSavingRef.current = false; setModelSaving(false); }
  };
  const changeAdaptation = async (adaptation: AgentAdaptation) => {
    if (preferenceSavingRef.current || sendingRef.current || agent.status === 'running') return false;
    preferenceSavingRef.current = true; setAdaptationSaving(true); setError('');
    try {
      const state = await api<AgentState>(`/api/projects/${project.id}/agent/adaptation`, { method: 'POST', body: JSON.stringify({ adaptation }) });
      setAgent(current => ({ ...current, adaptation: state.adaptation }));
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : '创作适配未能保存，请重试。'); return false; }
    finally { preferenceSavingRef.current = false; setAdaptationSaving(false); }
  };
  const changePresentation = async (presentation: AgentPresentation) => {
    if (preferenceSavingRef.current || sendingRef.current || agent.status === 'running') return;
    preferenceSavingRef.current = true; setPresentationSaving(true); setError('');
    try {
      const state = await api<AgentState>(`/api/projects/${project.id}/agent/presentation`, { method: 'POST', body: JSON.stringify({ presentation }) });
      setAgent(current => ({ ...current, presentation: state.presentation }));
    } catch (failure) { setError(failure instanceof Error ? failure.message : '结果呈现未能保存，请重试。'); }
    finally { preferenceSavingRef.current = false; setPresentationSaving(false); }
  };

  const [localBloub, setLocalBloub] = useState<BloubAvatarConfig>(() => bloubConfig || readStoredBloubConfig() || DEFAULT_BLOUB_CONFIG);
  useEffect(() => {
    if (!bloubConfig) return;
    setLocalBloub(current => (
      current.shape === bloubConfig.shape &&
      current.color === bloubConfig.color &&
      current.expression === bloubConfig.expression
        ? current
        : bloubConfig
    ));
  }, [bloubConfig?.shape, bloubConfig?.color, bloubConfig?.expression]);
  const [justCompleted, setJustCompleted] = useState(false);
  const wasRunningRef = useRef(false);
  useEffect(() => {
    let timer: number | undefined;
    if (wasRunningRef.current && !running && agent.status !== 'failed' && !error && !agent.error) {
      setJustCompleted(true);
      timer = window.setTimeout(() => setJustCompleted(false), 3800);
    } else if (running) {
      setJustCompleted(false);
    }
    wasRunningRef.current = running;
    return () => { if (timer !== undefined) window.clearTimeout(timer); };
  }, [running, agent.status, error, agent.error]);
  const latestStep = useMemo(() => {
    if (!latestUser) return undefined;
    return workHistory.get(latestUser.id)?.steps.at(-1)?.label;
  }, [latestUser, workHistory]);
  const bloubStatus = useMemo(() => resolveAgentBloubState({
    status: agent.status,
    sending,
    connected,
    activity: agent.activity,
    latestStep,
    error: error || agent.error,
    queuedCount: queuedMessages.length,
    queuePaused: !!agent.queuePaused,
    justCompleted,
    isTyping: draft.trim().length > 0,
  }), [agent.status, sending, connected, agent.activity, latestStep, error, agent.error, queuedMessages.length, agent.queuePaused, justCompleted, draft]);
  const updateBloub = (next: BloubAvatarConfig) => {
    setLocalBloub(next);
    writeStoredBloubConfig(next);
    onBloubChange?.(next);
  };
  const latestDeliverableMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (deliverablesByMessage.get(messages[i].id)?.items.length) return messages[i].id;
    }
    return undefined;
  }, [messages, deliverablesByMessage]);
  const runAlternativeRoute = async (proposal: ExperimentProposal, route: ExperimentRoute) => {
    if (disabled || running || sendingRef.current) return;
    try {
      const updated = await api<ExperimentGraph>(`/api/projects/${project.id}/agent/experiment`, {
        method: 'POST',
        body: JSON.stringify({
          op: 'select-routes',
          proposalId: proposal.id,
          routeIds: [route.id],
          expectedRevision: agent.experiment?.revision ?? 0,
        }),
      });
      setAgent(current => ({ ...current, experiment: updated }));
      void sendAction(
        { type: 'execute-routes', proposalId: proposal.id, routeIds: [route.id] },
        { kind: 'execute-routes', title: `执行路线：${route.title}`, summary: route.title, proposalId: proposal.id, routeIds: [route.id] },
      );
    } catch {
      void send(`请用「${route.title}」方案再单独生成一版。`, false);
    }
  };
  const renderDeliverables = (group?: MessageDeliverableGroup, message?: AgentMessage) => {
    if (!group?.items.length) return null;
    return <AgentChatDeliverables
      group={group}
      experiment={agent.experiment}
      isLatestDeliverable={!!message && message.id === latestDeliverableMessageId}
      disabled={disabled || running}
      onOpenArtifact={id => activate(id)}
      onRunAlternativeRoute={(proposal, route) => { void runAlternativeRoute(proposal, route); }}
    />;
  };
  const chatRegion = theme.regionProps('chat', workspaceBackgroundAvailable);
  const composerRegion = theme.regionProps('composer', workspaceBackgroundAvailable);
  const outputRegion = theme.regionProps('results', workspaceBackgroundAvailable);
  const agentLogoBackground = localBloub.color === 'creme' ? undefined : '#fff';
  const contextStats = useMemo(() => {
    let historyTokens = 0;
    let historyAttachmentCount = 0;
    for (const msg of messages) {
      historyTokens += estimateTextTokens(msg.text || '');
      const attCount = (msg.images?.length || 0) + (msg.videos?.length || 0) + (msg.audios?.length || 0);
      historyAttachmentCount += attCount;
      historyTokens += attCount * 650;
    }
    const draftTokens = estimateTextTokens(draft);
    const pendingMediaTokens = media.attachments.length * 650 + mountedSkills.length * 420;
    const systemBaseTokens = messages.length > 0 ? 1800 : 0;
    const usedTokens = systemBaseTokens + historyTokens + draftTokens + pendingMediaTokens;
    const limitTokens = modelContextLimit(currentModel);
    const ratio = Math.min(1, usedTokens / limitTokens);
    const percent = usedTokens === 0 ? 0 : Math.max(1, Math.round(ratio * 100));
    return {
      usedTokens,
      limitTokens,
      historyTokens,
      draftTokens,
      pendingMediaTokens,
      systemBaseTokens,
      historyAttachmentCount,
      ratio,
      percent,
      tone: ratio >= 0.9 ? 'danger' : ratio >= 0.7 ? 'warn' : 'normal',
    };
  }, [messages, draft, media.attachments.length, mountedSkills.length, currentModel]);
  const conversationError = error || agent.error || '';
  const sideChats = agent.sideChats || [];
  const sideChatsRef = useRef<SideChatSession[]>(sideChats);
  sideChatsRef.current = sideChats;
  const [sideChatOpen, setSideChatOpen] = useState(false);
  const [activeSideChatId, setActiveSideChatId] = useState('');
  const [sideChatCreating, setSideChatCreating] = useState(false);
  const [sideChatWidth, setSideChatWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('sail-side-chat-width'));
      return Number.isFinite(raw) && raw >= 300 && raw <= 760 ? raw : 420;
    } catch {
      return 420;
    }
  });
  const [sideChatResizing, setSideChatResizing] = useState(false);
  useEffect(() => {
    setActiveSideChatId(prev => {
      if (prev && sideChats.some(item => item.id === prev)) return prev;
      return sideChats[0]?.id || '';
    });
  }, [project.id, sideChats]);
  const sideChatTargets = useMemo<SideChatTarget[]>(() => {
    const seen = new Set<string>();
    const list: SideChatTarget[] = [];
    const pushTarget = (key: string, target: SideChatTarget) => {
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(target);
    };
    for (const node of agent.experiment?.nodes || []) {
      if (node.status === 'failed') continue;
      if (node.mediaType === 'image' && node.url) {
        pushTarget(node.url, { sourceId: node.sourceId, nodeId: node.id, title: node.title || '画布图片', url: node.url, thumbnail: node.url, mediaType: 'image', sourceLabel: '画布图片' });
      } else if (node.mediaType === 'video' && node.url) {
        pushTarget(node.url, { sourceId: node.sourceId, nodeId: node.id, title: node.title || '画布视频', url: node.url, mediaType: 'video', sourceLabel: '画布视频' });
      }
    }
    for (const item of artifacts) {
      if (item.status === 'failed') continue;
      if (item.kind === 'image' && item.url) {
        pushTarget(item.url, { sourceId: item.sourceId, title: item.title || '产物图片', url: item.url, thumbnail: item.thumbnail || item.url, mediaType: 'image', sourceLabel: item.origin === 'input' ? '上传素材' : '生成图片' });
      } else if (item.kind === 'video' && item.url) {
        pushTarget(item.url, { sourceId: item.sourceId, title: item.title || '视频产物', url: item.url, thumbnail: item.thumbnail, mediaType: 'video', sourceLabel: item.origin === 'input' ? '上传视频' : '视频产物' });
      }
    }
    for (const asset of project.assets || []) {
      if (!asset.url) continue;
      if (asset.kind !== 'product' && asset.kind !== 'video') continue;
      const isVideo = asset.kind === 'video';
      pushTarget(asset.url, { sourceId: asset.id, title: asset.name || (isVideo ? '项目视频素材' : '项目参考图'), url: asset.url, thumbnail: isVideo ? undefined : asset.url, mediaType: isVideo ? 'video' : 'image', sourceLabel: '上传素材' });
    }
    return list;
  }, [agent.experiment?.nodes, artifacts, project.assets]);
  const createSideChatSession = async (target?: SideChatTarget): Promise<SideChatSession | null> => {
    if (sideChatCreating) return null;
    setSideChatCreating(true);
    setError('');
    try {
      const created = await api<SideChatSession>(`/api/projects/${project.id}/agent/side-chats`, {
        method: 'POST',
        body: JSON.stringify(target ? { target } : {}),
      });
      setAgent(current => ({
        ...current,
        sideChats: [...(current.sideChats || []).filter(item => item.id !== created.id), created],
      }));
      setActiveSideChatId(created.id);
      setSideChatOpen(true);
      return created;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '创建 Side Chat 失败，请重试。');
      return null;
    } finally {
      setSideChatCreating(false);
    }
  };
  const updateSideChatSession = async (chatId: string, patch: { title?: string; target?: SideChatTarget | null }) => {
    try {
      const updated = await api<SideChatSession>(`/api/projects/${project.id}/agent/side-chats/${encodeURIComponent(chatId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setAgent(current => ({
        ...current,
        sideChats: (current.sideChats || []).map(item => item.id === chatId ? updated : item),
      }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '更新 Side Chat 失败。');
    }
  };
  const deleteSideChatSession = async (chatId: string) => {
    try {
      const result = await api<{ sideChats: SideChatSession[] }>(`/api/projects/${project.id}/agent/side-chats/${encodeURIComponent(chatId)}`, {
        method: 'DELETE',
      });
      setAgent(current => ({ ...current, sideChats: result.sideChats }));
      if (activeSideChatId === chatId) setActiveSideChatId(result.sideChats[0]?.id || '');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '删除 Side Chat 失败。');
    }
  };
  const sendSideChatMsg = async (chatId: string, prompt: string, attachments?: { url: string; title?: string }[]) => {
    const optimisticNow = new Date().toISOString();
    const optimisticImages = attachments?.length
      ? attachments.map((att, idx) => ({ id: `pending-att:${idx}`, url: att.url, prompt: att.title || '附带图片', createdAt: optimisticNow }))
      : undefined;
    setAgent(current => ({
      ...current,
      sideChats: (current.sideChats || []).map(item => item.id === chatId ? {
        ...item,
        status: 'running',
        error: undefined,
        messages: [...item.messages, { id: `pending:${crypto.randomUUID()}`, role: 'user', text: prompt || '（附带图片）', ...(optimisticImages ? { images: optimisticImages } : {}), createdAt: optimisticNow }],
        updatedAt: optimisticNow,
      } : item),
    }));
    const updated = await api<SideChatSession>(`/api/projects/${project.id}/agent/side-chats/${encodeURIComponent(chatId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ prompt, ...(attachments?.length ? { attachments } : {}) }),
    });
    setAgent(current => ({
      ...current,
      sideChats: (current.sideChats || []).map(item => item.id === chatId ? updated : item),
    }));
  };
  const interruptSideChatMsg = async (chatId: string) => {
    try {
      const updated = await api<SideChatSession>(`/api/projects/${project.id}/agent/side-chats/${encodeURIComponent(chatId)}/interrupt`, {
        method: 'POST',
      });
      setAgent(current => ({
        ...current,
        sideChats: (current.sideChats || []).map(item => item.id === chatId ? updated : item),
      }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '停止 Side Chat 生成失败。');
    }
  };
  const openSideChatForTarget = (target: SideChatTarget) => {
    const existing = sideChatsRef.current.find(chat =>
      (target.sourceId && chat.target?.sourceId === target.sourceId) || (target.nodeId && chat.target?.nodeId === target.nodeId),
    );
    if (existing) {
      setActiveSideChatId(existing.id);
      setSideChatOpen(true);
      return;
    }
    void createSideChatSession(target);
  };
  const toggleSideChatPane = () => {
    setSideChatOpen(open => {
      const next = !open;
      if (next && sideChatsRef.current.length > 0 && !activeSideChatId) setActiveSideChatId(sideChatsRef.current[0].id);
      return next;
    });
  };
  const startSideChatResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sideChatWidth;
    let latestWidth = startWidth;
    const dir = workspaceLayout === 'chat-right' ? -1 : 1;
    setSideChatResizing(true);
    const onMove = (moveEvent: PointerEvent) => {
      latestWidth = Math.max(320, Math.min(760, Math.round(startWidth + (moveEvent.clientX - startX) * dir)));
      setSideChatWidth(latestWidth);
    };
    const onUp = () => {
      setSideChatResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      try { localStorage.setItem('sail-side-chat-width', String(latestWidth)); } catch { /* ignore */ }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const sideChatVisible = sideChatOpen && !isLaunchpad;
  const nonUiArtifacts = artifacts.filter(artifact => artifact.kind !== 'ui');
  const leftWingArtifact = (leftWingArtifactId ? nonUiArtifacts.find(item => item.id === leftWingArtifactId) : undefined)
    || (activeArtifact && activeArtifact.kind !== 'ui' ? activeArtifact : undefined)
    || nonUiArtifacts[0];
  const showLeftWing = workspaceLayout === 'chat-center' && !isSingleColumn;
  return <section className="intelligent-agent" aria-label="Open Intelligent UI 创作工作区">
    <div className={`iua-workspace${split.resizing || sideChatResizing ? ' is-resizing' : ''}${isLaunchpad ? ' is-launchpad' : ''}${isSingleColumn ? ' is-single-column' : ''}${sideChatVisible ? ' has-side-chat' : ''}`} data-workspace-layout={workspaceLayout} data-session-mode={sessionMode} data-chat-width={chatLayout.conversationWidth} data-launchpad-surface={isLaunchpad ? (launchpadIsLight ? 'light' : 'dark') : undefined} ref={split.workspace} style={split.style}>
      {showLeftWing && (
        <aside className="iua-left-wing intelligent-ui-surface" {...outputRegion} aria-label="左侧工作台">
          <header className="iua-left-wing-toolbar">
            <div className="iua-left-wing-tabs" role="tablist" aria-label="左侧工作台视图">
              <button type="button" role="tab" aria-selected={leftWingTab === 'preview'} className={leftWingTab === 'preview' ? 'is-active' : ''} onClick={() => setLeftWingTab('preview')}>产物预览</button>
              <button type="button" role="tab" aria-selected={leftWingTab === 'artifacts'} className={leftWingTab === 'artifacts' ? 'is-active' : ''} onClick={() => setLeftWingTab('artifacts')}>产物列表{artifacts.length > 0 ? <span className="iua-left-wing-count">{artifacts.length}</span> : null}</button>
              <button type="button" role="tab" aria-selected={leftWingTab === 'results'} className={leftWingTab === 'results' ? 'is-active' : ''} onClick={() => setLeftWingTab('results')}>生成结果</button>
            </div>
            {leftWingTab === 'preview' && leftWingArtifact && (
              <button type="button" className="iua-left-wing-jump" title="在右侧主工作台打开" onClick={() => openArtifact(leftWingArtifact, true)}>右侧打开</button>
            )}
          </header>
          <div className="iua-left-wing-body">
            {leftWingTab === 'preview' && (
              leftWingArtifact ? (
                <div className="iua-left-wing-preview-wrap">
                  {nonUiArtifacts.length > 1 && (
                    <div className="iua-left-wing-strip" role="list" aria-label="快速切换产物">
                      {nonUiArtifacts.slice(0, 12).map(item => (
                        <button
                          key={item.id}
                          type="button"
                          className={`iua-left-wing-pill${leftWingArtifact.id === item.id ? ' is-active' : ''}`}
                          title={item.title}
                          onClick={() => setLeftWingArtifactId(item.id)}
                        >
                          <AgentArtifactIcon kind={item.kind} />
                          <span>{item.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="iua-left-wing-stage">
                    <AgentArtifactPreview
                      key={`left-${leftWingArtifact.id}`}
                      artifact={leftWingArtifact}
                      projectId={project.id}
                      onOpen={activate}
                      onLoadVideo={loadVideoDetails}
                      disabled={disabled || running}
                      onRecreate={video => { setDraft(current => [current.trim(), recreateVideoDraft(video)].filter(Boolean).join('\n\n')); composerText.current?.focus({ preventScroll: true }); }}
                    />
                  </div>
                </div>
              ) : (
                <div className="iua-left-wing-empty">
                  <p>当前暂无图片、视频或文档产物</p>
                  <small>生成产物后会自动在此侧预览，也可切换到「生成结果」实时查看组件界面。</small>
                  {shownPanels.length > 0 && <button type="button" className="iua-left-wing-empty-btn" onClick={() => setLeftWingTab('results')}>查看生成结果</button>}
                </div>
              )
            )}
            {leftWingTab === 'artifacts' && (
              <AgentArtifacts
                artifacts={artifacts}
                activeId={leftWingArtifact?.id || rightView}
                onOpen={(artifact, pin) => {
                  if (pin || artifact.kind === 'ui') {
                    openArtifact(artifact, true);
                  } else {
                    setLeftWingArtifactId(artifact.id);
                    setLeftWingTab('preview');
                  }
                }}
                onClose={() => setLeftWingTab('preview')}
              />
            )}
            {leftWingTab === 'results' && (
              <div className="iua-generated">
                {shownPanels.length ? shownPanels.map(panel => {
                  const streaming = agent.status === 'running' && currentPanels.some(current => current.id === panel.id);
                  const singleHtmlFill = shownPanels.length === 1 && panel.format === 'html';
                  return <section className="iua-generated-panel" data-format={panel.format} data-fill={singleHtmlFill ? 'true' : undefined} key={`left-${panel.id}`} aria-label={panel.format === 'html' ? htmlPageTitle(panel.source) : '组件界面'}><PanelBoundary>
                    {panel.format === 'html' ? panel.complete
                      ? <SandboxedHtml html={panel.source} title={htmlPageTitle(panel.source)} streaming={streaming} fill={singleHtmlFill} />
                      : <p className="iua-message-note" role="status">{streaming ? '正在生成 HTML 页面…' : 'HTML 页面尚未生成完整，请让 Agent 继续完成。'}</p>
                      : <Renderer response={quoteOpenUIObjectKeys(panel.source)} library={activeUiKit.library} isStreaming={streaming} toolProvider={tools} onAction={onAction} publishObservability={false} />}
                  </PanelBoundary></section>;
                }) : <p className="iua-empty">{running ? '正在准备回答，生成结果会显示在这里。' : '组件界面、HTML 页面和混合结果会显示在这里。'}</p>}
              </div>
            )}
          </div>
        </aside>
      )}
      <div className="iua-conversation intelligent-ui-surface" {...(isLaunchpad ? { style: { '--launchpad-base': launchpadBaseColor } as CSSProperties } : chatRegion)} data-composer-background={isLaunchpad ? undefined : composerRegion['data-region-background']} ref={split.conversation} id="iua-conversation">
        <div className="iua-chat-backdrop" aria-hidden="true" />
        {isLaunchpad && <LaunchpadColorPlayground onBaseColorChange={setLaunchpadBaseColor} />}
        <header className="iua-agent-presence" aria-label={sessionMode === 'chat' && !mediaTask ? 'AI 助手动态状态' : '创作 Agent 动态状态'}>
          <div className="iua-agent-presence-main" title={bloubStatus.detail}>
            <BloubAvatar
              size={26}
              shape={localBloub.shape}
              color={localBloub.color}
              expression={localBloub.expression}
              state={bloubStatus.state}
              frameBackground={agentLogoBackground}
              frameOutline={false}
              framed
              followPointer
              label={`${sessionMode === 'chat' && !mediaTask ? 'AI 助手' : '创作 Agent'}：${bloubStatus.label}`}
            />
            <div className="iua-agent-presence-title">
              <span className={`iua-bloub-pill is-${bloubStatus.tone}`}>{bloubStatus.label}</span>
            </div>
          </div>
          <div className="iua-agent-presence-actions">
            {!isLaunchpad && <button
              type="button"
              className={`iua-pane-toggle-btn iua-side-chat-header-btn${sideChatVisible ? ' is-active' : ''}`}
              aria-pressed={sideChatVisible}
              title={sideChatVisible ? '收起 Side Chat' : '打开 Side Chat（并行探索，不打断主线）'}
              onClick={() => {
                if (!sideChatOpen && sideChats.length === 0) {
                  setSideChatOpen(true);
                } else {
                  toggleSideChatPane();
                }
              }}
            >
              <MessagesSquare size={14} aria-hidden="true" />
              <span>Side Chat</span>
              {sideChats.length > 0 && <em className="iua-side-chat-badge">{sideChats.length}</em>}
            </button>}
            {!isLaunchpad && <button
              type="button"
              className="iua-pane-toggle-btn"
              aria-pressed={!isSingleColumn}
              title={isSingleColumn ? (hasAnyHistoricalWorkbench && !latestTurnHasWorkbench ? '查看本会话的历史工作台产出' : '展开工作台') : '切回单栏专注对话'}
              onClick={() => {
                if (isSingleColumn) {
                  setRightPaneOpen(true);
                } else {
                  setRightPaneOpen(false);
                  closeTaskAssets.current();
                }
              }}
            >
              {isSingleColumn ? <PanelRightOpen size={14} aria-hidden="true" /> : <PanelRightClose size={14} aria-hidden="true" />}
              <span>{isSingleColumn ? '工作台' : '单栏'}</span>
            </button>}
            <button
              type="button"
              ref={bloubToggle}
              className="iua-bloub-customize-btn"
              aria-expanded={bloubOpen}
              aria-label="自定义 Bloub 头像"
              title="自定义形状、颜色与默认神态"
              onClick={() => { setBloubOpen(open => !open); setLayoutMenuOpen(false); setPreferencesOpen(false); setModelMenu(false); }}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>形象</span>
            </button>
          </div>
          {bloubOpen && (
            <div className="iua-bloub-popover" ref={bloubPanel} role="dialog" aria-label="自定义 Bloub 动态头像">
              <div className="iua-bloub-popover-head">
                <div className="iua-bloub-popover-preview">
                  <BloubAvatar
                    size={52}
                    shape={localBloub.shape}
                    color={localBloub.color}
                    expression={localBloub.expression}
                    state={bloubStatus.state}
                    framed
                    followPointer
                  />
                  <div>
                    <strong>Bloub 动态形象</strong>
                    <small>会随思考、生图、剪辑与完成状态自动变形</small>
                  </div>
                </div>
                <button type="button" className="iua-icon-button iua-preferences-close" aria-label="关闭形象设置" onClick={() => setBloubOpen(false)}><X size={15} aria-hidden="true" /></button>
              </div>
              <BloubCustomizer value={localBloub} onChange={updateBloub} compact />
            </div>
          )}
        </header>
        <div className="iua-messages" ref={scroll} role="log" aria-label="与创作 Agent 的对话" aria-live="polite" onScroll={() => { const el = scroll.current; if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }}>
          {!messages.length && <div className="iua-empty-bloub">
            <BloubAvatar
              size={72}
              shape={localBloub.shape}
              color={localBloub.color}
              expression={localBloub.expression}
              state={bloubStatus.state}
              frameBackground={agentLogoBackground}
              frameOutline={false}
              framed
              followPointer
            />
            <p className="iua-empty">{historyError || (historyLoaded ? '描述你的创作目标，或提出一个问题。' : '正在加载对话记录…')}</p>
          </div>}
          {!!deliverablesByMessage.get(UNASSIGNED_MEDIA)?.items.length && <div aria-label="更早的创作产物">
            <p className="iua-message-note">更早的创作产物</p>
            {renderDeliverables(deliverablesByMessage.get(UNASSIGNED_MEDIA))}
          </div>}
          {messages.map((message, index) => {
            const deliverables = deliverablesByMessage.get(message.id);
            const priorAssistantText = index > 0 && messages[index - 1]?.role === 'assistant' ? messages[index - 1].text.slice(-500) : undefined;
            const nextAssistantText = messages[index + 1]?.role === 'assistant' ? messages[index + 1].text : undefined;
            const actionMeta = message.role === 'user' ? (message.action || legacyActionMeta(message.text)) : undefined;
            const actionDetail = actionMeta && message.text.trim() && message.text.trim() !== actionMeta.title ? message.text.trim() : '';
            return <Fragment key={message.id}><article className={`iua-message iua-message-${message.role}`}>
              {message.role === 'user' ? <>
                {(!!message.images?.length || !!message.videos?.length || !!message.audios?.length) && <div className="iua-user-attachments" role="group" aria-label="本条消息的附件"><AgentMessageAttachments message={message} /></div>}
                {actionMeta ? (actionDetail ? (
                  <details className="iua-action-pill">
                    <summary className="iua-action-pill-summary">
                      <span className="iua-action-pill-icon" aria-hidden="true">{actionMeta.kind === 'execute-routes' ? <Play size={12} /> : <GitBranch size={12} />}</span>
                      <span className="iua-action-pill-title">{actionMeta.title}</span>
                      {actionMeta.summary && <span className="iua-action-pill-badge">{actionMeta.summary}</span>}
                      <ChevronDown size={13} className="iua-action-pill-chevron" aria-hidden="true" />
                    </summary>
                    <div className="iua-action-pill-detail">{actionDetail}</div>
                  </details>
                ) : (
                  <div className="iua-action-pill is-static" role="status">
                    <span className="iua-action-pill-icon" aria-hidden="true">{actionMeta.kind === 'execute-routes' ? <Play size={12} /> : <GitBranch size={12} />}</span>
                    <span className="iua-action-pill-title">{actionMeta.title}</span>
                    {actionMeta.summary && <span className="iua-action-pill-badge">{actionMeta.summary}</span>}
                  </div>
                )) : (!!message.text.trim() && <div className="iua-user-bubble"><AgentConversationText message={message} onOpenUI={index => activate(agentPanelId(message.id, index))} /></div>)}
                {renderDeliverables(deliverables)}
              </> : <>
                <AgentConversationText message={message} generatedImageUrls={imageUrlsByMessage.get(message.id)} hidePanelLinks={!!deliverables?.items.length} onOpenUI={index => activate(agentPanelId(message.id, index))} />
                {renderDeliverables(deliverables, message)}
                <AgentMessageAttachments message={message} />
              </>}
            </article>{message.role === 'user' && <AgentWorkSummary work={workHistory.get(message.id)!} userPrompt={message.text} priorContext={priorAssistantText} streamingReplyText={nextAssistantText} />}</Fragment>;
          })}
          {conversationError && <p className="iua-error" role="alert">{conversationError}</p>}
        </div>
        {isLaunchpad && <div className="iua-launchpad-hero">
          <h1 className="iua-launchpad-title">{sessionMode === 'chat' ? '今天想聊点什么？' : '今天想开启什么创作？'}</h1>
        </div>}
        <div className="iua-composer-area">
          <AgentQueuedMessages messages={queuedMessages} paused={!!agent.queuePaused} disabled={queueDisabled} canSteer={steering && !!agent.turnId} queueEnabled={queueEnabled} onResume={() => updateQueue('/resume', 'POST')} onRemove={id => updateQueue(`/${encodeURIComponent(id)}`, 'DELETE')} onSteer={id => updateQueue(`/${encodeURIComponent(id)}/steer`, 'POST', { expectedTurnId: agent.turnId })} onEdit={(id, text) => updateQueue(`/${encodeURIComponent(id)}`, 'PATCH', { prompt: text })} onAdd={text => updateQueue('', 'POST', { prompt: text })} onToggleQueue={toggleQueuing} />
          <div className="iua-v2-composer-shell">
            {seasonalSnow && (
              <div className="iua-v2-snow-stage">
                <AgentSeasonalSnow />
                <div className="iua-v2-snow-control">
                  <span className="iua-v2-snow-tooltip" role="tooltip">Hide Seasonal Touches</span>
                  <button
                    type="button"
                    className="iua-v2-hide-snow-btn"
                    aria-label="Hide Seasonal Touches"
                    onClick={() => setSeasonalSnow(false)}
                  >
                    <span>Hide snow</span>
                    <X size={12} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
            <div className={`iua-v2-composer-frame${seasonalSnow ? ' has-snow' : ''}`}>
              <form ref={composerFormRef} className="iua-composer iua-composer-v2 intelligent-ui-surface" {...(isLaunchpad ? {} : composerRegion)} onSubmit={event => { event.preventDefault(); void submitDraft(); }} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = mediaDisabled ? 'none' : 'copy'; } }} onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); media.upload(Array.from(event.dataTransfer.files)); } }} onPaste={event => { const files = clipboardMediaFiles(event.clipboardData); if (files.length) { if (!event.clipboardData.getData('text/plain')) event.preventDefault(); media.upload(files); } }}>
                {seasonalSnow && (
                  <div className="iua-v2-frost-layer" aria-hidden="true">
                    <FrostCornerFiligree position="top-right" />
                    <FrostCornerFiligree position="bottom-left" />
                  </div>
                )}
                <AgentMentionPopover
                  ref={mentionRef}
                  open={mentionOpen}
                  query={mentionQuery}
                  filter={mentionFilter}
                  mountedSkillIds={mountedSkills.map(s => s.id)}
                  attachedMediaKeys={media.attachments.flatMap(a => [a.filename, a.mediaId].filter((v): v is string => !!v))}
                  onSelectSkill={selectMentionSkill}
                  onSelectMedia={item => { void selectMentionMedia(item); }}
                  onOpenAssetLibrary={onOpenAssetLibrary}
                  onClose={() => { setMentionOpen(false); setMentionRange(null); }}
                />
                <AgentSlashMenu
                  ref={slashRef}
                  open={slashOpen}
                  query={slashQuery}
                  seasonalSnow={seasonalSnow}
                  orchestratorEnabled={orchestratorEnabled}
                  onSelect={handleSlashAction}
                />
                <input ref={mediaInput} type="file" accept={promptMediaAccept} multiple hidden aria-label="添加视频、图片或音频附件" disabled={mediaDisabled} onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ''; media.upload(files); }} />
                <AgentPromptMedia assets={media.attachments} pending={media.pending} disabled={mediaDisabled} onRemove={media.remove} />
                {mountedSkills.length > 0 && <div className="iua-mounted-skills" role="list" aria-label="已挂载的 Skill">
                  {mountedSkills.map(skill => <span key={skill.id} className="iua-skill-chip" role="listitem"><Sparkles size={12} aria-hidden="true" /><span>{skill.name}</span><button type="button" aria-label={`移除 ${skill.name}`} onClick={() => setMountedSkills(prev => prev.filter(item => item.id !== skill.id))}><X size={12} aria-hidden="true" /></button></span>)}
                </div>}
                <textarea ref={composerText} aria-label="发送给创作 Agent 的消息" aria-description={queueByDefault ? 'Enter 加入队列，Alt + Enter 立即调整，Shift + Enter 换行' : steering ? 'Enter 立即调整，Alt + Enter 加入队列，Shift + Enter 换行' : '输入 @ 挂载技能或素材，输入 / 打开快捷操作，Enter 发送，Shift + Enter 换行'} placeholder={queueByDefault ? '继续输入，消息将在当前任务结束后发送…' : steering ? '补充要求，立即调整当前任务…' : 'Ask anything, @ to mention, / for actions'} maxLength={6000} rows={1} value={draft} onChange={event => { const next = event.target.value; setDraft(next); syncMentionFromText(next, event.target.selectionStart); }} onKeyDown={event => { if (mentionOpen) { if (event.key === 'ArrowDown') { event.preventDefault(); mentionRef.current?.move(1); return; } if (event.key === 'ArrowUp') { event.preventDefault(); mentionRef.current?.move(-1); return; } if ((event.key === 'Enter' || event.key === 'Tab') && !event.nativeEvent.isComposing) { if (mentionRef.current?.selectActive()) { event.preventDefault(); return; } } if (event.key === 'Escape') { event.preventDefault(); setMentionOpen(false); setMentionRange(null); return; } } if (slashOpen) { if (event.key === 'ArrowDown') { event.preventDefault(); slashRef.current?.move(1); return; } if (event.key === 'ArrowUp') { event.preventDefault(); slashRef.current?.move(-1); return; } if ((event.key === 'Enter' || event.key === 'Tab') && !event.nativeEvent.isComposing) { if (slashRef.current?.selectActive()) { event.preventDefault(); return; } } if (event.key === 'Escape') { event.preventDefault(); setSlashOpen(false); setSlashRange(null); return; } } if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (steering && (queueEnabled ? !event.altKey : event.altKey)) void queueDraft(); else void send(draft); } }} />
                <div className="iua-v2-toolbar">
                  <div className="iua-v2-toolbar-left">
                    <button type="button" className="iua-v2-icon-btn" aria-label={media.working ? '正在处理附件' : '添加视频、图片或音频'} title="添加视频、图片或音频，也可拖入或粘贴" disabled={mediaDisabled} onClick={() => mediaInput.current?.click()}>{media.working ? <LoaderCircle size={17} className="spin" /> : <Plus size={18} strokeWidth={1.75} />}</button>
                    <div ref={modelPicker} style={{ minWidth: 0, maxWidth: '100%', display: 'inline-flex' }}>
                      <button
                        type="button"
                        ref={modelToggle}
                        className="iua-v2-model-trigger"
                        disabled={disabled || running || adaptationSaving || presentationSaving || modelSaving}
                        title={`${orchestratorEnabled ? 'Orchestrator · ' : ''}${currentModelLabel} ${formatEffortLabel(currentEffort)}`}
                        aria-label="选择 Agent 模型"
                        aria-expanded={modelMenu}
                        aria-controls={modelMenuId}
                        aria-haspopup="dialog"
                        onClick={() => { setModelMenu(open => !open); setTurboMenuOpen(false); setPreferencesOpen(false); setContextMenuOpen(false); }}
                      >
                        {orchestratorEnabled ? (
                          <>
                            <span className="iua-v2-model-trigger-primary">Orchestrator</span>
                            <span className="iua-v2-model-trigger-secondary">{currentModelLabel} {formatEffortLabel(currentEffort)}</span>
                            <GaugeMeterIcon size={15} color="#eab308" />
                          </>
                        ) : (
                          <>
                            <ProviderModelIcon modelId={currentModel} size={15} />
                            <span className="iua-v2-model-trigger-primary">{currentModelLabel}</span>
                            <span className="iua-v2-model-trigger-secondary">{formatEffortLabel(currentEffort)}</span>
                          </>
                        )}
                        {modelSaving ? <LoaderCircle size={13} className="spin" /> : <ChevronDown size={13} className="iua-v2-model-trigger-chevron" />}
                      </button>
                    </div>
                    {showReconnecting && <span className="iua-v2-reconnecting" role="status">重新连接中…</span>}
                  </div>
                  <div className="iua-v2-toolbar-right">
                    <div className="iua-v2-turbo-wrap" ref={turboPickerRef}>
                      <button
                        type="button"
                        ref={turboToggleRef}
                        className="iua-v2-turbo-btn"
                        aria-label={`执行模式：${EXECUTION_MODES.find(m => m.id === executionMode)?.label || 'Turbo'}`}
                        title={preferencesTitle}
                        aria-expanded={turboMenuOpen}
                        onClick={() => { setTurboMenuOpen(open => !open); setModelMenu(false); setContextMenuOpen(false); }}
                      >
                        <ShieldAlertOutlineIcon size={15} />
                        <span>{EXECUTION_MODES.find(m => m.id === executionMode)?.label || 'Turbo'}</span>
                        <ChevronDown size={13} className="iua-v2-model-trigger-chevron" />
                      </button>
                      {turboMenuOpen && createPortal(
                        <div ref={turboPopoverRef} className="iua-v2-turbo-portal" style={turboMenuPos}>
                          <div className="iua-v2-turbo-popover" role="menu" aria-label="执行模式与回答设置">
                            <div className="iua-v2-turbo-head">Execution Mode</div>
                            {EXECUTION_MODES.map(mode => (
                              <button
                                key={mode.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={executionMode === mode.id}
                                disabled={disabled || running || adaptationSaving || !historyLoaded}
                                className="iua-v2-turbo-option"
                                onClick={() => {
                                  setExecutionMode(mode.id);
                                  setTurboMenuOpen(false);
                                  void changeAdaptation(mode.adaptation);
                                }}
                              >
                                <span>
                                  <strong>{mode.label}</strong>
                                  <small>{mode.desc}</small>
                                </span>
                                {executionMode === mode.id && <Check size={14} aria-hidden="true" />}
                              </button>
                            ))}
                            <div className="iua-v2-divider" role="separator" />
                            <button
                              type="button"
                              ref={preferencesToggle}
                              className="iua-v2-turbo-settings-btn"
                              aria-expanded={preferencesOpen}
                              aria-controls={preferencesId}
                              onClick={() => {
                                setTurboMenuOpen(false);
                                setPreferencesOpen(true);
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <SlidersHorizontal size={13} aria-hidden="true" />
                                <span>回答设置</span>
                              </span>
                              <ChevronRight size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </div>,
                        document.body,
                      )}
                    </div>
                    {chatLayout.showContextIndicator && (
                      <div className="iua-context-indicator" ref={contextPickerRef}>
                        <button
                          type="button"
                          ref={contextToggleRef}
                          className={`iua-context-ring-btn is-${contextStats.tone}`}
                          aria-label={`上下文占用 ${contextStats.percent}%（${formatTokenCount(contextStats.usedTokens)} / ${formatTokenCount(contextStats.limitTokens)} tokens）`}
                          title={`上下文占用约 ${contextStats.percent}% · 点击查看明细与模型配额`}
                          aria-expanded={contextMenuOpen}
                          onClick={() => { setContextMenuOpen(open => !open); setModelMenu(false); setTurboMenuOpen(false); setPreferencesOpen(false); }}
                        >
                          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
                            <circle className="iua-context-ring-track" cx="10" cy="10" r="7.5" />
                            <circle
                              className="iua-context-ring-fill"
                              cx="10"
                              cy="10"
                              r="7.5"
                              strokeDasharray={47.12}
                              strokeDashoffset={47.12 * (1 - Math.max(contextStats.usedTokens > 0 ? 0.08 : 0.14, contextStats.ratio))}
                            />
                          </svg>
                        </button>
                        {contextMenuOpen && (
                          <div className="iua-context-popover" role="dialog" aria-label="上下文与模型配额">
                            <div className="iua-context-pop-head">
                              <strong>上下文窗口</strong>
                              <span>{contextStats.percent}%</span>
                            </div>
                            <div className="iua-context-bar">
                              <span className={`is-${contextStats.tone}`} style={{ width: `${Math.min(100, Math.max(contextStats.usedTokens > 0 ? 2 : 0, contextStats.ratio * 100))}%` }} />
                            </div>
                            <p className="iua-context-pop-sub">约 {formatTokenCount(contextStats.usedTokens)} / {formatTokenCount(contextStats.limitTokens)} tokens</p>
                            <dl className="iua-context-breakdown">
                              <div><dt>历史对话（{messages.length} 条）</dt><dd>{formatTokenCount(contextStats.historyTokens)}</dd></div>
                              <div><dt>附件与技能（{contextStats.historyAttachmentCount + media.attachments.length + mountedSkills.length} 项）</dt><dd>{formatTokenCount(contextStats.pendingMediaTokens)}</dd></div>
                              <div><dt>当前输入草稿</dt><dd>{formatTokenCount(contextStats.draftTokens)}</dd></div>
                            </dl>
                            <div className="iua-context-quota">
                              <div><span>当前模型</span><strong>{currentModelLabel} · {currentEffort}</strong></div>
                              <div><span>并发配额</span><strong>生图 {canvasStatus?.concurrency?.projectImageConcurrency ?? 5} · 视频 {canvasStatus?.concurrency?.projectVideoConcurrency ?? 5}</strong></div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className={`iua-v2-icon-btn${listening ? ' is-listening' : ''}`}
                      aria-label={listening ? '停止语音输入' : '语音输入'}
                      title={listening ? '正在听写，点击停止' : '语音听写输入'}
                      disabled={disabled || running}
                      onClick={toggleVoiceInput}
                    >
                      <Mic size={16} strokeWidth={1.75} />
                    </button>
                    {steering && <button type="button" className="iua-v2-secondary-btn" aria-label={queueByDefault ? '立即调整（Alt + Enter）' : '加入队列（Alt + Enter）'} title={queueByDefault ? '立即调整（Alt + Enter）' : '加入队列（Alt + Enter）'} disabled={(queueByDefault ? sendDisabled : queueDisabled) || !draft.trim()} onClick={() => { if (queueByDefault) void send(draft); else void queueDraft(); }}>{queueByDefault ? <CornerUpRight size={14} /> : <ListPlus size={15} />}<span>{queueByDefault ? 'Steer' : '排队'}</span></button>}
                    {running && <button type="button" className="iua-v2-stop-btn" aria-label="停止生成" title="停止生成" disabled={!agent.turnId} onClick={() => void api(`/api/projects/${project.id}/agent/interrupt`, { method: 'POST' }).catch(failure => setError(failure.message))}><Square size={13} fill="currentColor" /></button>}
                    {!running && !draft.trim() && !media.attachments.length && !mountedSkills.length ? (
                      <button
                        type="button"
                        className={`iua-v2-primary-btn is-live${listening ? ' is-listening' : ''}`}
                        aria-label={listening ? '结束 Live 语音对话' : '启动 Live 语音对话'}
                        title={listening ? '点击结束语音输入' : 'Live 语音模式'}
                        disabled={disabled}
                        onClick={toggleVoiceInput}
                      >
                        <LiveWaveSparkleIcon size={18} />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="iua-v2-primary-btn is-send"
                        aria-label={queueByDefault ? '加入队列（Enter）' : steering ? '立即调整（Enter）' : '发送消息'}
                        title={queueByDefault ? '加入队列（Enter）' : steering ? '立即调整（Enter）' : '发送消息'}
                        disabled={queueByDefault ? queueDisabled || !draft.trim() : sendDisabled || (!draft.trim() && (steering || (!media.attachments.length && !mountedSkills.length)))}
                      >
                        {sending || queueSaving ? <LoaderCircle size={17} className="spin" /> : queueByDefault ? <ListPlus size={17} /> : steering ? <CornerUpRight size={17} /> : <ArrowRight size={17} strokeWidth={2.2} />}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </div>
          </div>
          <AgentModelMenu
            open={modelMenu}
            anchorEl={modelToggle.current}
            menuId={modelMenuId}
            currentModel={currentModel}
            currentModelLabel={currentModelLabel}
            currentEffort={currentEffort}
            orchestratorEnabled={orchestratorEnabled}
            serverModels={modelOptions}
            modelSaving={modelSaving}
            onToggleOrchestrator={setOrchestratorEnabled}
            onSelectModel={(model, effort, enableOrch) => {
              if (typeof enableOrch === 'boolean') setOrchestratorEnabled(enableOrch);
              void changeModel(model, effort);
            }}
            onClose={() => { setModelMenu(false); modelToggle.current?.focus(); }}
          />
        </div>
        {isLaunchpad && <>
          <div className="iua-mode-toggle" role="group" aria-label="会话模式">
            <button type="button" aria-pressed={sessionMode === 'chat'} onClick={() => { setSessionMode('chat'); setRightPaneOpen(false); }}>Chat</button>
            <button type="button" aria-pressed={sessionMode === 'task'} onClick={() => { setSessionMode('task'); setRightPaneOpen(true); }}>Task</button>
          </div>
          <div className="iua-launchpad-starters" aria-label="快捷创作模板">
            {LAUNCHPAD_STARTERS[sessionMode].map(starter => (
              <button
                key={starter.label}
                type="button"
                className="iua-launchpad-starter"
                onClick={() => {
                  setSessionMode(starter.mode);
                  setRightPaneOpen(starter.mode === 'task');
                  setDraft(starter.prompt);
                  composerText.current?.focus({ preventScroll: true });
                }}
              >
                {starter.icon === 'film' ? <Film size={16} aria-hidden="true" /> : starter.icon === 'image' ? <ImagePlus size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                <span>{starter.label}</span>
              </button>
            ))}
          </div>
        </>}
        {preferencesOpen && <div className="iua-preferences-panel" id={preferencesId} ref={preferencesPanel} role="region" aria-labelledby={`${preferencesId}-title`}>
            <header><strong id={`${preferencesId}-title`}>回答设置</strong><button type="button" className="iua-icon-button iua-preferences-close" aria-label="收起回答设置" onClick={() => { setPreferencesOpen(false); preferencesToggle.current?.focus(); }}><X size={16} aria-hidden="true" /></button></header>
            <p className="iua-preferences-description">保存后，对后续发送的消息生效。</p>
            <AgentPresentationControl value={presentation} disabled={disabled || running || adaptationSaving || !historyLoaded} saving={presentationSaving} onChange={value => { void changePresentation(value); }} />
            <AgentAdaptationControl value={adaptation} disabled={disabled || running || presentationSaving || !historyLoaded} saving={adaptationSaving} onChange={changeAdaptation} />
            <p className="iua-preferences-description" style={{ marginTop: 10 }}>UI 组件套系：<strong>{activeUiKit.defaultCatalog === 'shadcn' ? 'shadcn/ui' : activeUiKit.defaultCatalog === 'native' ? '原生 OpenUI' : 'Open Intelligent UI'}</strong>{activeUiKit.overrideCount > 0 ? `（含 ${activeUiKit.overrideCount} 项细项覆盖）` : ''} · <a href={routePath({ kind: 'components', creativeId: project.id })} onClick={openComponentLibrary}>打开组件配置中心</a></p>
        </div>}
      </div>
      <div className="iua-resizer intelligent-ui-surface" data-theme={chatRegion['data-theme']} data-region-background={chatRegion['data-region-background']} style={chatRegion.style} role="separator" aria-label="调整主对话与右侧宽度" aria-orientation="vertical" aria-controls="iua-conversation" aria-valuemin={split.bounds.minimum} aria-valuemax={split.bounds.maximum} aria-valuenow={split.bounds.width} aria-valuetext={`对话区宽度 ${split.bounds.width} 像素`} title="左右拖拽调整宽度，双击恢复默认" tabIndex={0} {...split.separator} />
      {sideChatVisible && (
        <>
          <AgentSideChatPane
            projectId={project.id}
            sideChats={sideChats}
            activeId={activeSideChatId}
            creating={sideChatCreating}
            disabled={disabled || !historyLoaded}
            targetCandidates={sideChatTargets}
            chatRegion={chatRegion}
            composerRegion={composerRegion}
            currentModel={currentModel}
            currentModelLabel={currentModelLabel}
            currentEffort={currentEffort}
            orchestratorEnabled={orchestratorEnabled}
            widthStyle={isSingleColumn ? undefined : { '--iua-side-chat-width': `${sideChatWidth}px` } as CSSProperties}
            onProjectUpdate={onProjectUpdate}
            onOpenAssetLibrary={onOpenAssetLibrary}
            onSelect={setActiveSideChatId}
            onCreate={createSideChatSession}
            onUpdate={(id, patch) => { void updateSideChatSession(id, patch); }}
            onDelete={id => { void deleteSideChatSession(id); }}
            onSend={sendSideChatMsg}
            onInterrupt={id => { void interruptSideChatMsg(id); }}
            onClose={() => setSideChatOpen(false)}
          />
          {!isSingleColumn && (
            <div
              className="iua-side-chat-resizer intelligent-ui-surface"
              data-theme={chatRegion['data-theme']}
              role="separator"
              aria-label="调整 Side Chat 宽度"
              aria-orientation="vertical"
              title="左右拖拽调整 Side Chat 宽度，双击恢复默认"
              onPointerDown={startSideChatResize}
              onDoubleClick={() => {
                setSideChatWidth(420);
                try { localStorage.setItem('sail-side-chat-width', '420'); } catch { /* ignore */ }
              }}
            />
          )}
        </>
      )}
      <div className="iua-output intelligent-ui-surface" {...outputRegion} ref={output}>
        <header className="iua-output-toolbar"><button type="button" className="iua-icon-button iua-summary-toggle" ref={summaryToggle} title="产物列表" aria-label={summaryOpen ? '收起产物' : '展开产物'} aria-expanded={!taskAssetsOpen && summaryOpen} aria-controls="iua-artifact-summary" onClick={() => { closeTaskAssets.current(); setSummaryOpen(open => !open); }}><ListFilter size={16} aria-hidden="true" /></button>
          <div className="iua-workspace-views" role="group" aria-label="核心工作区视图">{coreTabs.map((tab, index) => {
            const Icon = tab.icon;
            const active = !taskAssetsOpen && rightView === tab.id;
            return <button type="button" key={tab.id} className={active ? 'is-active' : ''} aria-pressed={active} title={`${tab.title} (Alt+${index + 1})`} onClick={() => activate(tab.id)}><Icon size={14} aria-hidden="true" /><span>{tab.title}</span></button>;
          })}</div>
          {openArtifactTabs.length > 0 && <span className="iua-toolbar-divider" aria-hidden="true" />}
          <nav className="iua-tabs" ref={tabStrip} aria-label="已打开的产物标签页">{openArtifactTabs.map(tab => {
            const artifact = artifacts.find(item => item.id === tab);
            const title = artifact?.title || '产物';
            const isPreview = previewTabId === tab;
            const active = !taskAssetsOpen && rightView === tab;
            return <div className={`${active ? 'active' : ''}${isPreview ? ' is-preview' : ''}`} key={tab}><button type="button" className="iua-tab-title" aria-pressed={active} title={isPreview ? `${title}（预览标签 · 双击或点图钉固定）` : title} onClick={() => activate(tab)} onDoubleClick={() => pinTab(tab)}>{artifact && <AgentArtifactIcon kind={artifact.kind} format={artifact.format} />}<span>{title}</span></button>{isPreview && <button type="button" className="iua-tab-pin" aria-label={`固定${title}`} title="固定标签（不再被下次预览替换）" onClick={() => pinTab(tab)}><Pin size={12} aria-hidden="true" /></button>}<button type="button" className="iua-tab-close" aria-label={`关闭${title}`} title="关闭标签 (Alt+W)" onClick={() => closeTab(tab)}><X size={14} /></button></div>;
          })}</nav>
          <div className="iua-tab-actions" ref={tabMenuContainer}>
            {openArtifactTabs.length > 0 && <button type="button" className="iua-icon-button iua-tabs-clear" aria-label="关闭所有产物标签" title={`关闭所有产物标签 (${openArtifactTabs.length})`} onClick={closeAllArtifactTabs}><ListX size={15} aria-hidden="true" /></button>}
            <div className="iua-tab-add">
              <button type="button" className="iua-icon-button" aria-label="更多标签页操作" aria-expanded={tabMenu} onClick={() => setTabMenu(open => !open)}><Plus size={16} /></button>
              {tabMenu && <div className="iua-menu">
                {sceneTableArtifact && <button type="button" onClick={() => openArtifact(sceneTableArtifact, true)}>{sceneTableArtifact.title}</button>}
                {productionPlanArtifact && <button type="button" onClick={() => openArtifact(productionPlanArtifact, true)}>{productionPlanArtifact.title}</button>}
                <button type="button" onClick={() => { closeTaskAssets.current(); setSummaryOpen(true); setTabMenu(false); }}>打开产物列表</button>
                {openArtifactTabs.length > 0 && <div className="iua-menu-divider" role="separator" />}
                {openArtifactTabs.length > 1 && !isWorkspaceTab(rightView) && openArtifactTabs.includes(rightView) && <button type="button" onClick={() => closeOtherArtifactTabs(rightView)}>关闭其他产物标签</button>}
                {openArtifactTabs.length > 0 && <button type="button" onClick={closeAllArtifactTabs}>关闭所有产物标签 ({openArtifactTabs.length})</button>}
              </div>}
            </div>
          </div>
        </header>
        {showHistoricalBanner && (
          <div className="iua-historical-banner" role="status">
            <span className="iua-historical-banner-copy">
              <History size={13} aria-hidden="true" />
              <span>当前展示的是更早轮次的产出{historicalTopicLabel ? `（${historicalTopicLabel}）` : ''}，与本轮对话无关</span>
            </span>
            <button type="button" className="iua-historical-banner-btn" onClick={() => { setRightPaneOpen(false); closeTaskAssets.current(); }}>切回单栏</button>
          </div>
        )}
        {mediaTask && <div className="iua-task-assets-panel" id="iua-task-assets" ref={taskAssetsPanel} hidden={!taskAssetsOpen} tabIndex={-1} role="region" aria-label="当前任务素材"><AgentTaskAssets artifacts={artifacts} active={taskAssetsOpen} onOpen={openArtifact} onClose={onCloseTaskAssets} /></div>}
        <div className="iua-output-body" hidden={taskAssetsOpen}>
          {summaryOpen && <AgentArtifacts artifacts={artifacts} activeId={rightView} onOpen={openArtifact} onClose={closeSummary} />}
          <div className="iua-panels">
            <div className="iua-experiment-tab" hidden={rightView !== 'lab'}><ExperimentWorkbench key={project.id} project={project} graph={agent.experiment} onGraph={experiment => setAgent(current => ({ ...current, experiment }))} onDraft={text => setDraft(text)} onExecute={text => { void send(text, false); }} onExecuteAction={(action, meta) => { void sendAction(action, meta); }} onPlanReference={(videoId, text) => { void send(text, false, videoId); }} onProjectUpdate={onProjectUpdate} disabled={disabled || running || sendDisabled || !historyLoaded} active={rightView === 'lab'} theme={theme.resultsTheme} themeStyle={outputRegion.style} workflowControls={workflowControls} workflowRequest={workflowRequest} canvasStatus={canvasStatus} sideChats={sideChats} sideChatOpen={sideChatVisible} sideChatCreating={sideChatCreating} onToggleSideChat={toggleSideChatPane} onCreateSideChat={target => { void createSideChatSession(target); }} onOpenSideChatForTarget={openSideChatForTarget} /></div>
            <div className="iua-code-lab-tab" hidden={rightView !== 'code'}><OrcaCodeLabPanel key={project.id} projectId={project.id} defaultTitle={project.title} defaultPrompt={[...agent.messages].reverse().find(m => m.role === 'user' && m.text.trim())?.text || ''} orca={agent.orca} modelOptions={modelOptions} currentModel={currentModel} currentEffort={currentEffort} disabled={disabled || running || !historyLoaded} active={rightView === 'code' && !taskAssetsOpen} onOrcaChange={orca => setAgent(current => ({ ...current, orca }))} onDraft={text => { setDraft(text); composerText.current?.focus({ preventScroll: true }); }} onSendPrompt={text => { void send(text, false); }} /></div>
            {mediaTask && <div className="iua-skill-assets-tab" hidden={rightView !== 'assets'}><SkillAssetCenter key={project.id} project={project} graph={agent.experiment} onGraph={experiment => setAgent(current => ({ ...current, experiment }))} onDraft={text => setDraft(text)} onContinue={() => { activate('lab'); composerText.current?.focus({ preventScroll: true }); }} disabled={disabled || running || !historyLoaded} active={rightView === 'assets' && !taskAssetsOpen} /></div>}
            {rightView === 'langfuse' && <div className="iua-langfuse-tab"><LangfuseUserPanel key={project.id} projectId={project.id} agentRunning={running} onOpenDevConsole={() => onOpenLangfuseDev?.()} inline /></div>}
            <div className="iua-generated" hidden={rightView !== 'ui' && activeArtifact?.kind !== 'ui'} onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
              const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-iui-media]');
              const artifact = link && artifacts.find(artifact => artifact.url === link.getAttribute('href') && artifact.kind === 'image');
              if (artifact) { event.preventDefault(); openArtifact(artifact); }
            }}>
              {shownPanels.length ? shownPanels.map(panel => {
                const streaming = agent.status === 'running' && currentPanels.some(current => current.id === panel.id);
                const singleHtmlFill = shownPanels.length === 1 && panel.format === 'html';
                return <section className="iua-generated-panel" data-format={panel.format} data-fill={singleHtmlFill ? 'true' : undefined} key={panel.id} aria-label={panel.format === 'html' ? htmlPageTitle(panel.source) : '组件界面'}><PanelBoundary>
                  {panel.format === 'html' ? panel.complete
                    ? <SandboxedHtml html={panel.source} title={htmlPageTitle(panel.source)} streaming={streaming} fill={singleHtmlFill} />
                    : <p className="iua-message-note" role="status">{streaming ? '正在生成 HTML 页面…' : 'HTML 页面尚未生成完整，请让 Agent 继续完成。'}</p>
                    : <Renderer response={quoteOpenUIObjectKeys(panel.source)} library={activeUiKit.library} isStreaming={streaming} toolProvider={tools} onAction={onAction} publishObservability={false} />}
                </PanelBoundary></section>;
              }) : <p className="iua-empty">{running ? '正在准备回答，生成结果会显示在这里。' : '组件界面、HTML 页面和混合结果会显示在这里。'}</p>}
            </div>
            {activeArtifact && activeArtifact.kind !== 'ui' && <AgentArtifactPreview key={activeArtifact.id} artifact={activeArtifact} projectId={project.id} onOpen={activate} onLoadVideo={loadVideoDetails} disabled={disabled || running} onRecreate={video => { setDraft(current => [current.trim(), recreateVideoDraft(video)].filter(Boolean).join("\n\n")); composerText.current?.focus({ preventScroll: true }); }} />}
            {!isWorkspaceTab(rightView) && !activeArtifact && <p className="iua-empty">这份产物已不在当前创意中，可以关闭标签页并从产物列表重新选择。</p>}
          </div>
        </div>
      </div>
    </div>
  </section>;
}
