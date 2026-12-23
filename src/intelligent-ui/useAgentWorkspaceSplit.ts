import { pageZoom } from '../pageZoom';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

export type WorkspaceLayoutMode = 'chat-left' | 'chat-right' | 'chat-center';

const STORAGE_KEY = 'sail-intelligent-agent-chat-width-v1';
const CENTER_STORAGE_KEY = 'sail-intelligent-agent-chat-center-width-v1';
const HANDLE_WIDTH = 8;

export function agentSplitBounds(available: number, requested: number | null, layout: WorkspaceLayoutMode = 'chat-left') {
  const width = Number.isFinite(available) && available > 0 ? available : 1200;
  if (layout === 'chat-center') {
    const minimum = 320;
    const maximum = Math.max(minimum, Math.min(580, width - 560 - HANDLE_WIDTH));
    const desired = requested !== null && Number.isFinite(requested) ? requested : Math.min(460, width * 0.34);
    return { minimum, maximum, width: Math.round(Math.max(minimum, Math.min(desired, maximum))) };
  }
  const maximum = Math.max(280, width - 320 - HANDLE_WIDTH);
  const desired = requested !== null && Number.isFinite(requested) ? requested : width * 0.36;
  return { minimum: 280, maximum, width: Math.round(Math.max(280, Math.min(desired, maximum))) };
}

export function useAgentWorkspaceSplit(layout: WorkspaceLayoutMode = 'chat-left') {
  const workspace = useRef<HTMLDivElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const storageKey = layout === 'chat-center' ? CENTER_STORAGE_KEY : STORAGE_KEY;
  const preferredWidth = useRef<number | null>(null);
  const [requestedWidth, setRequestedWidth] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return Number.isFinite(saved) && saved >= 280 ? saved : null;
    } catch { return null; }
  });
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      setRequestedWidth(Number.isFinite(saved) && saved >= 280 ? saved : null);
    } catch {
      setRequestedWidth(null);
    }
  }, [storageKey]);
  const [available, setAvailable] = useState(0);
  const [resizing, setResizing] = useState(false);
  preferredWidth.current = requestedWidth;
  const bounds = agentSplitBounds(available, requestedWidth, layout);

  useEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const saveWidth = (value: number | null) => {
    try {
      if (value === null) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, String(value));
    } catch { /* The split still works if browser storage is unavailable. */ }
  };
  const resize = (width: number) => {
    const next = agentSplitBounds(workspace.current?.clientWidth || available, width, layout).width;
    preferredWidth.current = next;
    setRequestedWidth(next);
    return next;
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    setResizing(false);
    saveWidth(preferredWidth.current);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const reset = () => { preferredWidth.current = null; setRequestedWidth(null); saveWidth(null); };
  const directionSign = layout === 'chat-right' ? -1 : 1;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    const next = event.key === 'ArrowLeft' ? bounds.width - step * directionSign
      : event.key === 'ArrowRight' ? bounds.width + step * directionSign
      : event.key === 'Home' ? bounds.minimum : event.key === 'End' ? bounds.maximum : null;
    if (next === null) return;
    event.preventDefault();
    saveWidth(resize(next));
  };

  return {
    workspace, conversation, resizing, bounds,
    style: available ? { '--iua-chat-width': `${bounds.width}px` } as CSSProperties : undefined,
    separator: {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        drag.current = { pointerId: event.pointerId, x: event.clientX, width: conversation.current?.offsetWidth || bounds.width };
        event.currentTarget.setPointerCapture(event.pointerId);
        setResizing(true);
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const current = drag.current;
        if (current?.pointerId === event.pointerId) {
          resize(current.width + (event.clientX - current.x) / pageZoom() * directionSign);
        }
      },
      onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish,
      onDoubleClick: reset, onKeyDown,
    },
  };
}
