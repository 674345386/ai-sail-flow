import { pageRect } from './pageZoom';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ProjectSummary, WorkspaceProject } from '../shared/domain';

export function searchTerms(query: string) {
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  const pattern = terms.slice().sort((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return { terms, phrase: terms.join(' '), highlight: terms.length ? new RegExp('(' + pattern + ')', 'i') : null };
}

// Match every term, allowing a workspace name and a session title in either order.
function rank(title: string, { terms, phrase }: ReturnType<typeof searchTerms>, workspace = '') {
  if (!terms.length) return 0;
  const name = title.toLowerCase();
  const parent = workspace.toLowerCase();
  if (!terms.every(term => name.includes(term) || parent.includes(term))) return -1;
  if (name === phrase) return 0;
  if (name.startsWith(phrase)) return 1;
  if (name.includes(phrase)) return 2;
  if (terms.every(term => name.includes(term))) return 3;
  const titlePhrase = terms.filter(term => name.includes(term)).join(' ');
  if (!titlePhrase) return 8;
  if (name === titlePhrase) return 4;
  if (name.startsWith(titlePhrase)) return 5;
  return name.includes(titlePhrase) ? 6 : 7;
}

export function searchItems<T extends ProjectSummary | WorkspaceProject>(
  items: T[], terms: ReturnType<typeof searchTerms>, workspaceNames?: Map<string, string>,
) {
  return items.map(item => ({
    item,
    score: rank(item.title, terms, 'parentProjectId' in item ? workspaceNames?.get(item.parentProjectId ?? '') : undefined),
  })).filter(hit => hit.score >= 0)
    .sort((a, b) => a.score - b.score || b.item.updatedAt.localeCompare(a.item.updatedAt))
    .map(hit => hit.item);
}

export function SearchText({ text, terms: { highlight } }: { text: string; terms: ReturnType<typeof searchTerms> }) {
  if (!highlight) return <>{text}</>;
  return <>{text.split(highlight).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)}</>;
}

const PAGE_SIZE = 50;

export function useSearchNavigation(count: number, choose: (index: number) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const active = Math.min(index, count - 1);
  // Search the complete collection but mount long lists progressively.
  const [limit, setLimit] = useState(PAGE_SIZE);
  const visibleCount = Math.max(limit, active + 1);
  const onScroll = () => {
    const list = listRef.current;
    if (list && visibleCount < count && list.scrollHeight - list.scrollTop - list.clientHeight < 180) {
      setLimit(visibleCount + PAGE_SIZE);
    }
  };
  const onHover = (row: number) => {
    if (row !== active && document.activeElement === inputRef.current) setIndex(row);
  };
  const reset = () => {
    setLimit(PAGE_SIZE);
    setIndex(0);
    if (listRef.current) listRef.current.scrollTop = 0;
    inputRef.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.children[active];
    if (!list || !row) return;
    // Scroll only the results, never the sidebar or the underlying canvas.
    const bounds = pageRect(list);
    const rect = pageRect(row);
    if (rect.top < bounds.top) list.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom) list.scrollTop += rect.bottom - bounds.bottom;
  }, [active]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || !count) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((active + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) choose(active);
    }
  };
  return { inputRef, listRef, active, reset, onKeyDown, visibleCount, onScroll, onHover };
}
