import type { RefObject } from 'react';
import { Check, X } from 'lucide-react';
import type { WorkspaceLayoutMode } from './useAgentWorkspaceSplit';

export const WORKSPACE_LAYOUT_STORAGE_KEY = 'sail-agent-workspace-layout-v1';

export function readStoredWorkspaceLayout(): WorkspaceLayoutMode {
  try {
    const saved = localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY);
    if (saved === 'chat-left' || saved === 'chat-right' || saved === 'chat-center') return saved;
  } catch { /* ignore */ }
  return 'chat-left';
}

export function writeStoredWorkspaceLayout(mode: WorkspaceLayoutMode) {
  try {
    localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, mode);
  } catch { /* ignore */ }
}

const LAYOUT_OPTIONS: {
  id: WorkspaceLayoutMode;
  title: string;
  subtitle: string;
  badge: string;
}[] = [
  {
    id: 'chat-left',
    title: '左对话 · 右工作台',
    subtitle: '经典双栏，左侧对话驱动右侧创作',
    badge: '默认',
  },
  {
    id: 'chat-right',
    title: '左工作台 · 右对话',
    subtitle: '工作台居中偏左，对话在右侧随行',
    badge: '右聊',
  },
  {
    id: 'chat-center',
    title: '居中对话 · 双翼工作台',
    subtitle: '对话居于中央，产物与主工作台分列两侧',
    badge: '三栏',
  },
];

function LayoutTriggerGlyph({ mode }: { mode: WorkspaceLayoutMode }) {
  if (mode === 'chat-right') {
    return (
      <svg className="iua-layout-btn-glyph" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
        <rect x="1.25" y="2.25" width="13.5" height="11.5" rx="2.25" stroke="currentColor" strokeWidth="1.25" />
        <rect x="9.5" y="3.75" width="3.75" height="8.5" rx="1" fill="currentColor" opacity="0.88" />
        <line x1="8.25" y1="2.5" x2="8.25" y2="13.5" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
      </svg>
    );
  }
  if (mode === 'chat-center') {
    return (
      <svg className="iua-layout-btn-glyph" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
        <rect x="1.25" y="2.25" width="13.5" height="11.5" rx="2.25" stroke="currentColor" strokeWidth="1.25" />
        <rect x="5.75" y="3.75" width="4.5" height="8.5" rx="1" fill="currentColor" opacity="0.88" />
        <line x1="4.75" y1="2.5" x2="4.75" y2="13.5" stroke="currentColor" strokeWidth="1" opacity="0.5" />
        <line x1="11.25" y1="2.5" x2="11.25" y2="13.5" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      </svg>
    );
  }
  return (
    <svg className="iua-layout-btn-glyph" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <rect x="1.25" y="2.25" width="13.5" height="11.5" rx="2.25" stroke="currentColor" strokeWidth="1.25" />
      <rect x="2.75" y="3.75" width="3.75" height="8.5" rx="1" fill="currentColor" opacity="0.88" />
      <line x1="7.75" y1="2.5" x2="7.75" y2="13.5" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
    </svg>
  );
}

function LayoutThumbnail({ mode }: { mode: WorkspaceLayoutMode }) {
  if (mode === 'chat-left') {
    return (
      <svg className="iua-layout-thumb-svg" viewBox="0 0 120 72" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="118" height="70" rx="8" className="iua-lt-frame" />
        {/* Left Chat pane (accented) */}
        <rect x="5" y="5" width="36" height="62" rx="5" className="iua-lt-chat" />
        <rect x="10" y="12" width="18" height="4" rx="2" className="iua-lt-chat-line-strong" />
        <rect x="15" y="20" width="21" height="5" rx="2.5" className="iua-lt-chat-bubble" />
        <rect x="10" y="29" width="24" height="4" rx="2" className="iua-lt-chat-line" />
        <rect x="10" y="36" width="18" height="4" rx="2" className="iua-lt-chat-line" />
        <rect x="9" y="54" width="28" height="8" rx="4" className="iua-lt-chat-input" />
        {/* Right Workbench pane */}
        <rect x="45" y="5" width="70" height="62" rx="5" className="iua-lt-workbench" />
        <rect x="50" y="10" width="14" height="4" rx="2" className="iua-lt-wb-tab-active" />
        <rect x="67" y="10" width="12" height="4" rx="2" className="iua-lt-wb-tab" />
        <rect x="82" y="10" width="12" height="4" rx="2" className="iua-lt-wb-tab" />
        <rect x="50" y="19" width="60" height="24" rx="4" className="iua-lt-wb-block" />
        <rect x="50" y="47" width="28" height="14" rx="3.5" className="iua-lt-wb-block-soft" />
        <rect x="82" y="47" width="28" height="14" rx="3.5" className="iua-lt-wb-block-soft" />
      </svg>
    );
  }
  if (mode === 'chat-right') {
    return (
      <svg className="iua-layout-thumb-svg" viewBox="0 0 120 72" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="118" height="70" rx="8" className="iua-lt-frame" />
        {/* Left Workbench pane */}
        <rect x="5" y="5" width="70" height="62" rx="5" className="iua-lt-workbench" />
        <rect x="10" y="10" width="14" height="4" rx="2" className="iua-lt-wb-tab-active" />
        <rect x="27" y="10" width="12" height="4" rx="2" className="iua-lt-wb-tab" />
        <rect x="42" y="10" width="12" height="4" rx="2" className="iua-lt-wb-tab" />
        <rect x="10" y="19" width="60" height="24" rx="4" className="iua-lt-wb-block" />
        <rect x="10" y="47" width="28" height="14" rx="3.5" className="iua-lt-wb-block-soft" />
        <rect x="42" y="47" width="28" height="14" rx="3.5" className="iua-lt-wb-block-soft" />
        {/* Right Chat pane (accented) */}
        <rect x="79" y="5" width="36" height="62" rx="5" className="iua-lt-chat" />
        <rect x="84" y="12" width="18" height="4" rx="2" className="iua-lt-chat-line-strong" />
        <rect x="89" y="20" width="21" height="5" rx="2.5" className="iua-lt-chat-bubble" />
        <rect x="84" y="29" width="24" height="4" rx="2" className="iua-lt-chat-line" />
        <rect x="84" y="36" width="18" height="4" rx="2" className="iua-lt-chat-line" />
        <rect x="83" y="54" width="28" height="8" rx="4" className="iua-lt-chat-input" />
      </svg>
    );
  }
  return (
    <svg className="iua-layout-thumb-svg" viewBox="0 0 120 72" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="118" height="70" rx="8" className="iua-lt-frame" />
      {/* Left Workbench wing */}
      <rect x="5" y="5" width="32" height="62" rx="5" className="iua-lt-workbench" />
      <rect x="9" y="10" width="14" height="3.5" rx="1.75" className="iua-lt-wb-tab-active" />
      <rect x="9" y="18" width="24" height="22" rx="3.5" className="iua-lt-wb-block" />
      <rect x="9" y="44" width="24" height="8" rx="2.5" className="iua-lt-wb-block-soft" />
      <rect x="9" y="55" width="17" height="6" rx="2.5" className="iua-lt-wb-block-soft" />
      {/* Center Chat pane (accented) */}
      <rect x="41" y="5" width="38" height="62" rx="5" className="iua-lt-chat" />
      <rect x="46" y="12" width="18" height="4" rx="2" className="iua-lt-chat-line-strong" />
      <rect x="52" y="20" width="22" height="5" rx="2.5" className="iua-lt-chat-bubble" />
      <rect x="46" y="29" width="26" height="4" rx="2" className="iua-lt-chat-line" />
      <rect x="46" y="36" width="20" height="4" rx="2" className="iua-lt-chat-line" />
      <rect x="45" y="54" width="30" height="8" rx="4" className="iua-lt-chat-input" />
      {/* Right Workbench wing */}
      <rect x="83" y="5" width="32" height="62" rx="5" className="iua-lt-workbench" />
      <rect x="87" y="10" width="14" height="3.5" rx="1.75" className="iua-lt-wb-tab-active" />
      <rect x="87" y="18" width="24" height="18" rx="3.5" className="iua-lt-wb-block" />
      <rect x="87" y="40" width="24" height="21" rx="3.5" className="iua-lt-wb-block-soft" />
    </svg>
  );
}

export function WorkspaceLayoutMenu({
  layout,
  isSingleColumn,
  open,
  toggleRef,
  panelRef,
  onToggle,
  onSelect,
  onClose,
}: {
  layout: WorkspaceLayoutMode;
  isSingleColumn: boolean;
  open: boolean;
  toggleRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  onToggle: () => void;
  onSelect: (next: WorkspaceLayoutMode) => void;
  onClose: () => void;
}) {
  return (
    <>
      <button
        type="button"
        ref={toggleRef}
        className={`iua-layout-switcher-btn${open ? ' is-open' : ''}${layout !== 'chat-left' && !isSingleColumn ? ' is-custom' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="切换工作区布局"
        title="切换对话与工作台布局"
        onClick={onToggle}
      >
        <LayoutTriggerGlyph mode={layout} />
        <span>布局</span>
      </button>
      {open && (
        <div className="iua-layout-popover" ref={panelRef} role="dialog" aria-label="选择工作区布局">
          <div className="iua-layout-popover-head">
            <div>
              <strong>工作区布局</strong>
              <small>蓝色区域代表对话流，中性区域代表工作台</small>
            </div>
            <button type="button" className="iua-icon-button iua-preferences-close" aria-label="关闭布局选择" onClick={onClose}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="iua-layout-grid" role="radiogroup" aria-label="布局模式">
            {LAYOUT_OPTIONS.map(option => {
              const selected = layout === option.id && !isSingleColumn;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`iua-layout-card${selected ? ' is-active' : ''}`}
                  onClick={() => onSelect(option.id)}
                >
                  <div className="iua-layout-preview">
                    <LayoutThumbnail mode={option.id} />
                    {selected && (
                      <span className="iua-layout-check" aria-hidden="true">
                        <Check size={11} strokeWidth={2.6} />
                      </span>
                    )}
                  </div>
                  <div className="iua-layout-meta">
                    <div className="iua-layout-meta-row">
                      <strong>{option.title}</strong>
                      <span className="iua-layout-badge">{option.badge}</span>
                    </div>
                    <small>{option.subtitle}</small>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
