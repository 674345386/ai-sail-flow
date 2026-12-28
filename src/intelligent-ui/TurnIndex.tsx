import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { useLang } from '../i18n';
import './agent-message-index.css';

type Entry = {
  id: string;
  label: string;
  title: string;
  badge?: string;
  isRetry?: boolean;
  date?: string;
  sent?: string;
};

type Props = {
  kind: 'messages' | 'canvas';
  entries: Entry[];
  current: number;
  onJump: (index: number) => void;
  onWheel: (event: WheelEvent) => void;
};

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Preserve the matched characters and nearby context when a long title is clipped.
function excerpt(text: string, query: string) {
  if (!query) return text;
  const at = normalize(text).indexOf(query);
  if (at < 0) return null;
  let length = 0, start: number | undefined;
  for (const { index, segment } of graphemes.segment(text)) {
    length += normalize(segment).length;
    if (start === undefined && length > at) start = index;
    if (length >= at + query.length) {
      const end = index + segment.length;
      return <>
        <span className="iua-index-prefix"><bdi>{text.slice(0, start)}</bdi></span>
        <mark>{text.slice(start, end)}</mark>
        <span>{text.slice(end)}</span>
      </>;
    }
  }
  return text;
}

// Scroll the directory only, never the workspace or its other panes.
function reveal(list: HTMLElement | null, item: HTMLElement | null | undefined, align: 'nearest' | 'center' = 'nearest') {
  if (!list || !item) return;
  const top = item.offsetTop;
  const bottom = top + item.offsetHeight;
  if (align === 'center') list.scrollTop = top - (list.clientHeight - item.offsetHeight) / 2;
  else if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

export function TurnIndex({ kind, entries, current, onJump, onWheel }: Props) {
  const en = useLang().lang === 'en';
  const canvas = kind === 'canvas';
  const root = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const dismissal = useRef<number | undefined>(undefined);
  const restoreFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [pointed, setPointed] = useState<number | null>(null);
  const [keyboardPin, setKeyboardPin] = useState<number | null>(null);
  const query = normalize(filter);
  const results = useMemo(() => open ? entries.flatMap((entry, index) => {
    const text = excerpt(entry.title, query);
    const highlightLabel = canvas && !!query && normalize(entry.label).includes(query);
    if (text === null && !highlightLabel && !(entry.badge && normalize(entry.badge).includes(query))) return [];
    return [{ entry, index, text: text ?? entry.title, highlightLabel }];
  }) : [], [open, entries, query, canvas]);

  const length = Math.min(9, entries.length);
  const active = Math.max(0, Math.min(current, entries.length - 1));
  const start = Math.max(0, Math.min(active - 4, entries.length - length));
  // Keyboard navigation may reach past either end of the visible neighborhood.
  const focus = keyboardPin !== null && entries[keyboardPin] ? keyboardPin : active;
  const first = Math.min(focus, Math.max(start, focus - length + 1));

  const close = useCallback(() => {
    window.clearTimeout(dismissal.current);
    setOpen(false);
    setFilter('');
    setPointed(null);
    setKeyboardPin(null);
  }, []);
  function show() {
    window.clearTimeout(dismissal.current);
    setOpen(true);
  }
  function jump(index: number, keyboard: boolean) {
    restoreFocus.current = keyboard && open;
    close();
    onJump(index);
  }

  const wheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    show();
    setKeyboardPin(null);
    setPointed(null);
    if (!query) reveal(rows.current, rows.current?.querySelector('[aria-current]'), 'center');
    onWheel(event);
  });
  useLayoutEffect(() => {
    const strip = rail.current!;
    strip.addEventListener('wheel', wheel, { passive: false });
    return () => {
      strip.removeEventListener('wheel', wheel);
      window.clearTimeout(dismissal.current);
    };
  }, []);

  useLayoutEffect(() => {
    // A jump can move the selected turn into a different slot. Focus after rendering the new window.
    if (restoreFocus.current) {
      rail.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus({ preventScroll: true });
      restoreFocus.current = false;
    } else if (keyboardPin !== null) {
      rail.current?.querySelector<HTMLButtonElement>(`[data-index="${keyboardPin}"]`)?.focus({ preventScroll: true });
    }
  }, [keyboardPin, open, first]);
  useLayoutEffect(() => {
    if (!open || !rows.current) return;
    if (query) rows.current.scrollTop = 0;
    else reveal(rows.current, rows.current.querySelector('[aria-current]'), 'center');
  }, [open, active, query]);
  // Moving into the directory clears the preview without changing its scroll position.
  useLayoutEffect(() => {
    if (pointed !== null) reveal(rows.current, rows.current?.querySelector(`[data-turn="${pointed}"]`));
  }, [pointed]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (root.current?.contains(document.activeElement)) {
        event.preventDefault();
        event.stopPropagation();
        restoreFocus.current = true;
      }
      close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', close);
    };
  }, [open, close]);

  function navigatePins(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowLeft' || event.key === '/') {
      event.preventDefault();
      show();
      window.requestAnimationFrame(() => search.current?.focus({ preventScroll: true }));
      return;
    }
    const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: entries.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (!entries[next]) return;
    show();
    setKeyboardPin(next);
    setPointed(next);
    if (canvas) onJump(next);
  }

  function navigateResults(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || !results.length) return;
    const at = results.findIndex(entry => entry.index === pointed);
    if (event.key === 'Enter' && event.target === search.current) {
      event.preventDefault();
      jump(results[Math.max(0, at)].index, true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? Math.min(at + 1, results.length - 1) : at < 0 ? results.length - 1 : Math.max(0, at - 1);
      if (event.target === search.current) setPointed(results[next].index);
      else rows.current?.querySelector<HTMLButtonElement>(`[data-turn="${results[next].index}"]`)?.focus({ preventScroll: true });
    }
  }

  const name = canvas ? (en ? 'Canvas index' : '画布快速导航') : (en ? 'Message index' : '消息索引');
  const placeholder = canvas ? (en ? 'Search the canvas' : '搜索画布内容') : (en ? 'Search your messages' : '搜索我的消息');
  const describe = (entry: Entry) => canvas
    ? [entry.label, entry.badge, entry.title].filter(Boolean).join(' · ')
    : en ? `Message ${entry.label}, ${entry.title}` : `第 ${entry.label} 轮，${entry.title}`;

  return <nav className={`iua-turn-index${canvas ? ' lab-canvas-outline-zone' : ''}`} ref={root} data-no-i18n="" aria-label={name}
    onPointerEnter={show}
    onPointerLeave={() => {
      if (document.activeElement !== search.current && !rows.current?.contains(document.activeElement)) {
        dismissal.current = window.setTimeout(close, 190);
      }
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) close(); }}
  >
    <div className="iua-index-rail" ref={rail} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardPin(null);
    }}>
      {/* Keep the hit targets in place when scrolling changes the entries underneath the pointer. */}
      {entries.slice(first, first + length).map((entry, slot) => {
        const index = first + slot;
        const distance = Math.abs(index - active);
        return <button type="button" key={slot} data-index={index} tabIndex={index === focus ? 0 : -1}
          style={{ '--tick-size': `${Math.max(5, 13 - distance * 1.7)}px`, '--fade': Math.max(.29, 1.2 - .21 * distance) } as CSSProperties}
          aria-label={describe(entry)} aria-current={index === active ? 'location' : undefined} data-retry={entry.isRetry || undefined}
          onPointerEnter={() => { show(); if (!query) setPointed(index); }}
          onFocus={event => { if (!restoreFocus.current && event.target.matches(':focus-visible')) { show(); setPointed(index); } }}
          onKeyDown={event => navigatePins(event, index)} onClick={event => jump(index, event.detail === 0)}
        />;
      })}
    </div>
    {open && <div className="iua-index-panel" style={{ '--entry-count': entries.length } as CSSProperties}
      onPointerEnter={() => setPointed(null)} onKeyDown={navigateResults}>
      <label className="iua-index-filter">
        <Search size={16} strokeWidth={1.8} aria-hidden="true" />
        <input ref={search} type="search" aria-label={placeholder} placeholder={placeholder} autoComplete="off" spellCheck={false}
          value={filter} onFocus={() => setPointed(null)} onChange={event => { setFilter(event.target.value); setPointed(null); }} />
        <span aria-hidden="true">{query ? `${results.length} / ${entries.length}` : en ? entries.length : `${entries.length} ${canvas ? '项' : '条'}`}</span>
      </label>
      <div className="iua-index-rows" ref={rows}>
        {results.map(({ entry, index, text, highlightLabel }) => <button type="button" key={entry.id} title={canvas ? describe(entry) : entry.title}
          data-turn={index} tabIndex={index === (pointed ?? results[0].index) ? 0 : -1} onFocus={() => setPointed(index)}
          aria-label={[describe(entry), entry.date].filter(Boolean).join(', ')} aria-current={index === active ? 'location' : undefined}
          className={pointed === index ? 'is-pointed' : undefined} onClick={event => jump(index, event.detail === 0)}
        >
          <span className="iua-index-number">{highlightLabel ? <mark>{entry.label}</mark> : entry.label}</span>
          <span className="iua-index-excerpt">{text}</span>
          {entry.date && <time dateTime={entry.sent}>{entry.date}</time>}
          {entry.badge && <span className="iua-index-badge">{entry.badge}</span>}
        </button>)}
        {!results.length && <p role="status">{en ? 'No matches found' : '没有匹配的内容'}</p>}
      </div>
    </div>}
  </nav>;
}
