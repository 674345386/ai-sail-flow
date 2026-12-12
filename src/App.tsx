import { DEFAULT_IMAGE_MODEL } from '../shared/image-generation-options';
import { Activity, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode, type InputHTMLAttributes } from 'react';
import { Activity as ActivityIcon, Archive, ArchiveRestore, BookOpen, Check, ChevronRight, FolderOpen, Images, Info, Layers, LoaderCircle, Package, PanelLeftClose, PanelLeftOpen, Pin, Plus, Settings, SquareTerminal, X } from 'lucide-react';
import { defaultWorkspace, type Project, type ProjectSummary, type WorkspaceProject } from '../shared/domain';
import { api } from './api';
import { promptMediaKind } from '../shared/prompt-media';
import { useAgentTheme } from './intelligent-ui/useAgentTheme';
import WorkspaceSettingsDialog, { type ModelConnectionPayload, type SettingsTab } from './WorkspaceSettingsDialog';
import { authDisplayName, authEmail, authErrorMessage, authRedirectUrl, initialAuthState, publicAuthRequired, syncPublicServerSession, supabase, loadAuthAvailability, unknownAuthAvailability, validEmail, validEmailCode, withAuthTimeout, readAuthCallback, clearAuthCallback, type AuthAvailability, type SailAuthState } from './auth';
import AccountMenu from './AccountMenu';
import AuthDialog from './AuthDialog';
import WelcomeProfileDialog from './WelcomeProfileDialog';
import { isNewUserFirstLogin, needsProfileSetup, saveUserProfile, useProfileAvatar, useProfileBloub } from './userProfile';
import { writeStoredBloubConfig, type BloubAvatarConfig } from './bloub/bloubConfig';
import { COLORS, SHAPES } from './bloub/bot/skins';
import { EXPRESSIONS } from './bloub/bot/expressions';
import AssetLibrary, { MediaLibraryPage } from './AssetLibrary';
import { SkillAssetPicker } from './SkillAssetCenter';
import type { SkillSelection } from '../shared/skill-assets';
import GenerationTasks from './GenerationTasks';
import type { LibraryMedia } from '../shared/media-library';
import { libraryFile, mediaChanged } from './mediaLibrary';
import ProjectNavigation from './ProjectNavigation';
import { SidebarSeasonalSnow, useSeasonalSnow } from './intelligent-ui/AgentSeasonalSnow';
import type { AgentState } from '../shared/intelligent-ui';
import { useAgentActivity } from './useAgentActivity';
import { useSidebarActivityStream, useWorkspaceUpdates } from './useWorkspaceUpdates';
import WorkspaceSearchPalette from './WorkspaceSearchPalette';
import LandingHero from './LandingHero';
import LandingPromptHero from './LandingPromptHero';
import LandingPlayground from './LandingPlayground';
import LandingPageEditor from './LandingPageEditor';
import LandingAnnouncement from './LandingAnnouncement';
import ScrollBrand from "./ScrollBrand";
import LandingSections from './LandingSections';
import LandingToc from './LandingToc';
import LandingBackground from './LandingBackground';
import { LanguageSwitch, getLang, pick, useDict } from './i18n';
import { AUTH_TEXT, LANDING } from './landing-i18n';
import { appTitle, currentRoute, replaceNextUrl, returnFromComponentLibrary, routePath, useUrlSync, type AppRoute, type ComponentLibraryRoute } from './useUrlSync';
import './unified-workspace.css';

const LANDING_BRAND_MARK = '/assets/brand/sail-mark-dark-bold.svg';
const IntelligentUIAgentWorkspace = lazy(() => import('./IntelligentUIAgentWorkspace'));
const AgentLandingPage = lazy(() => import('./AgentLandingPage'));
const LangfuseDevConsole = lazy(() => import('./LangfuseDevConsole'));
const ComponentStudio = lazy(() => import('./component-comparison/ComponentStudio'));
const studioOAuthOriginKey = 'sail-component-library-oauth-creative';

type Status = {
  imageGeneration?: { configured: boolean; baseUrl: string; model: string; models: string[] };
  concurrency?: { projectImageConcurrency: number; projectVideoConcurrency: number; globalVideoConcurrency: number };
  keyframeStorage?: { configured: boolean; url: string; bucket: string };
  videoGeneration: { configured: boolean };
  minimaxVideoGeneration?: { configured: boolean; endpoint?: string };
};
function Field({ label, hint, error, errorId, children, className = '' }: { label: string; hint?: string; error?: string; errorId?: string; children: ReactNode; className?: string }) {
  return <label className={`field ${error ? 'invalid' : ''} ${className}`}><span className="field-label">{label}</span>{children}{error && <span className="field-error" id={errorId}>{error}</span>}{hint && <span className="field-hint">{hint}</span>}</label>;
}
function Input(props: InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`input ${props.className || ''}`} />; }
function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPressRef = useRef(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} onCancel={e => { e.preventDefault(); onClose(); }} onPointerDown={e => { backdropPressRef.current = e.target === e.currentTarget; }} onClick={e => { if (e.target === e.currentTarget && backdropPressRef.current) onClose(); backdropPressRef.current = false; }}><div className="modal-heading"><h2>{title}</h2><button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}><X size={18} /></button></div>{children}</dialog>;
}
function OriginalSailMark({ width = 24, height = 15 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="-12 144 371 226" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d="M0.0,356.0 L74.6,156.0 L97.4,156.0 L172.0,356.0 L144.5,356.0 L120.7,292.2 L51.3,292.2 L27.5,356.0 Z M57.5,275.8 L114.5,275.8 L86.0,199.3 Z" />
      <path d="M196.0,156.0 L224.6,156.0 L224.6,356.0 L196.0,356.0 Z" />
      <path d="M238.1,156.0 Q308.1,243.7 346.6,349.0 Q297.8,358.0 238.1,356.0 Z M281.71,219.00 L260.96,231.82 L264.64,237.78 L285.39,224.96 Z M314.37,276.76 L276.45,295.46 L279.55,301.74 L317.47,283.04 Z" />
    </svg>
  );
}
function SidebarToggleIcon({ expanded }: { expanded: boolean }) {
  const Icon = expanded ? PanelLeftClose : PanelLeftOpen;
  return <Icon size={16} strokeWidth={1.5} aria-hidden="true" />;
}
type OrganizationDialog = { kind: 'project-new' | 'project-edit' | 'creative-new' | 'creative-edit'; parentId: string; title: string; parentLocked?: boolean };
function OrganizationForm({ dialog, groups, busy, error, onSubmit, onClose }: { dialog: OrganizationDialog; groups: WorkspaceProject[]; busy: boolean; error: string; onSubmit: (title: string, parentId: string, skills: SkillSelection[]) => void; onClose: () => void }) {
  const [title, setTitle] = useState(dialog.title);
  const [selectedParentId, setSelectedParentId] = useState(dialog.parentId);
  const [skills, setSkills] = useState<SkillSelection[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const creative = dialog.kind.startsWith('creative');
  const isEdit = dialog.kind === 'project-edit' || dialog.kind === 'creative-edit';
  const parentId = dialog.parentLocked ? dialog.parentId : selectedParentId;
  const lockedParent = dialog.parentLocked ? groups.find(group => group.id === parentId) : undefined;
  const trimmed = title.trim();
  const unchanged = isEdit && trimmed === dialog.title.trim() && (!creative || parentId === dialog.parentId);
  const duplicateWorkspace = !creative && Boolean(trimmed) && groups.some(group => group.id !== (dialog.kind === 'project-edit' ? dialog.parentId : '') && group.title.trim().toLowerCase() === trimmed.toLowerCase());
  const validationError = duplicateWorkspace ? '已存在同名工作空间，请换一个名称。' : '';
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    if (isEdit) input.select();
  }, [dialog.kind, dialog.parentId, isEdit]);
  const heading = { 'project-new': '新建工作空间', 'project-edit': '重命名工作空间', 'creative-new': '新建会话', 'creative-edit': '重命名会话' }[dialog.kind];
  const description = {
    'project-new': '工作空间用于归类相关会话与素材，例如“夏装”。一个工作空间可以包含多个会话。',
    'project-edit': '修改后将同步更新左侧导航中的名称，不影响其中的会话与素材。',
    'creative-new': '每个会话独立保存参考素材、方案拆解、Prompt 与生成结果。',
    'creative-edit': '修改会话名称或调整所属工作空间。',
  }[dialog.kind];
  const displayError = validationError || error;
  return <Modal title={heading} onClose={onClose}><form onSubmit={event => { event.preventDefault(); if (!trimmed || unchanged || duplicateWorkspace || (creative && !parentId)) return; onSubmit(trimmed, parentId, skills); }}>
    <p className="modal-description">{description}</p>
    {lockedParent && <div className="field"><span className="field-label">所属工作空间</span><span style={{ overflowWrap: 'anywhere' }}>{lockedParent.title}</span></div>}
    {creative && !dialog.parentLocked && <Field label="所属工作空间"><select className="input" value={selectedParentId} disabled={busy} onChange={event => setSelectedParentId(event.target.value)}>{groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></Field>}
    <Field label={creative ? '会话名称' : '工作空间名称'}><input ref={inputRef} className="input" autoFocus required maxLength={120} value={title} disabled={busy} placeholder={creative ? '例如：色卡夏装换装上、青少年夏装' : '例如：夏装'} onChange={event => setTitle(event.target.value)} /></Field>
    {dialog.kind === 'creative-new' && <SkillAssetPicker value={skills} onChange={setSkills} disabled={busy} />}
    {displayError && <p className="field-error" role="alert">{displayError}</p>}
    <div className="organization-form-actions"><button type="button" className="btn" disabled={busy} onClick={onClose}>取消</button><button className="btn primary" type="submit" disabled={busy || !trimmed || unchanged || duplicateWorkspace || (creative && !parentId)}>{busy ? '保存中' : dialog.kind === 'project-new' ? '创建工作空间' : dialog.kind === 'creative-new' ? '创建会话' : '保存'}</button></div>
  </form></Modal>;
}
export default function App() {
  const agentTheme = useAgentTheme();
  const [seasonalSnow] = useSeasonalSnow();
  const [backgroundControlsOpen, setBackgroundControlsOpen] = useState(false);
  const closeBackgroundControls = useCallback(() => {
    setBackgroundControlsOpen(false);
    const sidebar = document.querySelector<HTMLElement>('.sidebar');
    const target = sidebar && sidebar.getBoundingClientRect().x >= 0 ? '.sidebar-settings-btn' : '.mobile-menu';
    document.querySelector<HTMLElement>(target)?.focus();
  }, []);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectGroups, setProjectGroups] = useState<WorkspaceProject[]>([]);
  const [organizationDialog, setOrganizationDialog] = useState<OrganizationDialog | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [project, setProject] = useState<Project | null>(null);
  const [status, setStatus] = useState<Status>({ videoGeneration: { configured: false } });
  const [showLanding, setShowLanding] = useState(true);
  const [componentLibrary, setComponentLibrary] = useState<ComponentLibraryRoute | null>(() => {
    const route = currentRoute();
    return route?.kind === 'components' ? route : null;
  });
  const [landingMode, setLandingMode] = useState<'agent' | 'home'>(() => window.location.pathname.replace(/\/+$/, '') === '/agent' ? 'agent' : 'home');
  const [pendingAgentPrompt, setPendingAgentPrompt] = useState<string | null>(() => {
    try { return sessionStorage.getItem('sail-agent-entry-prompt'); } catch { return null; }
  });
  const [agentEntryDraft, setAgentEntryDraft] = useState<{ id: string; text: string } | null>(null);
  const agentEntryStarting = useRef(false);
  const pendingAgentFiles = useRef<File[]>([]);
  const consumeAgentEntryDraft = useCallback(() => setAgentEntryDraft(null), []);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchPaletteOpen, setSearchPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => { try { return localStorage.getItem('sop-sidebar-collapsed') === 'true'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem('sop-sidebar-collapsed', String(sidebarCollapsed)); } catch {} }, [sidebarCollapsed]);
  const [sidebarPinned, setSidebarPinned] = useState(() => { try { return localStorage.getItem('sop-sidebar-pinned') !== 'false'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('sop-sidebar-pinned', String(sidebarPinned)); } catch {} }, [sidebarPinned]);
  const [rightWorkbenchVisible, setRightWorkbenchVisible] = useState(false);
  const [sidebarEdgeReveal, setSidebarEdgeReveal] = useState(false);
  const sidebarEdgeTimerRef = useRef<number | null>(null);
  const cancelSidebarEdgeHide = useCallback(() => {
    if (sidebarEdgeTimerRef.current !== null) {
      window.clearTimeout(sidebarEdgeTimerRef.current);
      sidebarEdgeTimerRef.current = null;
    }
  }, []);
  const revealEdgeSidebar = useCallback(() => {
    cancelSidebarEdgeHide();
    setSidebarEdgeReveal(true);
  }, [cancelSidebarEdgeHide]);
  const scheduleHideEdgeSidebar = useCallback(() => {
    cancelSidebarEdgeHide();
    sidebarEdgeTimerRef.current = window.setTimeout(() => {
      sidebarEdgeTimerRef.current = null;
      setSidebarEdgeReveal(false);
    }, 220);
  }, [cancelSidebarEdgeHide]);
  useEffect(() => {
    if (!rightWorkbenchVisible || sidebarPinned) {
      cancelSidebarEdgeHide();
      setSidebarEdgeReveal(false);
    }
    return cancelSidebarEdgeHide;
  }, [rightWorkbenchVisible, sidebarPinned, cancelSidebarEdgeHide]);
  const [bootError, setBootError] = useState('');
  const [auth, setAuth] = useState<SailAuthState>(initialAuthState);
  const workspaceAccount = publicAuthRequired ? auth.session?.user.id || '' : 'local';
  const [loadedAccount, setLoadedAccount] = useState('');
  const workspaceVisible = !publicAuthRequired || !!workspaceAccount && loadedAccount === workspaceAccount;
  const recentProjectKey = publicAuthRequired ? `sop-current-project:${workspaceAccount}` : 'sop-current-project';
  const [authOpen, setAuthOpen] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSetupPrompt, setProfileSetupPrompt] = useState(false);
  const [shufflingBloub, setShufflingBloub] = useState(false);
  const [pendingBloub, setPendingBloub] = useState<BloubAvatarConfig | null>(null);
  const bloubSaveSeqRef = useRef(0);
  const bloubSaveTimerRef = useRef<number | null>(null);
  const accountAvatar = useProfileAvatar(auth.user);
  const savedAccountBloub = useProfileBloub(auth.user);
  const accountBloub = pendingBloub ?? savedAccountBloub;
  useEffect(() => {
    setPendingBloub(null);
    if (bloubSaveTimerRef.current !== null) {
      window.clearTimeout(bloubSaveTimerRef.current);
      bloubSaveTimerRef.current = null;
    }
  }, [auth.user?.id]);
  const profileWelcomeOpen = auth.initialized && !!auth.user && (profileEditing || (profileSetupPrompt && !showLanding && !!project && needsProfileSetup(auth.user)));
  const [authEmailValue, setAuthEmailValue] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [authStage, setAuthStage] = useState<'email' | 'code'>('email');
  const [authAvailability, setAuthAvailability] = useState<AuthAvailability>(unknownAuthAvailability);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authResendAt, setAuthResendAt] = useState(0);
  const [authResendSeconds, setAuthResendSeconds] = useState(0);
  const authRequest = useRef(false);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [initialMedia, setInitialMedia] = useState<LibraryMedia | null>(null);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [showGenerationTasks, setShowGenerationTasks] = useState(false);
  const [showLangfuseDev, setShowLangfuseDev] = useState(false);
  const [taskAssetSummary, setTaskAssetSummary] = useState<{ projectId: string; count: number } | null>(null);
  const [taskAssetsProjectId, setTaskAssetsProjectId] = useState<string | null>(null);
  const [launchpadDark, setLaunchpadDark] = useState(false);
  const closeTaskAssets = useCallback(() => setTaskAssetsProjectId(null), []);
  const receiveTaskAssetCount = useCallback((id: string, count: number | null) => {
    setTaskAssetSummary(current => count !== null ? { projectId: id, count } : current?.projectId === id ? null : current);
    if (count === null) setTaskAssetsProjectId(current => current === id ? null : current);
  }, []);
  useEffect(() => {
    if (!agentTheme.hasWorkspaceBackground || showLanding) setBackgroundControlsOpen(false);
  }, [agentTheme.hasWorkspaceBackground, showLanding]);
  const agentConversationVisible = !componentLibrary && !showLanding && !showMediaLibrary && !showGenerationTasks && !showLangfuseDev;
  const agentActivity = useAgentActivity(agentConversationVisible ? project?.id : undefined, auth.user?.id);
  const [routeReady, setRouteReady] = useState(false);
  const current = useRef<Project | null>(null);
  const sessionCacheRef = useRef(new Map<string, { project: Project; agent?: AgentState }>());
  const switchAbortRef = useRef<AbortController | null>(null);
  const createSessionAbortRef = useRef<AbortController | null>(null);
  const landingEnteredRef = useRef(false);
  const pendingLandingLaunchpadRef = useRef(false);
  const putSessionCache = useCallback((p: Project, agent?: AgentState) => {
    const cache = sessionCacheRef.current;
    const existing = cache.get(p.id);
    cache.delete(p.id);
    cache.set(p.id, { project: p, agent: agent ?? existing?.agent });
    if (cache.size > 20) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
  }, []);
  const adopt = useCallback((p: Project, agent?: AgentState) => {
    if (current.current?.id === p.id && current.current.revision > p.revision) return;
    putSessionCache(p, agent);
    current.current = p;
    setProject(p);
  }, [putSessionCache]);
  const adoptAgentUpdate = useCallback((next: Project) => {
    if (current.current?.id === next.id) adopt(next);
  }, [adopt]);
  const refreshList = useCallback(async () => {
    const [creatives, groups] = await Promise.all([api<ProjectSummary[]>('/api/projects'), api<WorkspaceProject[]>('/api/workspace/projects')]);
    setProjects(creatives); setProjectGroups(groups);
  }, []);
  const perform = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(label); setError('');
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : '操作未完成'); } finally { setBusy(''); }
  };
  const openConfiguration = (tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
  };
  useEffect(() => {
    if (!publicAuthRequired) return;
    switchAbortRef.current?.abort();
    sessionCacheRef.current.clear();
    current.current = null;
    setProject(null); setProjects([]); setProjectGroups([]);
    setLoadedAccount(''); setRouteReady(false);
    setError(''); setBootError(''); setNotice('');
    setOrganizationDialog(null); setAssetLibraryOpen(false); setInitialMedia(null);
  }, [workspaceAccount]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (publicAuthRequired && (!auth.initialized || !auth.session)) return;
        if (publicAuthRequired && auth.session) await syncPublicServerSession(auth.session.access_token);
        const [list, groups, modelStatus] = await Promise.all([api<ProjectSummary[]>('/api/projects'), api<WorkspaceProject[]>('/api/workspace/projects'), api<Status>('/api/status')]);
        let preferred = '';
        try { preferred = localStorage.getItem(recentProjectKey) || ''; } catch {}
        const route = currentRoute();
        const wanted = route?.kind === 'creative' ? route.id : route?.kind === 'components' ? route.creativeId : '';
        const missing = !!wanted && !list.some(p => p.id === wanted);
        if (wanted && !missing) preferred = wanted;
        const activeProjects = list.filter(p => !p.archivedAt);
        const id = (wanted && !missing ? wanted : '') || activeProjects.find(p => p.id === preferred)?.id || activeProjects[0]?.id || list.find(p => p.id === preferred)?.id || list[0]?.id;
        const bundle = id ? await api<{ project: Project; agent?: AgentState }>(`/api/projects/${id}/bundle`)
          : route?.kind === 'components' ? null : { project: await api<Project>('/api/projects', { method: 'POST', body: '{}' }), agent: undefined };
        const latestList = !id && bundle ? await api<ProjectSummary[]>('/api/projects') : list;
        if (!cancelled) {
          replaceNextUrl(); setStatus(modelStatus);
          const activeLandingSession = landingEnteredRef.current ? current.current : null;
          if (bundle && !activeLandingSession) { adopt(bundle.project, bundle.agent); setShowArchived(Boolean(bundle.project.archivedAt)); }
          if (route && route.kind !== 'landing') {
            setShowLanding(false);
            setShowMediaLibrary(route.kind === 'library');
            setShowGenerationTasks(route.kind === 'jobs');
          }
          if (missing) setError('链接中的创意不存在或已被删除，已为你打开默认创意。');
          const mergedList = activeLandingSession && !latestList.some(item => item.id === activeLandingSession.id)
            ? [{
              id: activeLandingSession.id,
              parentProjectId: activeLandingSession.parentProjectId,
              title: activeLandingSession.title,
              createdAt: activeLandingSession.createdAt,
              updatedAt: activeLandingSession.updatedAt,
              archivedAt: activeLandingSession.archivedAt,
              isDemo: activeLandingSession.isDemo,
              stage: 0,
              inProgressCount: 0,
            }, ...latestList]
            : latestList;
          setProjects(mergedList); setProjectGroups(groups);
          setLoadedAccount(workspaceAccount); setRouteReady(true);
        }
      } catch (e) { if (!cancelled) setBootError(e instanceof Error ? e.message : '无法连接工作台'); }
    })();
    return () => { cancelled = true; };
  }, [adopt, auth.initialized, auth.session?.access_token, recentProjectKey, workspaceAccount]);
  useEffect(() => { if (workspaceVisible && project?.id) { try { localStorage.setItem(recentProjectKey, project.id); } catch {} } }, [workspaceVisible, project?.id, recentProjectKey]);
  useEffect(() => {
    if (!supabase) { setAuth({ ...initialAuthState, initialized: true }); return; }
    let cancelled = false;
    const callback = readAuthCallback();
    const finishCallback = () => {
      clearAuthCallback();
      try {
        const id = sessionStorage.getItem(studioOAuthOriginKey);
        if (id === null) return;
        sessionStorage.removeItem(studioOAuthOriginKey);
        const route: ComponentLibraryRoute = { kind: 'components', creativeId: id || undefined };
        window.history.replaceState(null, '', routePath(route));
        setComponentLibrary(route);
      } catch { /* The normal auth callback also works without tab storage. */ }
    };
    const applySession = (session: SailAuthState['session'], status = '', error = '') => {
      if (!cancelled) setAuth(current => ({ ...current, initialized: true, session, user: session?.user || null, status, error }));
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (cancelled) return;
      const failure = callback.error || error;
      applySession(data.session, callback.active && data.session ? '登录成功' : '', failure ? authErrorMessage(failure) : '');
      const requestedRoute = currentRoute();
      // Restoring a session must respect both landing URLs, including the root homepage.
      if (data.session && !callback.active && requestedRoute?.kind !== 'landing') { replaceNextUrl(); setShowLanding(false); }
      if (callback.active) {
        finishCallback();
        if (data.session) {
          if (requestedRoute?.kind === 'landing') pendingLandingLaunchpadRef.current = true;
          replaceNextUrl(); setProfileSetupPrompt(isNewUserFirstLogin(data.session.user)); setShowLanding(false); setAuthOpen(false);
        }
        else { setAuthOpen(true); if (!failure) setAuth(current => ({ ...current, error: '登录授权未完成，请重新开始登录。' })); }
      }
    }).catch(error => { if (!cancelled) { applySession(null, '', authErrorMessage(error)); if (callback.active) { finishCallback(); setAuthOpen(true); } } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      setAuth(current => ({ ...current, initialized: true, session, user: session?.user || null,
        ...(event === 'SIGNED_OUT' ? { status: pick(AUTH_TEXT).status.signedOut, error: '' } : {}) }));
      if (!session) { setProfileEditing(false); setProfileSetupPrompt(false); }
      if (publicAuthRequired && !session) { replaceNextUrl(); setShowLanding(true); }
    });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    // Keep this sync call reachable in every bundle. Gating the whole effect on publicAuthRequired
    // lets Vite fold the flag to false and drop syncPublicServerSession (and POST /api/auth/session)
    // from dist, so the media cookie never refreshes. The server answers 204 when auth is off.
    if (!auth.initialized) return;
    if (!auth.session) { if (publicAuthRequired) void syncPublicServerSession(null).catch(() => {}); return; }
    void syncPublicServerSession(auth.session.access_token).catch(error => {
      setAuth(current => ({ ...current, error: error instanceof Error ? error.message : '登录状态同步失败，请重新登录。' }));
    });
  }, [auth.initialized, auth.session?.access_token]);
  useEffect(() => {
    if (!authOpen) return;
    let alive = true;
    void loadAuthAvailability().then(value => { if (alive) setAuthAvailability(value); }).catch(() => { if (alive) setAuthAvailability(unknownAuthAvailability); });
    return () => { alive = false; };
  }, [authOpen]);
  useEffect(() => {
    const tick = () => setAuthResendSeconds(Math.max(0, Math.ceil((authResendAt - Date.now()) / 1000)));
    tick(); if (authResendAt <= Date.now()) return;
    const timer = window.setInterval(() => { tick(); if (authResendAt <= Date.now()) window.clearInterval(timer); }, 1000);
    return () => window.clearInterval(timer);
  }, [authResendAt]);
  const signInWithGoogle = async () => {
    if (!supabase || authRequest.current) return;
    authRequest.current = true;
    setGoogleBusy(true);
    setAuth(current => ({ ...current, busy: true, error: '', status: pick(AUTH_TEXT).status.google }));
    try {
      const availability = await loadAuthAvailability();
      setAuthAvailability(availability);
      if (!availability.google) throw { code: 'google_unavailable' };
      const { data, error } = await withAuthTimeout(supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authRedirectUrl(), skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      }));
      if (error) throw error;
      if (!data.url) throw new Error(pick(AUTH_TEXT).status.incomplete);
      try {
        if (componentLibrary) sessionStorage.setItem(studioOAuthOriginKey, componentLibrary.creativeId || '');
        else sessionStorage.removeItem(studioOAuthOriginKey);
      } catch { /* Tab storage is optional. */ }
      window.location.assign(data.url);
    } catch (error) { setAuth(current => ({ ...current, status: '', error: authErrorMessage(error) })); }
    finally { authRequest.current = false; setGoogleBusy(false); setAuth(current => ({ ...current, busy: false })); }
  };
  const sendAuthCode = async () => {
    if (!supabase || authRequest.current || authResendAt > Date.now()) return;
    const email = authEmailValue.trim();
    if (!validEmail(email)) { setAuth(current => ({ ...current, error: pick(AUTH_TEXT).status.invalidEmail, status: '' })); return; }
    authRequest.current = true;
    setAuth(current => ({ ...current, busy: true, error: '', status: pick(AUTH_TEXT).status.sending }));
    try {
      const { error } = await withAuthTimeout(supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }));
      if (error) throw error;
      setAuthEmailValue(email); setAuthCode(''); setAuthStage('code'); setAuthResendAt(Date.now() + 60000);
      setAuth(current => ({ ...current, status: pick(AUTH_TEXT).status.sent, error: '' }));
    } catch (error) { setAuth(current => ({ ...current, status: '', error: authErrorMessage(error) })); }
    finally { authRequest.current = false; setAuth(current => ({ ...current, busy: false })); }
  };
  const verifyAuthCode = async () => {
    if (!supabase || authRequest.current || !validEmailCode(authCode)) return;
    authRequest.current = true;
    setAuth(current => ({ ...current, busy: true, error: '', status: pick(AUTH_TEXT).status.verifying }));
    try {
      const { data, error } = await withAuthTimeout(supabase.auth.verifyOtp({ email: authEmailValue.trim(), token: authCode, type: 'email' }));
      if (error) throw error;
      if (!data.session || !data.user) throw new Error(pick(AUTH_TEXT).status.incomplete);
      setProfileSetupPrompt(isNewUserFirstLogin(data.user));
      setAuth(current => ({ ...current, session: data.session, user: data.user, status: pick(AUTH_TEXT).status.success, error: '' }));
      if (showLanding && pendingAgentPrompt === null) pendingLandingLaunchpadRef.current = true;
      setAuthCode(''); setAuthStage('email'); setAuthOpen(false); setShowLanding(false);
    } catch (error) { setAuth(current => ({ ...current, status: '', error: authErrorMessage(error) })); }
    finally { authRequest.current = false; setAuth(current => ({ ...current, busy: false })); }
  };
  const signOut = async () => {
    if (!supabase || authRequest.current) return;
    authRequest.current = true;
    setAuth(current => ({ ...current, busy: true, status: pick(AUTH_TEXT).status.signingOut, error: '' }));
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setAuth(current => ({ ...current, session: null, user: null, status: '已退出登录', error: '' }));
      setAuthCode(''); setAuthEmailValue(''); setAuthStage('email'); setAuthOpen(false);
    } catch (error) { setAuth(current => ({ ...current, status: '', error: authErrorMessage(error) })); }
    finally { authRequest.current = false; setAuth(current => ({ ...current, busy: false })); }
  };
  const openAuth = () => { setAuthOpen(true); setAuthStage(auth.user ? 'email' : authStage); setAuthEmailValue(authEmail(auth.user) || authEmailValue); };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !showLanding && !componentLibrary) {
        event.preventDefault();
        setSearchPaletteOpen(value => !value);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [showLanding, componentLibrary]);
  const running = project?.job?.status === 'running';
  useSidebarActivityStream(
    workspaceVisible && !showLanding && !componentLibrary,
    workspaceAccount,
    agentActivity.receiveActivities,
    agentActivity.receiveActivityUpdate,
  );
  const updates = useWorkspaceUpdates(
    workspaceVisible && !showLanding && !componentLibrary ? project?.id : undefined,
    workspaceAccount,
    agentConversationVisible ? 'conversation' : '',
    update => {
      if (update.type === 'activities') { agentActivity.receiveActivities(update.entries); return; }
      if (update.type === 'activity') { agentActivity.receiveActivityUpdate(update.id, update.activity); return; }
      if (update.type !== 'project') return;
      const next = update.project;
      const previous = current.current;
      if (!previous || previous.id !== next.id || previous.revision >= next.revision) return;
      adoptAgentUpdate(next);
      if (previous.job?.status === 'running' && next.job?.status !== 'running') {
        void refreshList().catch(error => setError(error.message));
        if (next.job?.status === 'completed') setNotice(next.job.message);
      }
    },
  );
  useEffect(() => {
    if (project?.id && updates?.agent) putSessionCache(project, updates.agent);
  }, [project, updates?.agent, putSessionCache]);
  useEffect(() => { if (notice) { const t = setTimeout(() => setNotice(''), 3600); return () => clearTimeout(t); } }, [notice]);
  const switchProject = async (id: string) => {
    createSessionAbortRef.current?.abort();
    createSessionAbortRef.current = null;
    setBusy(currentBusy => currentBusy === '正在新建会话' ? '' : currentBusy);
    setError('');
    setShowLanding(false);
    setShowMediaLibrary(false);
    setShowGenerationTasks(false);
    setShowLangfuseDev(false);
    setSidebarOpen(false);
    if (current.current?.id === id) return;
    switchAbortRef.current?.abort();
    const controller = new AbortController();
    switchAbortRef.current = controller;
    const cached = sessionCacheRef.current.get(id);
    if (cached) adopt(cached.project, cached.agent);
    try {
      const bundle = await api<{ project: Project; agent?: AgentState }>(`/api/projects/${id}/bundle`, { signal: controller.signal, timeoutMs: 15_000 });
      if (controller.signal.aborted) return;
      adopt(bundle.project, bundle.agent);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : '无法打开这个创意，请重试。');
    } finally {
      if (switchAbortRef.current === controller) switchAbortRef.current = null;
    }
  };
  const prependCreatedSummary = (next: Project) => {
    const summary: ProjectSummary = {
      id: next.id,
      parentProjectId: next.parentProjectId,
      title: next.title,
      createdAt: next.createdAt,
      updatedAt: next.updatedAt,
      archivedAt: next.archivedAt,
      isDemo: next.isDemo,
      stage: 0,
      inProgressCount: 0,
    };
    setProjects(prev => [summary, ...prev.filter(item => item.id !== next.id)]);
  };
  const quickNewSession = async (fixedParentId?: string) => {
    createSessionAbortRef.current?.abort();
    const controller = new AbortController();
    createSessionAbortRef.current = controller;
    landingEnteredRef.current = true;
    setBusy('正在新建会话');
    setError('');
    try {
      const parentId = fixedParentId || current.current?.parentProjectId || projectGroups[0]?.id;
      const title = getLang() === 'en' ? 'New session' : '新会话';
      const next = await api<Project>('/api/projects', { method: 'POST', signal: controller.signal, timeoutMs: 15_000, body: JSON.stringify({ ...(parentId ? { parentProjectId: parentId } : {}), title }) });
      if (controller.signal.aborted) return;
      try { localStorage.setItem(`sail-agent-session-mode:${next.id}`, 'task'); } catch { /* ignore */ }
      adopt(next, { status: 'idle', messages: [] });
      prependCreatedSummary(next);
      setAgentEntryDraft(null);
      setTaskAssetsProjectId(null);
      setAssetLibraryOpen(false);
      setShowLanding(false);
      setShowMediaLibrary(false);
      setShowGenerationTasks(false);
      setShowLangfuseDev(false);
      setShowArchived(false);
      setSidebarOpen(false);
      void refreshList().catch(() => {});
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '新建会话失败，请重试。');
    } finally {
      if (createSessionAbortRef.current === controller) {
        createSessionAbortRef.current = null;
        setBusy(currentBusy => currentBusy === '正在新建会话' ? '' : currentBusy);
      }
    }
  };
  const openNewCreative = (fixedParentId?: string) => {
    void quickNewSession(fixedParentId);
  };
  const autoTitleProject = useCallback(async (projectId: string, prompt: string) => {
    const target = current.current;
    if (!target || target.id !== projectId) return;
    const rawTitle = (target.title || '').trim();
    const isPlaceholder = !rawTitle || rawTitle === '新会话' || rawTitle === 'New session' || rawTitle === '新的创意' || rawTitle === 'New creative' || rawTitle === '未命名创意';
    if (!isPlaceholder) return;
    const cleaned = prompt
      .replace(/@[\w\u4e00-\u9fa5-]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[，。！？,.!?:：;；\s]+/, '')
      .slice(0, 28)
      .replace(/[，。！？,.!?:：;；\s]+$/, '');
    if (!cleaned) return;
    try {
      const updated = await api<Project>(`/api/projects/${target.id}`, {
        method: 'PUT',
        body: JSON.stringify({ revision: target.revision, title: cleaned, parentProjectId: target.parentProjectId || '' }),
      });
      adopt(updated);
      setProjects(prev => prev.map(item => item.id === updated.id ? { ...item, title: updated.title } : item));
    } catch { /* Non-blocking auto-title; user can still rename manually. */ }
  }, [adopt]);
  const submitOrganization = (title: string, parentId: string, skills: SkillSelection[] = []) => perform('正在保存', async () => {
    if (!organizationDialog) return;
    if (organizationDialog.kind === 'project-new') {
      const group = await api<WorkspaceProject>('/api/workspace/projects', { method: 'POST', body: JSON.stringify({ title }) });
      await refreshList();
      setOrganizationDialog(null);
      setNotice(`已创建工作空间「${group.title}」`);
      return;
    }
    if (organizationDialog.kind === 'project-edit') {
      const group = projectGroups.find(item => item.id === parentId);
      if (!group) throw new Error('找不到这个工作空间，请刷新后再试。');
      await api<WorkspaceProject>(`/api/workspace/projects/${parentId}`, { method: 'PUT', body: JSON.stringify({ title, revision: group.revision }) });
      await refreshList();
      setNotice(`已重命名为「${title}」`);
    } else if (organizationDialog.kind === 'creative-edit') {
      const creative = current.current;
      if (!creative) return;
      const updated = await api<Project>(`/api/projects/${creative.id}`, {
        method: 'PUT', body: JSON.stringify({ revision: creative.revision, title, parentProjectId: parentId }),
      });
      adopt(updated);
      await refreshList();
    } else {
      const next = await api<Project>('/api/projects', { method: 'POST', body: JSON.stringify({ parentProjectId: parentId, title, skills }) });
      adopt(next, { status: 'idle', messages: [] });
      prependCreatedSummary(next);
      setShowMediaLibrary(false);
      setShowGenerationTasks(false);
      setShowLangfuseDev(false);
      setShowArchived(false);
      setSidebarOpen(false);
      setOrganizationDialog(null);
      void refreshList().catch(() => {});
      return;
    }
    setOrganizationDialog(null);
  });
  const setProjectArchived = (id: string, archived: boolean) => perform(archived ? '正在归档创意' : '正在恢复创意', async () => {
    const updated = await api<Project>(`/api/projects/${id}/archive`, { method: 'POST', body: JSON.stringify({ archived }) });
    if (current.current?.id === id) adopt(updated);
    await refreshList();
    setNotice(archived ? '创意已归档，可在已归档创意中恢复' : '创意已恢复到所属工作空间');
  });
  const isBlankLaunchpadSession = (candidate: Project | null): candidate is Project => {
    if (!candidate || candidate.archivedAt) return false;
    if ((candidate.assets?.length ?? 0) > 0) return false;
    const rawTitle = (candidate.title || '').trim();
    const isPlaceholder = !rawTitle || rawTitle === '新会话' || rawTitle === 'New session';
    if (!isPlaceholder) return false;
    const cached = sessionCacheRef.current.get(candidate.id)?.agent;
    return !!cached && cached.status === 'idle' && cached.messages.length === 0;
  };
  const enterWorkspace = () => {
    if (publicAuthRequired && !auth.session) {
      pendingLandingLaunchpadRef.current = true;
      setAuthOpen(true);
      return;
    }
    pendingLandingLaunchpadRef.current = false;
    landingEnteredRef.current = true;
    if (isBlankLaunchpadSession(current.current)) {
      try { localStorage.setItem(`sail-agent-session-mode:${current.current.id}`, 'task'); } catch { /* ignore */ }
      adopt(current.current, { status: 'idle', messages: [] });
      setAgentEntryDraft(null);
      setTaskAssetsProjectId(null);
      setAssetLibraryOpen(false);
      setShowLanding(false);
      setSidebarOpen(false);
      setShowMediaLibrary(false);
      setShowGenerationTasks(false);
      setShowLangfuseDev(false);
      setShowArchived(false);
      return;
    }
    void quickNewSession();
  };
  useEffect(() => {
    if (!pendingLandingLaunchpadRef.current || componentLibrary) return;
    if (publicAuthRequired && (!auth.initialized || !auth.session)) return;
    if (profileWelcomeOpen || pendingAgentPrompt !== null || !routeReady || !workspaceVisible) return;
    enterWorkspace();
  }, [componentLibrary, auth.initialized, auth.session?.user.id, profileWelcomeOpen, pendingAgentPrompt, routeReady, workspaceVisible]);
  const startAgentEntry = (prompt: string, files: File[] = []) => {
    if (busy || agentEntryStarting.current) return;
    if (!prompt.trim() && files.length === 0) {
      enterWorkspace();
      return;
    }
    pendingAgentFiles.current = files;
    try { sessionStorage.setItem('sail-agent-entry-prompt', prompt); } catch { /* The in-memory draft still works. */ }
    setPendingAgentPrompt(prompt);
  };
  const clearAgentEntry = () => {
    setPendingAgentPrompt(null);
    pendingAgentFiles.current = [];
    try { sessionStorage.removeItem('sail-agent-entry-prompt'); } catch { /* Storage is optional. */ }
  };
  useEffect(() => {
    if (componentLibrary || pendingAgentPrompt === null || agentEntryStarting.current) return;
    if (publicAuthRequired && !auth.initialized) return;
    if (publicAuthRequired && !auth.session) { setAuthOpen(true); return; }
    if (!routeReady || !project || busy) return;
    agentEntryStarting.current = true;
    setBusy('正在准备 Agent 创意'); setError('');
    void (async () => {
      try {
        const title = pendingAgentPrompt.trim().replace(/\s+/g, ' ').slice(0, 40) || (getLang() === 'en' ? 'New creative' : '新的创意');
        const parentProjectId = current.current?.parentProjectId;
        let next = await api<Project>('/api/projects', { method: 'POST', body: JSON.stringify({ title, ...(parentProjectId ? { parentProjectId } : {}) }) });
        for (const file of pendingAgentFiles.current) {
          const mediaKind = promptMediaKind(file);
          if (!mediaKind) throw new Error('不支持的附件类型，请选择视频、图片或音频。');
          const kind = mediaKind === 'image' ? 'product' : mediaKind;
          const body = new FormData(); body.append('file', file);
          next = await api<Project>(`/api/projects/${next.id}/assets/${kind}`, { method: 'POST', body });
        }
        if (pendingAgentFiles.current.length) mediaChanged();
        adopt(next);
        setLandingMode('agent');
        setShowMediaLibrary(false);
        setShowGenerationTasks(false);
        setShowArchived(false);
        setAgentEntryDraft({ id: crypto.randomUUID(), text: pendingAgentPrompt });
        clearAgentEntry(); setAuthOpen(false); setShowLanding(false); setSidebarOpen(false);
        void refreshList().catch(() => {});
      } catch (failure) {
        clearAgentEntry();
        setError(failure instanceof Error ? failure.message : '创作空间暂时无法打开，请重试。');
      } finally { agentEntryStarting.current = false; setBusy(''); }
    })();
  }, [componentLibrary, pendingAgentPrompt, auth.initialized, auth.session?.user.id, routeReady, project?.id, busy, adopt, refreshList]);
  const openAssetLibrary = (item: LibraryMedia | null = null) => {
    setInitialMedia(item);
    setAssetLibraryOpen(true);
  };
  const referenceMedia = async (item: LibraryMedia) => {
    if (busy || running) throw new Error('当前创意正在处理，请等待完成后引用素材。');
    const kind = item.kind === 'video' ? 'video' : 'product';
    setBusy('正在引用素材'); setError('');
    try {
      const p = current.current; if (!p) throw new Error('请先打开一个创意。');
      if (p.archivedAt) throw new Error('请先恢复当前创意，再引用素材。');
      if (kind === 'product' && p.assets.filter(asset => asset.kind === 'product').length >= 3) throw new Error('最多使用 3 张产品/主体参考图，请先移除一张。');
      let updated: Project;
      if (item.filename) updated = await api<Project>(`/api/projects/${p.id}/library-assets`, { method: 'POST', body: JSON.stringify({ mediaId: item.id }) });
      else {
        const file = await libraryFile(item);
        const form = new FormData(); form.append('file', file);
        updated = await api<Project>(`/api/projects/${p.id}/assets/${kind}?source=library`, { method: 'POST', body: form });
      }
      adopt(updated); setShowMediaLibrary(false); setShowGenerationTasks(false); mediaChanged();
      await refreshList(); setNotice('素材已添加到当前创意');
    } finally { setBusy(''); }
  };
  const applyRoute = async (route: AppRoute) => {
    if (route.kind === 'components') {
      setComponentLibrary(route);
      setSidebarOpen(false);
      return;
    }
    setComponentLibrary(null);
    if (route.kind === 'landing') {
      setLandingMode(route.mode || 'home');
      setShowLanding(true);
      return;
    }
    if (publicAuthRequired && !auth.session) { setShowLanding(true); setAuthOpen(true); return; }
    setShowLanding(false);
    setSidebarOpen(false);
    if (route.kind === 'creative' && route.id !== current.current?.id) {
      await switchProject(route.id);
      return;
    }
    setShowMediaLibrary(route.kind === 'library');
    setShowGenerationTasks(route.kind === 'jobs');
  };
  const openGenerationTasks = () => {
    setShowLanding(false);
    setShowMediaLibrary(false);
    setShowLangfuseDev(false);
    setShowGenerationTasks(true);
    setSidebarOpen(false);
  };
  const openLangfuseDev = () => {
    setShowLanding(false);
    setShowMediaLibrary(false);
    setShowGenerationTasks(false);
    setShowLangfuseDev(true);
    setSidebarOpen(false);
  };
  const viewRoute: AppRoute | null = componentLibrary ?? (showLanding
    ? { kind: 'landing', ...(landingMode === 'agent' ? { mode: 'agent' as const } : {}) }
    : showGenerationTasks ? { kind: 'jobs' } : showMediaLibrary ? { kind: 'library' }
    : project ? { kind: 'creative', id: project.id } : null);
  const viewTitle = !viewRoute || viewRoute.kind === 'landing'
    ? `${appTitle} · ${landingMode === 'agent' ? 'Agent 创作空间' : 'AI 创作工作台'}`
    : viewRoute.kind === 'components' ? `组件配置中心 · ${appTitle}`
    : viewRoute.kind === 'jobs' ? `任务进度 · ${appTitle}`
    : viewRoute.kind === 'library' ? `所有媒体 · ${appTitle}`
    : `${project?.title.trim() || '未命名创意'} · 创作 Agent · ${appTitle}`;
  useUrlSync({ path: viewRoute ? routePath(viewRoute) : '', title: viewTitle, ready: !!componentLibrary || routeReady && workspaceVisible, paused: !!busy && !showLanding && !showGenerationTasks, onRoute: applyRoute });

  const L = useDict(LANDING);
  const profileDialogTheme = showLanding && !componentLibrary ? 'dark' : agentTheme.chatTheme === 'studio-white' ? 'light' : 'dark';
  const updateAccountBloub = useCallback((nextBloub: BloubAvatarConfig) => {
    setPendingBloub(nextBloub);
    writeStoredBloubConfig(nextBloub);
    const currentUser = auth.user;
    if (!currentUser) return;
    if (bloubSaveTimerRef.current !== null) {
      window.clearTimeout(bloubSaveTimerRef.current);
    }
    const seq = ++bloubSaveSeqRef.current;
    bloubSaveTimerRef.current = window.setTimeout(() => {
      bloubSaveTimerRef.current = null;
      void saveUserProfile(currentUser, authDisplayName(currentUser), { kind: 'bloub', bloub: nextBloub })
        .then(updated => {
          setAuth(current => current.user?.id === updated.id ? { ...current, user: updated, session: current.session ? { ...current.session, user: updated } : null } : current);
          if (bloubSaveSeqRef.current === seq) setPendingBloub(null);
        })
        .catch(() => {
          // Keep the local optimistic Bloub selection active even if remote profile sync fails.
        });
    }, 320);
  }, [auth.user]);
  const shuffleAccountBloub = async () => {
    if (!auth.user || shufflingBloub || auth.busy) return;
    setShufflingBloub(true);
    try {
      const nextBloub = {
        shape: SHAPES[Math.floor(Math.random() * SHAPES.length)]!.id,
        color: COLORS[Math.floor(Math.random() * COLORS.length)]!.id,
        expression: EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)]!.id,
      };
      setPendingBloub(nextBloub);
      const updated = await saveUserProfile(auth.user, authDisplayName(auth.user), { kind: 'bloub', bloub: nextBloub });
      setAuth(current => current.user?.id === updated.id ? { ...current, user: updated, session: current.session ? { ...current.session, user: updated } : null } : current);
      setPendingBloub(null);
      setNotice('已为你更换新的 Bloub 头像');
    } catch (err) {
      setPendingBloub(null);
      setError(err instanceof Error ? err.message : '更换头像失败，请稍后重试。');
    } finally {
      setShufflingBloub(false);
    }
  };
  const profileDialog = profileWelcomeOpen && auth.user ? <WelcomeProfileDialog key={auth.user.id} user={auth.user} avatarUrl={accountAvatar} firstRun={profileSetupPrompt && needsProfileSetup(auth.user)} theme={profileDialogTheme} onCancel={() => { setProfileEditing(false); setProfileSetupPrompt(false); }} onComplete={user => {
    setPendingBloub(null);
    setAuth(current => current.user?.id === user.id ? { ...current, user, session: current.session ? { ...current.session, user } : null } : current);
    setProfileEditing(false); setProfileSetupPrompt(false); setAuthOpen(false); setShowLanding(false);
  }} /> : null;
  const authDialog = <AuthDialog availability={authAvailability} googleBusy={googleBusy} onGoogleSignIn={() => { void signInWithGoogle(); }} resendSeconds={authResendSeconds} avatarUrl={accountAvatar} bloub={accountBloub} onEditProfile={() => { setAuthOpen(false); setProfileEditing(true); }} open={authOpen && !profileWelcomeOpen} onClose={() => { clearAgentEntry(); setAuthOpen(false); }} auth={auth} email={authEmailValue} code={authCode} stage={authStage} onEmailChange={setAuthEmailValue} onCodeChange={setAuthCode} onSendCode={() => { void sendAuthCode(); }} onVerifyCode={() => { void verifyAuthCode(); }} onBack={() => { setAuthStage('email'); setAuthCode(''); setAuth(current => ({ ...current, error: '', status: '' })); }} onSignOut={() => { void signOut(); }} />;
  if (publicAuthRequired && !auth.initialized) return <div className="boot-screen"><LoaderCircle className="spin" /><p>{L.boot.restoring}</p></div>;
  const landingVisible = !componentLibrary && (showLanding || (publicAuthRequired && !auth.session));
  if (landingVisible && landingMode === 'agent') return <>
    <Suspense fallback={<div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#fff', color: '#252722' }}><LoaderCircle className="spin" size={22} aria-label="正在打开 Agent 创作首页" /></div>}>
      <AgentLandingPage onStart={startAgentEntry} onAccount={openAuth} accountName={auth.user ? authDisplayName(auth.user) : undefined} busy={!!busy || pendingAgentPrompt !== null} error={error || bootError} />
    </Suspense>
    {profileDialog}
    {authDialog}
  </>;
  if (landingVisible) return <div className="landing-page landing-dark landing-prompt-page landing-vgpu-page">
    <LandingAnnouncement onEnter={() => enterWorkspace()} />
    <header className="landing-nav">
      <button className="landing-brand" onClick={() => setShowLanding(true)} aria-label={L.nav.home}><img className="landing-brand-logo" src={LANDING_BRAND_MARK} alt="" width={30} height={30} /><ScrollBrand /></button>
      <nav className="landing-links" aria-label={L.nav.aria}>
        <a href="#tools">Products</a>
        <a href="/research">Research</a>
        <a href="/lab">Lab</a>
        <a href="/research/article">Resources</a>
      </nav>
      <div className="landing-social">
        <LanguageSwitch />
        <AccountMenu variant="landing" theme="dark" user={auth.user} avatarUrl={accountAvatar} bloub={accountBloub} busy={auth.busy} shuffling={shufflingBloub} error={auth.error} signInLabel={L.nav.signIn} onOpenAuth={openAuth} onEditProfile={() => setProfileEditing(true)} onShuffleBloub={() => { void shuffleAccountBloub(); }} onSignOut={() => { void signOut(); }} />
      </div>
    </header>
    <LandingPromptHero onEnter={enterWorkspace} busy={!!busy || pendingAgentPrompt !== null} error={error || bootError} />
    <LandingHero headingLevel={2} authRequired={publicAuthRequired} onEnter={enterWorkspace} onStart={startAgentEntry} busy={!!busy || pendingAgentPrompt !== null} />
    <LandingSections onEnter={() => enterWorkspace()} />
    <LandingToc />
    <footer className="gf-footer"><nav><a href="#create">{L.footer.top}</a><button onClick={() => enterWorkspace()}>{L.footer.enter}</button></nav></footer>
    <LandingPlayground />
    <LandingPageEditor accountKey={auth.user?.id || ''} />
    {profileDialog}
    {authDialog}
  </div>;
  if (!componentLibrary && (!project || !workspaceVisible)) return <div className="boot-screen"><div className="brand-icon"><img src="/assets/brand/sail-mark-dark.svg" alt="" /></div><h1>AI Creative Lab</h1>{bootError ? <><p className="error-text">{bootError}</p><button className="btn" onClick={() => location.reload()}>重新连接</button></> : <><LoaderCircle className="spin" /><p>正在打开工作台…</p></>}{profileDialog}</div>;
  const disabled = !!busy || running;
  const parentProject = workspaceVisible ? projectGroups.find(group => group.id === project?.parentProjectId) : undefined;
  const returnCreativeId = componentLibrary?.creativeId || (workspaceVisible ? project?.id : undefined);
  const workspaceHref = returnCreativeId ? routePath({ kind: 'creative', id: returnCreativeId }) : '/agent';
  const sidebarAutoHideEligible = !componentLibrary && agentConversationVisible && rightWorkbenchVisible && !sidebarOpen;
  const sidebarAutoHide = sidebarAutoHideEligible && !sidebarPinned;
  const sidebarIsCollapsed = !componentLibrary && sidebarCollapsed && !sidebarOpen && !sidebarAutoHide;
  const pinSidebar = () => {
    cancelSidebarEdgeHide();
    setSidebarEdgeReveal(false);
    setSidebarOpen(false);
    setSidebarCollapsed(false);
    setSidebarPinned(true);
  };
  const unpinSidebar = () => {
    setSidebarOpen(false);
    setSidebarCollapsed(false);
    setSidebarPinned(false);
  };
  const editParentProject = (group: WorkspaceProject) => { setError(''); setOrganizationDialog({ kind: 'project-edit', parentId: group.id, title: group.title }); };
  const shellTheme = agentTheme.chatTheme;
  const studioWhiteShell = shellTheme === 'studio-white';
  const shellThemeClass = shellTheme && !studioWhiteShell ? 'agent-shell-surface intelligent-ui-surface' : '';
  const agentWorkflow = agentConversationVisible;
  const sharedAgentBackground = agentWorkflow && agentTheme.hasWorkspaceBackground;
  const chatBackground = sharedAgentBackground && agentTheme.usesBackground('chat');
  const isLaunchpadDark = agentConversationVisible && launchpadDark;
  return <div className={`app-shell ${componentLibrary ? 'component-library-page' : ''} ${agentWorkflow && (!studioWhiteShell || isLaunchpadDark) ? 'workflow-dark' : ''} ${isLaunchpadDark ? 'is-launchpad-dark' : ''} ${sidebarIsCollapsed ? 'sidebar-collapsed' : ''} ${sidebarAutoHide ? 'sidebar-auto-hide' : ''} ${sidebarAutoHide && sidebarEdgeReveal ? 'sidebar-edge-reveal' : ''}`} data-agent-theme={shellTheme} data-launchpad-dark={isLaunchpadDark ? 'on' : 'off'} data-agent-background={sharedAgentBackground ? 'on' : 'off'} style={sharedAgentBackground ? agentTheme.backgroundStyle : undefined}>
    {!componentLibrary && project && workspaceVisible && <>
    {(sharedAgentBackground || backgroundControlsOpen) && <div className="agent-global-background"><LandingBackground storageKey="sail-workspace-bg-v1" uiStorageKey="sail-workspace-bg-ui-v1" onBaseColorChange={agentTheme.setBackgroundBase} controlsOpen={backgroundControlsOpen} onControlsClose={closeBackgroundControls} backgroundEnabled={sharedAgentBackground} /></div>}
    {sidebarOpen && <button className="sidebar-scrim" aria-label="关闭导航" onClick={() => setSidebarOpen(false)} />}
    {sidebarAutoHide && <div className="sidebar-edge-hotzone" aria-hidden="true" title="悬停展开侧边栏，点击固定" onMouseEnter={revealEdgeSidebar} onMouseLeave={scheduleHideEdgeSidebar} onClick={pinSidebar} />}
    <aside id="workspace-sidebar" aria-label="工作区导航" data-seasonal-snow={seasonalSnow ? 'on' : 'off'} className={`sidebar ${shellTheme ? 'agent-shell-surface intelligent-ui-surface' : ''} ${sidebarOpen ? 'open' : ''}`} onMouseEnter={sidebarAutoHide ? revealEdgeSidebar : undefined} onMouseLeave={sidebarAutoHide ? scheduleHideEdgeSidebar : undefined} {...(shellTheme ? agentTheme.regionProps('sidebar', sharedAgentBackground) : undefined)}>
      {seasonalSnow && <SidebarSeasonalSnow />}
      <div className="sidebar-brand-row"><a className="brand" href="/" title="回到门户首页" aria-label="AI Creative Lab，回到门户首页" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setSidebarOpen(false);
        setLandingMode('home');
        setShowLanding(true);
        window.scrollTo(0, 0);
      }}><span className="sidebar-brand-mark"><OriginalSailMark /></span><strong className="sidebar-brand-name">AI Creative Lab</strong></a><div className="sidebar-brand-actions">{sidebarAutoHideEligible && (sidebarPinned ? <button type="button" className="icon-btn sidebar-pin-btn is-pinned" aria-pressed={true} aria-label="取消固定侧边栏" title="取消固定（工作台展开时自动隐藏）" onClick={unpinSidebar}><Pin size={14} strokeWidth={1.9} aria-hidden="true" /></button> : <button type="button" className="sidebar-pin-btn" aria-pressed={false} aria-label="固定侧边栏" title="固定侧边栏（工作台展开时不自动隐藏）" onClick={pinSidebar}><Pin size={13} strokeWidth={1.85} aria-hidden="true" /><span>固定</span></button>)}{!sidebarAutoHide && <button type="button" className="icon-btn sidebar-toggle sidebar-collapse-toggle" aria-label={sidebarIsCollapsed ? '展开侧边栏' : '收起侧边栏'} title={sidebarIsCollapsed ? '展开侧边栏' : '收起侧边栏'} aria-expanded={!sidebarIsCollapsed} aria-controls="workspace-sidebar" onClick={() => { setSidebarOpen(false); setSidebarCollapsed(!sidebarIsCollapsed); }}><SidebarToggleIcon expanded={!sidebarIsCollapsed} /></button>}</div></div>
      <button type="button" className="sidebar-new-session" aria-label="新建会话" title="一键新建空白会话" disabled={!!busy} onClick={() => void quickNewSession()}><Plus size={15} strokeWidth={1.75} aria-hidden="true" /><span>新建会话</span></button>
      <nav className="sidebar-primary-nav" aria-label="主导航">
        <button type="button" className={`nav-item sidebar-media-button ${showMediaLibrary ? 'active' : ''}`} aria-label="所有媒体" title="所有媒体" aria-pressed={showMediaLibrary} disabled={!!busy} onClick={() => { setShowGenerationTasks(false); setShowLangfuseDev(false); setShowMediaLibrary(true); setSidebarOpen(false); }}><Images size={15} strokeWidth={1.5} aria-hidden="true" /><span>所有媒体</span></button>
        <button type="button" className={`nav-item sidebar-library-button ${assetLibraryOpen ? 'active' : ''}`} disabled={disabled} onClick={publicAuthRequired && !auth.session ? openAuth : () => openAssetLibrary()} title="素材库" aria-label="素材库"><Layers size={15} strokeWidth={1.5} aria-hidden="true" /><span>素材库</span></button>
        <button type="button" className={`nav-item sidebar-generation-button ${showGenerationTasks ? 'active' : ''}`} aria-label="任务进度" title="任务进度" aria-pressed={showGenerationTasks} onClick={openGenerationTasks}><ActivityIcon size={15} strokeWidth={1.5} aria-hidden="true" /><span>任务进度</span></button>
        <button type="button" className={`nav-item sidebar-langfuse-button ${showLangfuseDev ? 'active' : ''}`} aria-label="Langfuse 开发者监控" title="Langfuse 开发者监控" aria-pressed={showLangfuseDev} onClick={openLangfuseDev}><SquareTerminal size={15} strokeWidth={1.5} aria-hidden="true" /><span>Langfuse 后台</span></button>
        <a href="/research" className="nav-item sidebar-research-button" title="Research" aria-label="Research"><BookOpen size={15} strokeWidth={1.5} aria-hidden="true" /><span>Research</span></a>
      </nav>
      <ProjectNavigation collapsed={sidebarIsCollapsed} onExpand={() => { setSidebarCollapsed(false); }} onSearch={() => setSearchPaletteOpen(true)} groups={projectGroups} creatives={projects} currentId={showGenerationTasks || showLangfuseDev ? '' : project.id} currentParentId={project.parentProjectId} busy={!!busy} running={running} showArchived={showArchived} onShowArchived={setShowArchived}
        agentActivities={agentActivity.activities} unreadIds={agentActivity.unreadIds}
        onNewProject={() => { setError(''); setOrganizationDialog({ kind: 'project-new', parentId: '', title: '' }); }} onRenameProject={editParentProject} onNewCreative={openNewCreative} onSelect={switchProject} onArchive={setProjectArchived} />
      {agentConversationVisible && project && taskAssetSummary?.projectId === project.id && (
        <button type="button" className={`sidebar-config sidebar-task-assets-btn${taskAssetsProjectId === project.id ? ' active' : ''}`} title="当前任务素材" aria-label="当前任务素材" aria-expanded={taskAssetsProjectId === project.id} aria-controls="iua-task-assets" onClick={() => setTaskAssetsProjectId(current => current === project.id ? null : project.id)}><Package size={15} strokeWidth={1.5} aria-hidden="true" /><span>当前任务素材</span><small className="sidebar-utility-count">{taskAssetSummary.count}</small></button>
      )}
      <div className="sidebar-footer-row">
        <button type="button" className={`sidebar-settings-btn${settingsTab !== null ? ' active' : ''}`} title="设置" aria-label="设置" onClick={() => openConfiguration('general')}><Settings size={15} strokeWidth={1.6} aria-hidden="true" /><span>设置</span></button>
        <div className="sidebar-account-row">
          <AccountMenu variant="workspace" theme={studioWhiteShell && !isLaunchpadDark ? 'light' : 'dark'} user={auth.user} avatarUrl={accountAvatar} bloub={accountBloub} busy={auth.busy} shuffling={shufflingBloub} error={auth.error} signInLabel="登录" onOpenAuth={openAuth} onEditProfile={() => setProfileEditing(true)} onShuffleBloub={() => { void shuffleAccountBloub(); }} onOpenConfig={() => openConfiguration('models')} onSignOut={() => { void signOut(); }} />
        </div>
      </div>
    </aside>
    {searchPaletteOpen && <WorkspaceSearchPalette creatives={projects} groups={projectGroups} busy={!!busy} onChoose={id => { setShowArchived(false); void switchProject(id); }} onCreateCreative={openNewCreative} onCreateProject={() => { setError(''); setOrganizationDialog({ kind: 'project-new', parentId: '', title: '' }); }} onClose={() => setSearchPaletteOpen(false)} />}
    </>}
    <div className="main-shell">
      {!componentLibrary && <button className="icon-btn sidebar-toggle mobile-menu mobile-menu-fab" aria-label={sidebarOpen ? '关闭导航' : '打开导航'} title={sidebarOpen ? '关闭导航' : '打开导航'} aria-expanded={sidebarOpen} aria-controls="workspace-sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}><SidebarToggleIcon expanded={sidebarOpen} /></button>}
      {componentLibrary && <header className={`topbar ${chatBackground ? 'agent-shell-surface intelligent-ui-surface' : shellThemeClass}`} data-theme={shellTheme} data-region-background={chatBackground ? 'on' : undefined} style={chatBackground ? agentTheme.backgroundStyle : undefined}><div className="topbar-leading">
        <div className="breadcrumbs">
          <FolderOpen size={16} /><span>{defaultWorkspace.title}</span><ChevronRight size={14} />
          {workspaceVisible && project && project.id === returnCreativeId && <>
            {parentProject && <><span>{parentProject.title}</span><ChevronRight size={14} /></>}
            <a className="breadcrumb-project" href={workspaceHref} onClick={returnFromComponentLibrary}>{project.title}</a><ChevronRight size={14} />
          </>}
          <span className="breadcrumb-current">组件配置中心</span>
        </div></div><div className="topbar-actions">
        <AccountMenu variant="workspace" theme={studioWhiteShell ? 'light' : 'dark'} user={auth.user} avatarUrl={accountAvatar} bloub={accountBloub} busy={auth.busy} shuffling={shufflingBloub} error={auth.error} signInLabel="登录" onOpenAuth={openAuth} onEditProfile={() => setProfileEditing(true)} onShuffleBloub={() => { void shuffleAccountBloub(); }} onOpenConfig={() => openConfiguration('models')} onSignOut={() => { void signOut(); }} />
      </div></header>}
      {componentLibrary && <div className="component-library-scroll"><Suspense fallback={<div role="status">正在打开组件配置中心…</div>}>
        <ComponentStudio workspaceHref={workspaceHref} />
      </Suspense></div>}
      <Activity mode={componentLibrary ? 'hidden' : 'visible'}>
      {project && workspaceVisible && <main className={showLangfuseDev || showGenerationTasks ? 'generation-workspace-main' : showMediaLibrary ? 'media-workspace-main' : 'canvas-workspace-main'}>
        {showLangfuseDev ? <Suspense fallback={<div className="lf-empty">正在加载开发者监控后台…</div>}><LangfuseDevConsole onBack={() => setShowLangfuseDev(false)} /></Suspense> : showGenerationTasks ? <GenerationTasks theme={shellTheme} busy={!!busy} onOpenCreative={id => { void switchProject(id); }} /> : showMediaLibrary ? <MediaLibraryPage user={auth.user} onSelect={item => openAssetLibrary(item)} onSignIn={openAuth} /> : <>
        {project.archivedAt && <div className="banner sample"><Archive size={16} /><span>此创意已归档，素材和制作结果仍保存在本机。</span><button disabled={!!busy || running} onClick={() => setProjectArchived(project.id, false)}>恢复到所属工作空间 <ArchiveRestore size={14} /></button></div>}
        {error && <div className="banner error" role="alert"><Info size={16} /><span>{error}</span><button aria-label="关闭错误提示" onClick={() => setError('')}><X size={16} /></button></div>}
        <div className="unified-workspace">
          <div className="agent-canvas-shell"><Suspense fallback={<div className="agent-chat" aria-label="加载创作 Agent" />}><IntelligentUIAgentWorkspace key={project.id} theme={agentTheme} workspaceBackgroundAvailable={sharedAgentBackground} project={project} disabled={disabled} steerDisabled={!!busy} onProjectUpdate={adoptAgentUpdate} onActivity={agentActivity.receiveActivity} liveAgent={updates?.agent} cachedAgent={sessionCacheRef.current.get(project.id)?.agent} canvasStatus={status} connected={updates?.connected} historyError={updates?.historyError} taskAssetsOpen={taskAssetsProjectId === project.id} onOpenTaskAssets={() => setTaskAssetsProjectId(project.id)} onCloseTaskAssets={closeTaskAssets} onTaskAssetCountChange={receiveTaskAssetCount} entryDraft={agentEntryDraft} onEntryDraftConsumed={consumeAgentEntryDraft} bloubConfig={accountBloub} onBloubChange={updateAccountBloub} onOpenLangfuseDev={openLangfuseDev} onOpenAssetLibrary={() => openAssetLibrary()} onFirstMessageSent={autoTitleProject} onLaunchpadChange={setLaunchpadDark} onRightWorkbenchChange={setRightWorkbenchVisible} /></Suspense></div>
        </div>
        </>}
      </main>}
      </Activity>
    </div>
    {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
    {busy && <div className="busy-indicator" role="status"><LoaderCircle className="spin" size={14} />{busy}</div>}
    {organizationDialog && <OrganizationForm key={`${organizationDialog.kind}:${organizationDialog.parentId}`} dialog={organizationDialog} groups={projectGroups} busy={!!busy} error={error} onSubmit={submitOrganization} onClose={() => { if (!busy) { setError(''); setOrganizationDialog(null); } }} />}
    <WorkspaceSettingsDialog
      open={settingsTab !== null}
      initialTab={settingsTab ?? 'general'}
      uiTheme={studioWhiteShell && !isLaunchpadDark ? 'light' : 'dark'}
      user={auth.user}
      avatarUrl={accountAvatar}
      bloub={accountBloub}
      agentTheme={agentTheme}
      backgroundControlsOpen={backgroundControlsOpen}
      status={status}
      busy={!!busy}
      onClose={() => setSettingsTab(null)}
      onOpenBackgroundControls={() => { setBackgroundControlsOpen(true); setSidebarOpen(false); }}
      onEditProfile={() => setProfileEditing(true)}
      onSaveConcurrency={next => {
        void perform('正在保存并行配置', async () => {
          await api('/api/settings/concurrency', { method: 'POST', body: JSON.stringify(next) });
          setStatus(await api<Status>('/api/status'));
          setNotice('并行生成配置已保存，立即生效');
        });
      }}
      onSaveModels={(payload: ModelConnectionPayload) => {
        void perform('正在配置', async () => {
          if (payload.imageApiKey.trim() || payload.imageModel || payload.imageBaseUrl.trim()) {
            await api('/api/settings/image-generation', {
              method: 'POST',
              body: JSON.stringify({
                ...(payload.imageApiKey.trim() ? { apiKey: payload.imageApiKey } : {}),
                ...(payload.imageBaseUrl.trim() ? { baseUrl: payload.imageBaseUrl } : {}),
                model: payload.imageModel || status.imageGeneration?.model || DEFAULT_IMAGE_MODEL,
              }),
            });
          }
          if (payload.minimaxApiKey.trim() || payload.minimaxBaseUrl.trim()) {
            await api('/api/settings/minimax', {
              method: 'POST',
              body: JSON.stringify({
                ...(payload.minimaxApiKey.trim() ? { apiKey: payload.minimaxApiKey } : {}),
                ...(payload.minimaxBaseUrl.trim() ? { baseUrl: payload.minimaxBaseUrl } : {}),
              }),
            });
          }
          if (payload.omniApiKey.trim()) {
            await api('/api/settings/omni', { method: 'POST', body: JSON.stringify({ apiKey: payload.omniApiKey }) });
          }
          if (payload.storageKey.trim()) {
            await api('/api/settings/keyframe-storage', {
              method: 'POST',
              body: JSON.stringify({
                url: payload.storageUrl || status.keyframeStorage?.url,
                apiKey: payload.storageKey,
                bucket: payload.storageBucket || status.keyframeStorage?.bucket || 'sop-keyframes',
              }),
            });
          }
          setStatus(await api<Status>('/api/status'));
          setSettingsTab(null);
          setNotice('模型连接已配置');
        });
      }}
    />
    <AssetLibrary open={assetLibraryOpen} user={auth.user} project={workspaceVisible ? project : null} workspaceProject={parentProject} target="all" initialSelection={initialMedia} onClose={() => { setAssetLibraryOpen(false); }} onReference={referenceMedia} onSignIn={() => { setAssetLibraryOpen(false); openAuth(); }} />
    {profileDialog}
    {authDialog}
  </div>;
}
