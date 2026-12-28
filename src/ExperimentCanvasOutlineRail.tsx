import { useRef } from 'react';
import { TurnIndex } from './intelligent-ui/TurnIndex';

export type CanvasOutlineItem = {
  id: string;
  label: string;
  badge?: string;
  isRetry?: boolean;
  title: string;
  minY: number;
  maxY: number;
};

export default function ExperimentCanvasOutlineRail({
  items,
  activeId,
  onSelect,
}: {
  items: CanvasOutlineItem[];
  activeId: string;
  onSelect: (id: string, source?: 'scroll' | 'click') => void;
}) {
  const active = Math.max(0, items.findIndex(item => item.id === activeId));
  const wheel = useRef({ delta: 0, lastEvent: 0, lastStep: -Infinity });

  function scrollCanvas(event: WheelEvent) {
    // A wheel notch selects one turn. Accumulate smaller trackpad deltas and
    // let the current fitView finish before starting the next step.
    const state = wheel.current;
    const delta = event.deltaMode === 0 ? event.deltaY : Math.sign(event.deltaY) * 32;
    if (event.timeStamp - state.lastEvent > 180 || state.delta * delta < 0) state.delta = 0;
    state.lastEvent = event.timeStamp;
    if (event.timeStamp - state.lastStep < 140) return;
    state.delta += delta;
    if (Math.abs(state.delta) < 32) return;
    const next = items[active + Math.sign(state.delta)];
    state.delta = 0;
    if (!next) return;
    state.lastStep = event.timeStamp;
    onSelect(next.id, 'scroll');
  }

  return <TurnIndex kind="canvas" entries={items} current={active}
    onJump={index => onSelect(items[index].id, 'click')} onWheel={scrollCanvas} />;
}
