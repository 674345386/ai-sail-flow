import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

export type CanvasOutlineItem = {
  id: string;
  label: string;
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
  onSelect: (id: string) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const optionId = useId();
  const activeIndex = Math.max(0, items.findIndex(item => item.id === activeId));
  const cursorIndex = previewIndex !== null && items[previewIndex] ? previewIndex : activeIndex;
  const cursorItem = items[cursorIndex];

  useLayoutEffect(() => {
    setPreviewIndex(null);
    if (railRef.current) railRef.current.scrollTop = activeIndex * TICK_HEIGHT;
    return () => window.clearTimeout(settleTimer.current);
  }, [activeId, activeIndex, items.length]);

  const clampIndex = (index: number) => Math.min(Math.max(0, index), items.length - 1);
  const indexAtCursor = (rail: HTMLDivElement) => clampIndex(Math.round(rail.scrollTop / TICK_HEIGHT));
  const selectIndex = (index: number) => {
    const item = items[index];
    if (!item) return;
    window.clearTimeout(settleTimer.current);
    setPreviewIndex(null);
    if (railRef.current) railRef.current.scrollTop = index * TICK_HEIGHT;
    onSelect(item.id);
  };
  const settleScroll = (rail: HTMLDivElement) => {
    const index = indexAtCursor(rail);
    if (index !== activeIndex) selectIndex(index);
    else setPreviewIndex(null);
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
    selectIndex(clampIndex(index));
  };

  if (!cursorItem) return null;

  return (
    <div
      className={`lab-canvas-outline-zone${previewIndex !== null ? ' is-scrolling' : ''}`}
      style={outlineStyle}
    >
      <div className="lab-canvas-outline-readout" aria-hidden="true">
        <span>{cursorItem.label}</span>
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
          const rail = event.currentTarget;
          const index = indexAtCursor(rail);
          setPreviewIndex(index === activeIndex ? null : index);
          if (!('onscrollend' in rail)) {
            window.clearTimeout(settleTimer.current);
            settleTimer.current = window.setTimeout(() => settleScroll(rail), 140);
          }
        }}
        onScrollEnd={event => settleScroll(event.currentTarget)}
      >
        {items.map((item, index) => (
          <div
            key={item.id}
            id={`${optionId}-${index}`}
            className="lab-canvas-outline-tick"
            role="option"
            aria-label={item.title ? `${item.label} · ${item.title}` : item.label}
            aria-selected={index === cursorIndex}
            onClick={() => {
              railRef.current?.focus({ preventScroll: true });
              selectIndex(index);
            }}
          >
            <span aria-hidden="true" />
          </div>
        ))}
      </div>
    </div>
  );
}
