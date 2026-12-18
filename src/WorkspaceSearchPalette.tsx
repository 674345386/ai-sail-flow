import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Archive, ChevronRight, Folder, FolderPlus, MessageSquare, Plus, Search, X } from 'lucide-react';
import type { ProjectSummary, WorkspaceProject } from '../shared/domain';
import { agentActivityTime } from '../shared/agent-activity';
import { searchItems, searchTerms, SearchText, useSearchNavigation } from './workspace-search';

type Props = {
  creatives: ProjectSummary[];
  groups: WorkspaceProject[];
  initialQuery: string;
  initialArchived: boolean;
  currentId: string;
  theme: string;
  busy: boolean;
  onChoose: (item: ProjectSummary) => void;
  onCreateCreative: (parentId?: string) => void;
  onCreateProject: () => void;
  onClose: () => void;
};

const tabs = { sessions: '会话', groups: '工作空间', archived: '已归档' };
type Tab = keyof typeof tabs;

export default function WorkspaceSearchPalette({
  creatives, groups, initialQuery, initialArchived, currentId, theme, busy, onChoose, onCreateCreative, onCreateProject, onClose,
}: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<Tab>(initialArchived ? 'archived' : 'sessions');
  const [scope, setScope] = useState<WorkspaceProject | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const names = useMemo(() => new Map(groups.map(group => [group.id, group.title])), [groups]);
  const terms = useMemo(() => searchTerms(query), [query]);
  const counts = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of creatives) {
      const id = item.parentProjectId;
      if (id && !item.archivedAt) totals.set(id, (totals.get(id) || 0) + 1);
    }
    return totals;
  }, [creatives]);
  const results = useMemo(() => {
    const sessions = searchItems(creatives.filter(item => !scope || item.parentProjectId === scope.id), terms, scope ? undefined : names);
    return {
      sessions: sessions.filter(item => !item.archivedAt),
      archived: sessions.filter(item => item.archivedAt),
      groups: searchItems(groups, terms),
    };
  }, [creatives, groups, names, scope, terms]);
  const items = results[tab];
  const choose = (index: number) => {
    const item = items[index];
    if (!item) return;
    if ('workspaceId' in item) {
      setScope(item);
      setTab('sessions');
      setQuery('');
      reset();
    } else if (!busy) {
      onClose();
      onChoose(item);
    }
  };
  const { inputRef, listRef, active, reset, onKeyDown, visibleCount, onScroll, onHover } = useSearchNavigation(items.length, choose);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    inputRef.current?.focus({ preventScroll: true });
    return () => el.close();
  }, [inputRef]);

  const placeholder = scope ? '搜索此工作空间的会话' : tab === 'groups' ? '搜索工作空间名称' : '搜索会话标题或工作空间';
  return <dialog className="workspace-search-backdrop intelligent-ui-surface" data-theme={theme} ref={dialog} aria-label="搜索工作空间与会话"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="workspace-search-palette">
      <div className="workspace-search-input">
        <Search size={18} aria-hidden="true" />
        <input ref={inputRef} value={query} placeholder={placeholder} aria-label={placeholder}
          aria-controls={listId} aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
          onChange={event => { setQuery(event.target.value); reset(); }} onKeyDown={onKeyDown} />
        {query && <button type="button" onClick={() => { setQuery(''); reset(); }} aria-label="清除搜索"><X size={15} /></button>}
        <button type="button" onClick={onClose} aria-label="关闭"><kbd>Esc</kbd></button>
      </div>
      <div className="workspace-search-tabs">
        {(Object.keys(tabs) as Tab[]).map(key => scope && key === 'groups' ? null :
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); reset(); }}>
            {tabs[key]}<span>{results[key].length}</span>
          </button>)}
        {scope && <button type="button" className="workspace-search-scope" aria-label="移除工作空间筛选" title={scope.title}
          onClick={() => { setScope(null); reset(); }}><Folder size={14} /><strong data-no-i18n="">{scope.title}</strong><X size={13} /></button>}
      </div>
      <div className="workspace-search-results" id={listId} ref={listRef} onScroll={onScroll}>
        {items.slice(0, visibleCount).map((item, index) => {
          const group = 'workspaceId' in item;
          const Icon = group ? Folder : item.archivedAt ? Archive : MessageSquare;
          return <button key={item.id} id={listId + '-' + index} type="button"
            className={`workspace-search-result${active === index ? ' is-active' : ''}`} title={item.title}
            disabled={!group && busy} onMouseMove={() => onHover(index)} onClick={() => choose(index)}>
            <Icon size={16} aria-hidden="true" />
            <span className="workspace-search-copy">
              <strong data-no-i18n=""><SearchText text={item.title} terms={terms} /></strong>
              {group ? <small>{counts.get(item.id) || 0} 个会话</small> :
                <small><SearchText text={names.get(item.parentProjectId || '') || '默认工作空间'} terms={terms} /></small>}
            </span>
            {group ? <ChevronRight size={15} aria-hidden="true" /> : <>
              {item.id === currentId && <small>当前</small>}
              <time dateTime={item.updatedAt} title={new Date(item.updatedAt).toLocaleString()}>{agentActivityTime(item.updatedAt)}</time>
            </>}
          </button>;
        })}
        {!items.length && <p className="workspace-search-empty" role="status">
          {terms.phrase ? '没有匹配结果，试试其他关键词' : tab === 'archived' ? '暂无已归档会话' : tab === 'groups' ? '暂无工作空间' : '暂无会话'}
        </p>}
      </div>
      <footer className="workspace-search-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>↵</kbd> 打开</span>
        <button type="button" disabled={busy} onClick={() => { onClose(); onCreateCreative(scope?.id); }}><Plus size={14} />新建会话</button>
        <button type="button" disabled={busy} onClick={() => { onClose(); onCreateProject(); }}><FolderPlus size={14} />新建工作空间</button>
      </footer>
    </section>
  </dialog>;
}
