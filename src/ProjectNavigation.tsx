import { pageRect, pageViewport } from './pageZoom';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ArchiveRestore, ArrowLeft, CircleAlert, CirclePause, Ellipsis, Folder, FolderOpen, FolderPlus, LoaderCircle, MessageSquare, Pencil, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { defaultProjectId, type ProjectSummary, type WorkspaceProject } from '../shared/domain';
import { agentActivityTime, type AgentActivities, type AgentActivity } from '../shared/agent-activity';
import { searchItems, searchTerms, SearchText, useSearchNavigation } from './workspace-search';
import { useLang } from './i18n';
import { translateUi } from './app-i18n';

const RECENT_LIMIT = 8;
const pinsKey = (projectId: string) => `sop-creative-pins:${projectId}`;

function readIds(key: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: string[]) {
  try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* storage unavailable */ }
}

function TaskBadge({ count, showZero = false }: { count: number; showZero?: boolean }) {
  if (!count && !showZero) return null;
  return <span className="creative-task-badge" title={`进行中任务：${count}`} aria-label={`进行中任务 ${count}`}>
    <MessageSquare size={12} aria-hidden="true" /><em>{count}</em>
  </span>;
}

function UnreadDot() {
  return <span className="creative-unread-dot" role="img" aria-label="已完成，有新结果待查看" title="已完成，有新结果待查看" />;
}

function WorkspaceFolderIcon({ open, current }: { open?: boolean; current: boolean }) {
  const Icon = open || current ? FolderOpen : Folder;
  return <Icon size={15} strokeWidth={1.5} aria-hidden="true" />;
}

function workspaceInitials(title: string) {
  const name = title.trim();
  const prefix = name.match(/^(?:\p{Script=Han}{1,2}|\d{1,2})/u);
  if (prefix) return prefix[0];
  const words = name.match(/[\p{L}\p{N}]+/gu);
  return words?.slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
}

function CreativeActivityStatus({ creative, activity, showTimestamp = true }: { creative: ProjectSummary; activity?: AgentActivity; showTimestamp?: boolean }) {
  if (activity?.status === 'running') return <span className="creative-agent-status" role="img" aria-label="Agent 正在执行" title="Agent 正在执行"><LoaderCircle size={13} className="spin creative-agent-spinner" aria-hidden="true" /></span>;
  if (activity?.status === 'failed') return <span className="creative-agent-status is-failed" role="img" aria-label="Agent 执行失败" title="执行失败，打开会话查看详情"><CircleAlert size={13} aria-hidden="true" /></span>;
  if (activity?.status === 'interrupted') return <span className="creative-agent-status" role="img" aria-label="Agent 已停止" title="Agent 已停止"><CirclePause size={13} aria-hidden="true" /></span>;
  if (!showTimestamp) return null;
  const updatedAt = activity?.updatedAt && activity.updatedAt > creative.updatedAt ? activity.updatedAt : creative.updatedAt;
  return <time className="creative-agent-status" dateTime={updatedAt} title={new Date(updatedAt).toLocaleString()}>{agentActivityTime(updatedAt)}</time>;
}

function SidebarTooltipButton({
  label, ariaLabel, shortcut, placement = 'top', className, disabled, current, onClick, children,
}: {
  label: string; ariaLabel?: string; shortcut?: string[]; placement?: 'top' | 'right';
  className: string; disabled?: boolean; current?: boolean; onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void; children: ReactNode;
}) {
  const tooltipId = useId();
  const [coords, setCoords] = useState<CSSProperties | null>(null);
  const showTooltip = (button: HTMLButtonElement) => {
    const rect = pageRect(button);
    const viewport = pageViewport();
    if (placement === 'right') {
      setCoords({ top: Math.round(rect.top + rect.height / 2), left: Math.round(rect.right + 10), transform: 'translateY(-50%)' });
      return;
    }
    const placeAbove = rect.top >= 44;
    const centerX = Math.round(rect.left + rect.width / 2);
    const clampedLeft = Math.max(56, Math.min(centerX, viewport.width - 56));
    setCoords(placeAbove
      ? { bottom: Math.round(viewport.height - rect.top + 8), left: clampedLeft, transform: 'translateX(-50%)' }
      : { top: Math.round(rect.bottom + 8), left: clampedLeft, transform: 'translateX(-50%)' });
  };
  useEffect(() => {
    if (!coords) return;
    const hide = () => setCoords(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); };
  }, [coords]);
  return <>
    <button type="button" className={className} aria-label={ariaLabel || label} aria-current={current || undefined}
      aria-describedby={coords ? tooltipId : undefined} disabled={disabled}
      onMouseEnter={event => showTooltip(event.currentTarget)} onMouseLeave={() => setCoords(null)}
      onFocus={event => showTooltip(event.currentTarget)} onBlur={() => setCoords(null)}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setCoords(null); } }}
      onClick={event => { setCoords(null); onClick(event); }}>{children}</button>
    {coords && createPortal(<div id={tooltipId} role="tooltip" className="sidebar-action-tooltip" style={coords}>
      <span>{label}</span>
      {shortcut && <span className="sidebar-action-tooltip-shortcut" aria-hidden="true">{shortcut.map(key => <kbd key={key}>{key}</kbd>)}</span>}
    </div>, document.body)}
  </>;
}

function CreativeRow({
  creative, selected, busy, running, showArchived, badge, pinned, onSelect, onArchive, onTogglePin, agentMode = false, activity, unread = false,
}: {
  creative: ProjectSummary; selected: boolean; busy: boolean; running: boolean; showArchived: boolean;
  badge: number; pinned?: boolean; onSelect: (id: string) => void; onArchive: (id: string, archived: boolean) => void;
  onTogglePin?: (id: string) => void;
  agentMode?: boolean; activity?: AgentActivity; unread?: boolean;
}) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const rafRef = useRef<number | null>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [marquee, setMarquee] = useState<{ distance: number; duration: number } | null>(null);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text) return;
    const check = () => {
      setOverflowing(text.scrollWidth > viewport.clientWidth + 1);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [creative.title]);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const startMarquee = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const viewport = viewportRef.current;
      const text = textRef.current;
      if (!viewport || !text) return;
      const overflow = text.scrollWidth - viewport.clientWidth;
      if (overflow > 2) {
        const distance = Math.ceil(overflow + 10);
        setMarquee({ distance, duration: Math.max(2.6, Math.min(12, distance / 34)) });
      } else {
        setMarquee(null);
      }
    });
  };

  const stopMarquee = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setMarquee(null);
  };

  const updatedAt = activity?.updatedAt && activity.updatedAt > creative.updatedAt ? activity.updatedAt : creative.updatedAt;
  const rowTitle = `${creative.title} · ${agentActivityTime(updatedAt)}`;

  return <div
    className={`project-row ${selected ? 'selected' : ''}${pinned ? ' is-pinned' : ''}${marquee ? ' is-marquee' : ''}`}
    onMouseEnter={startMarquee}
    onMouseLeave={stopMarquee}
    onFocus={startMarquee}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) stopMarquee(); }}
  >
    <button className={`project-link ${selected ? 'selected' : ''}`} aria-current={selected ? 'page' : undefined} onClick={() => onSelect(creative.id)} title={rowTitle}>
      <span
        ref={viewportRef}
        className={`project-link-title${overflowing ? ' is-overflowing' : ''}${marquee ? ' is-marquee' : ''}`}
      >
        <span
          ref={textRef}
          className="project-link-title-track"
          style={marquee ? ({ '--marquee-distance': `-${marquee.distance}px`, '--marquee-duration': `${marquee.duration}s` } as CSSProperties) : undefined}
        >
          {creative.title}
        </span>
      </span>
      {creative.isDemo && <small className="project-demo-tag">示例</small>}
      {unread && <UnreadDot />}
      {agentMode ? <CreativeActivityStatus creative={creative} activity={activity} showTimestamp={false} /> : <TaskBadge count={badge} />}
    </button>
    <span className="project-row-actions">
      {onTogglePin && <button
        type="button"
        className={`project-pin-action${pinned ? ' is-on' : ''}`}
        aria-label={pinned ? `取消固定：${creative.title}` : `固定到侧栏：${creative.title}`}
        title={pinned ? '取消固定' : '固定到侧栏'}
        aria-pressed={!!pinned}
        disabled={busy}
        onClick={event => { event.stopPropagation(); onTogglePin(creative.id); }}
      ><Pin size={13} strokeWidth={1.6} /></button>}
      <button
        className="project-archive-action"
        aria-label={`${showArchived ? '恢复' : '归档'}创意：${creative.title}`}
        title={showArchived ? '恢复创意' : '归档创意'}
        disabled={busy || activity?.status === 'running' || (selected && running)}
        onClick={() => onArchive(creative.id, !showArchived)}
      >{showArchived ? <ArchiveRestore size={13.5} strokeWidth={1.6} /> : <Archive size={13.5} strokeWidth={1.6} />}</button>
    </span>
  </div>;
}

function MorePopover({
  group, creatives, pinnedIds, currentId, busy, onSelect, onTogglePin, onViewAll, onSearch, onClose, anchorRef, agentActivities, unreadIds,
}: {
  group: WorkspaceProject; creatives: ProjectSummary[]; pinnedIds: Set<string>; currentId: string; busy: boolean;
  onSelect: (id: string) => void; onTogglePin: (id: string) => void; onViewAll: () => void; onClose: () => void;
  onSearch: (query: string) => void;
  anchorRef: RefObject<HTMLButtonElement | null>;
  agentActivities?: AgentActivities; unreadIds?: Set<string>;
}) {
  const [query, setQuery] = useState('');
  const terms = useMemo(() => searchTerms(query), [query]);
  const filtered = useMemo(() => searchItems(creatives, terms), [creatives, terms]);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const choose = (index: number) => {
    if (busy || !filtered[index]) return;
    onClose();
    onSelect(filtered[index].id);
  };
  const { inputRef, listRef, active, reset, onKeyDown, visibleCount, onScroll, onHover } = useSearchNavigation(filtered.length, choose);
  const changeQuery = (value: string) => { setQuery(value); reset(); };
  const searchAll = () => { onClose(); onSearch(query); };

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!panel || !anchor) return;
    // Use the top layer to escape transformed/scrollable sidebar ancestors.
    // Measure and focus before first paint, including when the trigger is near the bottom.
    panel.showPopover();
    const place = () => {
      const rect = pageRect(anchor);
      const viewport = pageViewport();
      const edge = 12;
      const left = Math.min(rect.right + 10, viewport.width - panel.offsetWidth - edge);
      const top = Math.min(rect.top, viewport.height - panel.offsetHeight - edge);
      panel.style.left = Math.max(edge, left) + 'px';
      panel.style.top = Math.max(edge, top) + 'px';
    };
    place();
    inputRef.current?.focus({ preventScroll: true });
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(anchor)) place();
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      panel.hidePopover();
    };
  }, [anchorRef, inputRef]);

  useEffect(() => {
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !anchorRef.current?.contains(target)) onClose();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [anchorRef, onClose]);

  return <div className="sidebar-more-popover" popover="manual" ref={panelRef} role="dialog" aria-label={group.title}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        anchorRef.current?.focus({ preventScroll: true });
        onClose();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
        searchAll();
      }
    }}>
    <div className="sidebar-more-heading">
      <FolderOpen size={15} aria-hidden="true" />
      <strong data-no-i18n="" title={group.title}>{group.title}</strong>
      <span role="status">{filtered.length} / {creatives.length}</span>
      <button type="button" onClick={onClose} aria-label="关闭"><X size={15} /></button>
    </div>
    <div className="sidebar-more-toolbar">
      <div className="sidebar-more-search">
        <Search size={15} aria-hidden="true" />
        <input ref={inputRef} value={query} onChange={event => changeQuery(event.target.value)} onKeyDown={onKeyDown}
          placeholder="搜索此工作空间的会话" aria-label="搜索此工作空间的会话" aria-controls={listId}
          aria-activedescendant={active >= 0 ? listId + '-' + active : undefined} />
        {query && <button type="button" onClick={() => changeQuery('')} aria-label="清除搜索"><X size={14} /></button>}
      </div>
    </div>
    <div className="sidebar-more-list" ref={listRef} onScroll={onScroll} id={listId}>
      {filtered.slice(0, visibleCount).map((creative, index) => {
        const pinned = pinnedIds.has(creative.id);
        return <div key={creative.id} onMouseMove={() => onHover(index)} className={`sidebar-more-row${index === active ? ' is-active' : ''}`}>
          <button type="button" id={listId + '-' + index} className="sidebar-more-link" disabled={busy}
            aria-current={creative.id === currentId ? 'page' : undefined} onClick={() => choose(index)} title={creative.title}>
            <MessageSquare size={15} aria-hidden="true" />
            {unreadIds?.has(creative.id) && <UnreadDot />}
            <span className="sidebar-more-link-title" data-no-i18n=""><SearchText text={creative.title} terms={terms} /></span>
            {creative.id === currentId && <small>当前</small>}
            {agentActivities ? <CreativeActivityStatus creative={creative} activity={agentActivities[creative.id]} /> : <TaskBadge count={creative.inProgressCount || 0} />}
          </button>
          <button type="button" className={`project-pin-action${pinned ? ' is-on' : ''} is-visible`}
            aria-label={pinned ? `取消固定：${creative.title}` : `固定到侧栏：${creative.title}`}
            title={pinned ? '取消固定' : '固定到侧栏'} aria-pressed={pinned} disabled={busy}
            onClick={() => onTogglePin(creative.id)}><Pin size={13} /></button>
        </div>;
      })}
      {!filtered.length && <p className="sidebar-more-empty">此工作空间中没有匹配的会话</p>}
    </div>
    <div className="sidebar-more-footer">
      <button type="button" onClick={searchAll}><Search size={13} />搜索全部工作空间</button>
      {!terms.phrase && <button type="button" onClick={onViewAll}>在侧栏展开全部</button>}
    </div>
  </div>;
}

function WorkspaceProjectActions({ group, busy, onRename, onDelete }: {
  group: WorkspaceProject;
  busy: boolean;
  onRename: (group: WorkspaceProject) => void;
  onDelete: (group: WorkspaceProject) => void;
}) {
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => menuRef.current?.hidePopover();
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  const placeMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const menu = menuRef.current;
    const row = event.currentTarget.parentElement;
    if (!menu || !row) return;
    const rect = pageRect(row);
    const viewport = pageViewport();
    const edge = 8;
    const width = Math.min(176, viewport.width - edge * 2);
    const maxLeft = viewport.width - width - edge;
    const fitsRight = rect.right + 6 <= maxLeft;
    const left = fitsRight ? rect.right + 6 : Math.min(maxLeft, rect.right - width);
    const top = fitsRight ? rect.top : rect.bottom + 4;
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(edge, left)}px`;
    menu.style.top = `${Math.max(edge, Math.min(top, viewport.height - 84))}px`;
  };

  const choose = (action: (group: WorkspaceProject) => void) => {
    menuRef.current?.hidePopover();
    action(group);
  };

  return <>
    <button type="button" className="project-tree-action" title="工作空间操作" aria-label={`工作空间操作：${group.title}`} aria-expanded={open} popoverTarget={menuId} disabled={busy} onClick={placeMenu}>
      <Ellipsis size={14} strokeWidth={1.7} aria-hidden="true" />
    </button>
    <div id={menuId} ref={menuRef} className="workspace-project-menu" popover="auto" role="group" aria-label={`${group.title}的操作`} onToggle={event => setOpen(event.newState === 'open')}>
      <button type="button" disabled={busy} autoFocus onClick={() => choose(onRename)}><Pencil size={14} aria-hidden="true" />重命名</button>
      {group.id !== defaultProjectId && <button type="button" className="workspace-project-menu-delete" disabled={busy} onClick={() => choose(onDelete)}><Trash2 size={14} aria-hidden="true" />删除工作空间</button>}
    </div>
  </>;
}

export default function ProjectNavigation({ groups, creatives, currentId, currentParentId, busy, running, showArchived, onShowArchived, onNewProject, onRenameProject, onDeleteProject, onNewCreative, onSelect, onArchive, onSearch, collapsed = false, onExpand, agentActivities, unreadIds }: {
  groups: WorkspaceProject[]; creatives: ProjectSummary[]; currentId: string; currentParentId?: string; busy: boolean; running: boolean; showArchived: boolean;
  onShowArchived: (value: boolean) => void; onNewProject: () => void; onRenameProject: (group: WorkspaceProject) => void;
  onDeleteProject: (group: WorkspaceProject) => void;
  onNewCreative: (parentId: string) => void; onSelect: (id: string) => void; onArchive: (id: string, archived: boolean) => void;
  collapsed?: boolean; onExpand?: () => void;
  onSearch: (query?: string) => void;
  agentActivities?: AgentActivities; unreadIds?: Set<string>;
}) {
  const { lang } = useLang();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [viewAll, setViewAll] = useState<Record<string, boolean>>({});
  const [pinnedByProject, setPinnedByProject] = useState<Record<string, string[]>>({});
  const [moreOpenFor, setMoreOpenFor] = useState<string | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const createShortcut = (event: KeyboardEvent) => {
      if (busy || !currentParentId || event.defaultPrevented || event.repeat || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'n') return;
      if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) return;
      event.preventDefault();
      onNewCreative(currentParentId);
    };
    window.addEventListener('keydown', createShortcut);
    return () => window.removeEventListener('keydown', createShortcut);
  }, [busy, currentParentId, onNewCreative]);

  useEffect(() => { if (currentParentId) setExpanded(previous => ({ ...previous, [currentParentId]: true })); }, [currentId, currentParentId, showArchived]);

  useEffect(() => {
    if (!currentParentId || !currentId) return;
    setPinnedByProject(previous => previous[currentParentId] ? previous : { ...previous, [currentParentId]: readIds(pinsKey(currentParentId)) });
  }, [currentId, currentParentId]);

  const archivedCount = creatives.filter(creative => creative.archivedAt).length;

  const ensurePrefs = (projectId: string) => {
    setPinnedByProject(previous => previous[projectId] ? previous : { ...previous, [projectId]: readIds(pinsKey(projectId)) });
  };

  const togglePin = (projectId: string, creativeId: string) => {
    setPinnedByProject(previous => {
      const current = previous[projectId] || readIds(pinsKey(projectId));
      const next = current.includes(creativeId) ? current.filter(id => id !== creativeId) : [...current, creativeId];
      writeIds(pinsKey(projectId), next);
      return { ...previous, [projectId]: next };
    });
  };

  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

  if (collapsed) return <section className="sidebar-projects sidebar-workspaces sidebar-projects-compact" aria-label="工作空间与会话">
    <SidebarTooltipButton className="sidebar-rail-button" placement="right" label="搜索工作空间与会话" shortcut={[modifier, 'K']} onClick={() => onSearch()}><Search size={16} strokeWidth={1.5} aria-hidden="true" /></SidebarTooltipButton>
    <SidebarTooltipButton className="sidebar-rail-button" placement="right" label="新建工作空间" disabled={busy} onClick={onNewProject}><FolderPlus size={16} strokeWidth={1.5} aria-hidden="true" /></SidebarTooltipButton>
    <div className="sidebar-project-rail">{groups.filter(group => !showArchived || creatives.some(creative => creative.parentProjectId === group.id && creative.archivedAt)).map(group => {
      const current = group.id === currentParentId;
      const initials = workspaceInitials(lang === 'en' ? translateUi(group.title) ?? group.title : group.title);
      return <SidebarTooltipButton key={group.id} className="sidebar-rail-button" placement="right" label={group.title} ariaLabel={`打开工作空间：${group.title}`} current={current} onClick={() => {
        setExpanded(previous => ({ ...previous, [group.id]: true }));
        onExpand?.();
      }}>
        {initials ? <span className="sidebar-workspace-initials" aria-hidden="true" data-no-i18n>{initials}</span> : <WorkspaceFolderIcon current={current} />}
      </SidebarTooltipButton>;
    })}</div>
    <button type="button" className="sidebar-rail-button" aria-label={showArchived ? '返回全部会话' : `已归档会话：${archivedCount}`} title={showArchived ? '返回全部会话' : `已归档会话（${archivedCount}）`} aria-pressed={showArchived} onClick={() => { onShowArchived(!showArchived); onExpand?.(); }}>{showArchived ? <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> : <Archive size={16} strokeWidth={1.5} aria-hidden="true" />}</button>
  </section>;

  return <section className="sidebar-projects sidebar-workspaces" aria-label="工作空间与会话">
    <div className="nav-section-label recent-label sidebar-workspaces-heading"><span>工作空间</span><div className="sidebar-workspaces-actions"><SidebarTooltipButton className="icon-btn" label="搜索" ariaLabel="搜索工作空间与会话" shortcut={[modifier, 'K']} onClick={() => onSearch()}><Search size={14} strokeWidth={1.6} aria-hidden="true" /></SidebarTooltipButton><SidebarTooltipButton className="icon-btn" label="新建工作空间" onClick={onNewProject} disabled={busy}><Plus size={14} strokeWidth={1.7} aria-hidden="true" /></SidebarTooltipButton></div></div>
    <div className="project-list project-tree">{groups.map(group => {
      const children = creatives.filter(creative => creative.parentProjectId === group.id && (showArchived ? Boolean(creative.archivedAt) : !creative.archivedAt)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || a.id.localeCompare(b.id));
      if (showArchived && !children.length) return null;
      const open = expanded[group.id] ?? false;
      const isCurrentProject = group.id === currentParentId;
      const useCompact = !showArchived && !viewAll[group.id];
      const pinnedIds = pinnedByProject[group.id] || (isCurrentProject ? readIds(pinsKey(group.id)) : []);
      const pinnedSet = new Set(pinnedIds.filter(id => children.some(creative => creative.id === id)));
      const favorites = pinnedIds.map(id => children.find(creative => creative.id === id)).filter((item): item is ProjectSummary => !!item).slice(0, RECENT_LIMIT);
      const recent = children.filter(creative => !pinnedSet.has(creative.id)).slice(0, Math.max(0, RECENT_LIMIT - favorites.length));
      // Keep a search hit visible even when it predates the compact list.
      const selected = isCurrentProject && children.find(item => item.id === currentId);
      if (selected && !favorites.includes(selected) && !recent.includes(selected)) {
        if (recent.length) recent.pop();
        if (pinnedSet.has(selected.id)) favorites.push(selected);
        else recent.push(selected);
      }
      const visibleIds = new Set([...favorites, ...recent].map(item => item.id));
      const showMore = useCompact && children.length > visibleIds.size;

      return <div className="project-tree-group" key={group.id}>
        <div className={`project-tree-heading ${isCurrentProject ? 'current' : ''}`}>
          <button className="project-tree-folder" aria-current={isCurrentProject ? 'true' : undefined} aria-expanded={open} onClick={() => {
            ensurePrefs(group.id);
            setExpanded(previous => ({ ...previous, [group.id]: !open }));
            if (open) { setMoreOpenFor(null); setViewAll(previous => ({ ...previous, [group.id]: false })); }
          }} title={group.title}>
            <span className="project-tree-indicator"><WorkspaceFolderIcon open={open} current={isCurrentProject} /></span>
            <span>{group.title}</span>
          </button>
          <WorkspaceProjectActions group={group} busy={busy} onRename={onRenameProject} onDelete={onDeleteProject} />
          <SidebarTooltipButton className="project-tree-action project-tree-new-creative" label="新建会话" ariaLabel={`在${group.title}下新建会话`} disabled={busy} onClick={event => { event.stopPropagation(); onNewCreative(group.id); }}><Plus size={14} strokeWidth={1.85} aria-hidden="true" /></SidebarTooltipButton>
        </div>
        {open && <div className="project-tree-children">
          {useCompact ? <>
            {!!favorites.length && <div className="sidebar-creative-block" aria-label="已固定">
              <div className="sidebar-creative-label"><Pin size={12} aria-hidden="true" /><span>已固定</span></div>
              {favorites.map(creative => <CreativeRow
                key={creative.id}
                creative={creative}
                agentMode={!!agentActivities}
                activity={agentActivities?.[creative.id]}
                unread={unreadIds?.has(creative.id)}
                selected={creative.id === currentId}
                busy={busy}
                running={running}
                showArchived={showArchived}
                badge={creative.inProgressCount || 0}
                pinned
                onSelect={onSelect}
                onArchive={onArchive}
                onTogglePin={id => togglePin(group.id, id)}
              />)}
            </div>}
            <div className="sidebar-creative-block" aria-label="创意">
              {!!favorites.length && <div className="sidebar-creative-label"><span>创意</span></div>}
              {recent.map(creative => <CreativeRow
                key={creative.id}
                creative={creative}
                agentMode={!!agentActivities}
                activity={agentActivities?.[creative.id]}
                unread={unreadIds?.has(creative.id)}
                selected={creative.id === currentId}
                busy={busy}
                running={running}
                showArchived={showArchived}
                badge={creative.inProgressCount || 0}
                pinned={false}
                onSelect={onSelect}
                onArchive={onArchive}
                onTogglePin={id => togglePin(group.id, id)}
              />)}
              {!children.length && <button className="project-tree-empty" disabled={busy} onClick={() => onNewCreative(group.id)}><Plus size={13} />添加会话</button>}
            </div>
            {showMore && <div className="sidebar-more-wrap">
              <button
                ref={moreOpenFor === group.id ? moreButtonRef : undefined}
                type="button"
                className={`sidebar-more-button${moreOpenFor === group.id ? ' active' : ''}`}
                aria-expanded={moreOpenFor === group.id}
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => setMoreOpenFor(current => current === group.id ? null : group.id)}
              ><Ellipsis size={14} strokeWidth={1.6} aria-hidden="true" /><span>更多</span></button>
              {moreOpenFor === group.id && <MorePopover
                group={group}
                onSearch={onSearch}
                creatives={children}
                agentActivities={agentActivities}
                unreadIds={unreadIds}
                pinnedIds={pinnedSet}
                currentId={currentId}
                busy={busy}
                anchorRef={moreButtonRef}
                onSelect={onSelect}
                onTogglePin={id => togglePin(group.id, id)}
                onClose={() => setMoreOpenFor(null)}
                onViewAll={() => { setViewAll(previous => ({ ...previous, [group.id]: true })); setMoreOpenFor(null); }}
              />}
            </div>}
          </> : <>
            {children.map(creative => <CreativeRow
              key={creative.id}
              creative={creative}
              agentMode={!!agentActivities}
              activity={agentActivities?.[creative.id]}
              unread={unreadIds?.has(creative.id)}
              selected={creative.id === currentId}
              busy={busy}
              running={running}
              showArchived={showArchived}
              badge={creative.inProgressCount || 0}
              pinned={!showArchived && pinnedSet.has(creative.id)}
              onSelect={onSelect}
              onArchive={onArchive}
              onTogglePin={showArchived ? undefined : id => togglePin(group.id, id)}
            />)}
            {!children.length && <button className="project-tree-empty" disabled={busy} onClick={() => onNewCreative(group.id)}><Plus size={13} />添加会话</button>}
            {viewAll[group.id] && !showArchived && <button type="button" className="sidebar-compact-toggle" onClick={() => setViewAll(previous => ({ ...previous, [group.id]: false }))}>返回精简列表</button>}
          </>}
        </div>}
      </div>;
    })}{showArchived && !archivedCount && <p className="project-list-empty">暂无已归档创意</p>}</div>
    <button className={`archive-list-toggle ${showArchived ? 'active' : ''}`} aria-pressed={showArchived} onClick={() => onShowArchived(!showArchived)}>{showArchived ? <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" /> : <Archive size={15} strokeWidth={1.5} aria-hidden="true" />}<span>{showArchived ? '返回全部创意' : '已归档创意'}</span>{!showArchived && archivedCount > 0 && <small className="sidebar-archive-count">{archivedCount}</small>}</button>
  </section>;
}
