import { useEffect, useReducer, useRef, type MouseEvent } from 'react';
import { readAuthCallback, supabase } from './auth';
export type ComponentLibraryRoute = { kind: 'components'; creativeId?: string };
export type AppRoute =
  | { kind: 'landing'; mode?: 'agent' | 'templates' }
  | { kind: 'library' }
  | { kind: 'jobs' }
  | ComponentLibraryRoute
  | { kind: 'draft'; parentProjectId: string }
  | { kind: 'creative'; id: string };

export const appTitle = 'AI Creative Lab';

const creativeViews = new Set(['canvas', 'upload', 'materials', 'analysis', 'breakdown', 'remix', 'rewrite']);

const componentLibraryPath = '/component-library.html';

export function parseRoute(pathname: string, search = ''): AppRoute | null {
  if (pathname === componentLibraryPath) {
    const creativeId = new URLSearchParams(search).get('creative') || undefined;
    return { kind: 'components', creativeId };
  }
  const parts = pathname.split('/').filter(Boolean).map(part => { try { return decodeURIComponent(part); } catch { return part; } });
  if (!parts.length) return { kind: 'landing' };
  if (parts[0] === 'agent' && parts.length === 1) return { kind: 'landing', mode: 'agent' };
  if (parts[0] === 'templates' && parts.length === 1) return { kind: 'landing', mode: 'templates' };
  if (parts[0] === 'library' && parts.length === 1) return { kind: 'library' };
  if (parts[0] === 'jobs' && parts.length === 1) return { kind: 'jobs' };
  if (parts[0] === 'creative' && parts[1] === 'new' && parts.length === 2) {
    return { kind: 'draft', parentProjectId: new URLSearchParams(search).get('workspace') || '' };
  }
  if (parts[0] === 'creative' && parts[1] && parts.length <= 3) {
    const view = parts[2]?.toLowerCase();
    if (!view || creativeViews.has(view)) return { kind: 'creative', id: parts[1] };
  }
  return null;
}

export function routePath(route: AppRoute): string {
  if (route.kind === 'landing') return route.mode ? `/${route.mode}` : '/';
  if (route.kind === 'library') return '/library';
  if (route.kind === 'jobs') return '/jobs';
  if (route.kind === 'components') return route.creativeId
    ? componentLibraryPath + '?' + new URLSearchParams({ creative: route.creativeId })
    : componentLibraryPath;
  if (route.kind === 'draft') return '/creative/new?' + new URLSearchParams({ workspace: route.parentProjectId });
  return `/creative/${encodeURIComponent(route.id)}/canvas`;
}

export const currentRoute = () => parseRoute(window.location.pathname, window.location.search);

const plainClick = (event: MouseEvent<HTMLAnchorElement>) =>
  !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function openComponentLibrary(event: MouseEvent<HTMLAnchorElement>) {
  if (!plainClick(event)) return;
  event.preventDefault();
  window.history.pushState({ componentLibraryFrom: window.location.pathname }, '', event.currentTarget.href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function returnFromComponentLibrary(event: MouseEvent<HTMLAnchorElement>) {
  if (plainClick(event) && window.history.state?.componentLibraryFrom === event.currentTarget.pathname) {
    event.preventDefault();
    window.history.back();
  }
}

// The next URL write uses replaceState instead of pushState (system-driven changes: boot, job completion, auth).
let replaceNext = false;
export function replaceNextUrl() { replaceNext = true; }

// While an auth callback (/auth/callback, ?code=, #access_token) is still in the URL, leave it to auth.ts.
const authCallbackPending = () => !!supabase && readAuthCallback().active;

export function useUrlSync({ path, title, ready, paused, onRoute, historyState }: {
  path: string; // desired pathname for the current state; '' = unknown yet
  title: string;
  ready: boolean; // initial URL has been applied to state
  paused: boolean; // a transition is in progress (e.g. busy); wait for it to settle
  onRoute: (route: AppRoute) => Promise<void> | void; // apply a URL (back/forward) to state
  historyState?: Record<string, unknown>;
}) {
  const onRouteRef = useRef(onRoute);
  const readyRef = useRef(ready);
  const applying = useRef(false);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { onRouteRef.current = onRoute; readyRef.current = ready; });

  // State -> URL. Runs after every render; only writes when the pathname differs.
  useEffect(() => {
    if (!ready || paused || applying.current || !path || authCallbackPending()) return;
    const replace = replaceNext;
    replaceNext = false;
    if (path === window.location.pathname || path === window.location.pathname + window.location.search) return;
    if (replace) window.history.replaceState(null, '', path);
    else window.history.pushState(historyState ?? null, '', path);
  });

  useEffect(() => { if (title && document.title !== title) document.title = title; }, [title]);

  // URL -> state on back/forward.
  useEffect(() => {
    const onPopState = () => {
      if (!readyRef.current || authCallbackPending()) return;
      const route = currentRoute();
      applying.current = true;
      void Promise.resolve()
        .then(() => route ? onRouteRef.current(route) : undefined)
        .catch(() => {})
        .finally(() => { applying.current = false; replaceNext = true; rerender(); });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}
