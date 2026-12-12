import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type CanvasContextMenuItem = {
  kind: 'item';
  id: string;
  label: string;
  hint?: string;
  shortcut?: string;
  icon?: ReactNode;
  danger?: boolean;
  accent?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onSelect: () => void;
};

export type CanvasContextMenuEntry =
  | { kind: 'label'; id: string; text: string }
  | { kind: 'divider'; id: string }
  | CanvasContextMenuItem;

export default function ExperimentCanvasContextMenu({
  x,
  y,
  title,
  subtitle,
  items,
  onClose,
}: {
  x: number;
  y: number;
  title?: string;
  subtitle?: string;
  items: CanvasContextMenuEntry[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  const enabledIndices = useMemo(
    () =>
      items
        .map((entry, index) => (entry.kind === 'item' && !entry.disabled ? index : -1))
        .filter(index => index >= 0),
    [items],
  );
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const parent = el.offsetParent as HTMLElement | null;
    const parentWidth = parent?.clientWidth || window.innerWidth;
    const parentHeight = parent?.clientHeight || window.innerHeight;
    const menuWidth = el.offsetWidth || 248;
    const menuHeight = el.offsetHeight || 280;
    const pad = 10;
    const left = Math.max(pad, Math.min(parentWidth - menuWidth - pad, x));
    const top = Math.max(pad, Math.min(parentHeight - menuHeight - pad, y));
    setPos({ left, top });
  }, [x, y, items.length]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [x, y]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (!enabledIndices.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex(current => {
          const posInEnabled = enabledIndices.indexOf(current);
          return enabledIndices[(posInEnabled + 1) % enabledIndices.length];
        });
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(current => {
          const posInEnabled = enabledIndices.indexOf(current);
          return enabledIndices[(posInEnabled - 1 + enabledIndices.length) % enabledIndices.length];
        });
      } else if (event.key === 'Enter' && activeIndex >= 0) {
        const entry = items[activeIndex];
        if (entry && entry.kind === 'item' && !entry.disabled) {
          event.preventDefault();
          onClose();
          entry.onSelect();
        }
      }
    };
    const onBlur = () => onClose();
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
    };
  }, [activeIndex, enabledIndices, items, onClose]);

  return (
    <div
      ref={menuRef}
      className="lab-context-menu"
      role="menu"
      aria-label={title || '画布右键菜单'}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={event => event.preventDefault()}
    >
      {(title || subtitle) && (
        <header className="lab-context-menu-head">
          {title && <strong>{title}</strong>}
          {subtitle && <span>{subtitle}</span>}
        </header>
      )}
      <div className="lab-context-menu-body">
        {items.map((entry, index) => {
          if (entry.kind === 'divider') {
            return <div key={entry.id} className="lab-context-menu-divider" role="separator" />;
          }
          if (entry.kind === 'label') {
            return (
              <div key={entry.id} className="lab-context-menu-section" aria-hidden="true">
                {entry.text}
              </div>
            );
          }
          const isActive = activeIndex === index;
          const subText = entry.disabled && entry.disabledReason ? entry.disabledReason : entry.hint;
          return (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              title={entry.disabled && entry.disabledReason ? entry.disabledReason : entry.hint || entry.label}
              className={[
                'lab-context-menu-item',
                entry.danger ? 'is-danger' : '',
                entry.accent ? 'is-accent' : '',
                isActive ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onMouseEnter={() => {
                if (!entry.disabled) setActiveIndex(index);
              }}
              onClick={() => {
                if (entry.disabled) return;
                onClose();
                entry.onSelect();
              }}
            >
              {entry.icon && <span className="lab-context-menu-icon">{entry.icon}</span>}
              <span className="lab-context-menu-text">
                <span className="lab-context-menu-label">{entry.label}</span>
                {subText && <small className="lab-context-menu-hint">{subText}</small>}
              </span>
              {entry.shortcut && <kbd className="lab-context-menu-kbd">{entry.shortcut}</kbd>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
