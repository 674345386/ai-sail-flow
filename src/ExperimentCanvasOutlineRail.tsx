import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

export type CanvasOutlineItem = {
  id: string;
  label: string;
  badge?: string;
  isRetry?: boolean;
  title?: string;
  minY: number;
  maxY: number;
};

const TICK_HEIGHT = 24;
const outlineStyle = { '--lab-outline-tick-height': `${TICK_HEIGHT}px` } as CSSProperties;

export default function ExperimentCanvasOutlineRail({
  items,
  activeId,
  onSelect,
}: {
  items: CanvasOutlineItem[];
  activeId: string;
  onSelect: (id: string, source?: 'scroll' | 'click') => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const userScrollingRef = useRef(false);
  const programmaticScrollRef = useRef(false);
  const lastEmittedIdRef = useRef(activeId);
  const [scrolling, setScrolling] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const optionId = useId();
  const activeIndex = Math.max(0, items.findIndex(item => item.id === activeId));
  const cursorIndex = previewIndex !== null && items[previewIndex] ? previewIndex : activeIndex;
  const cursorItem = items[cursorIndex];

  useLayoutEffect(() => {
    lastEmittedIdRef.current = activeId;
    if (userScrollingRef.current) return;
    setPreviewIndex(null);
    const rail = railRef.current;
    if (rail) {
      const targetTop = activeIndex * TICK_HEIGHT;
      if (Math.abs(rail.scrollTop - targetTop) > 1) {
        programmaticScrollRef.current = true;
        rail.scrollTop = targetTop;
        window.requestAnimationFrame(() => { programmaticScrollRef.current = false; });
      }
    }
  }, [activeId, activeIndex, items.length]);

  useLayoutEffect(() => () => window.clearTimeout(settleTimer.current), []);

  const clampIndex = (index: number) => Math.min(Math.max(0, index), items.length - 1);
  const indexAtCursor = (rail: HTMLDivElement) => clampIndex(Math.round(rail.scrollTop / TICK_HEIGHT));
  const selectIndex = (index: number, source: 'scroll' | 'click' = 'click') => {
    const item = items[index];
    if (!item) return;
    window.clearTimeout(settleTimer.current);
    userScrollingRef.current = false;
    setScrolling(false);
    setPreviewIndex(null);
    lastEmittedIdRef.current = item.id;
    const rail = railRef.current;
    if (rail) {
      programmaticScrollRef.current = true;
      rail.scrollTop = index * TICK_HEIGHT;
      window.requestAnimationFrame(() => { programmaticScrollRef.current = false; });
    }
    onSelect(item.id, source);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let index = indexAtCursor(event.currentTarget);
    switch (event.key) {
      case 'ArrowUp': index -= 1; break;
      case 'ArrowDown': index += 1; break;
      case 'Home': index = 0; break;
      case 'End': index = items.length - 1; break;
      case 'Enter':
      case ' ': break;
      default: return;
    }
    event.preventDefault();
    selectIndex(clampIndex(index), 'click');
  };

  if (!cursorItem) return null;

  return (
    <div
      className={`lab-canvas-outline-zone${scrolling || previewIndex !== null ? ' is-scrolling' : ''}`}
      style={outlineStyle}
    >
      <div className="lab-canvas-outline-readout" aria-hidden="true">
        <div className="lab-canvas-outline-readout-head">
          <span>{cursorItem.label}</span>
          {cursorItem.badge && <em className="lab-outline-retry-badge">{cursorItem.badge}</em>}
        </div>
        {cursorItem.title && <strong>{cursorItem.title}</strong>}
      </div>
      <div
        ref={railRef}
        className="lab-canvas-outline-rail"
        role="listbox"
        tabIndex={0}
        aria-label="画布快速导航"
        aria-activedescendant={`${optionId}-${cursorIndex}`}
        onKeyDown={handleKeyDown}
        onScroll={event => {
          if (programmaticScrollRef.current) return;
          const rail = event.currentTarget;
          const index = indexAtCursor(rail);
          const item = items[index];
          if (!item) return;
          userScrollingRef.current = true;
          setScrolling(true);
          setPreviewIndex(index);
          if (item.id !== lastEmittedIdRef.current) {
            lastEmittedIdRef.current = item.id;
            onSelect(item.id, 'scroll');
          }
          window.clearTimeout(settleTimer.current);
          settleTimer.current = window.setTimeout(() => {
            userScrollingRef.current = false;
            setScrolling(false);
            setPreviewIndex(null);
          }, 180);
        }}
      >
        {items.map((item, index) => (
          <div
            key={item.id}
            id={`${optionId}-${index}`}
            className="lab-canvas-outline-tick"
            data-retry={item.isRetry ? 'true' : undefined}
            role="option"
            aria-label={[item.label, item.badge, item.title].filter(Boolean).join(' · ')}
            aria-selected={index === cursorIndex}
            onClick={() => {
              railRef.current?.focus({ preventScroll: true });
              selectIndex(index, 'click');
            }}
          >
            <span aria-hidden="true" />
          </div>
        ))}
      </div>
    </div>
  );
}
