import type { Session } from '@supabase/supabase-js';
import { publicAuthRequired, supabase } from './auth';
import { AGENT_FAILURE_MESSAGE } from '../shared/intelligent-ui';

export const INVITE_REQUIRED_EVENT = 'sop:invite-required';

type CachedAuth = {
  initialized: boolean;
  session: Session | null;
};

const cachedAuth: CachedAuth = {
  initialized: !supabase,
  session: null,
};

let initialSessionPromise: Promise<Session | null> | null = null;

if (supabase) {
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedAuth.initialized = true;
    cachedAuth.session = session;
  });
}

export async function getCachedAuthSession(): Promise<Session | null> {
  if (!supabase) return null;
  if (cachedAuth.initialized) return cachedAuth.session;
  initialSessionPromise ??= supabase.auth.getSession()
    .then(({ data }) => {
      cachedAuth.initialized = true;
      cachedAuth.session = data.session;
      return data.session;
    })
    .finally(() => {
      initialSessionPromise = null;
    });
  return initialSessionPromise;
}

function assertSameAccountSync(userId?: string) {
  if (!publicAuthRequired || !supabase || !userId || !cachedAuth.initialized) return;
  if (cachedAuth.session?.user.id !== userId) throw new Error('登录账号已变化，请重试。');
}

export async function api<T>(url: string, options: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const { timeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  if (fetchOptions.body && !(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const session = await getCachedAuthSession();
  if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
  else if (publicAuthRequired && url !== '/api/status') throw new Error('请先登录后再使用工作台。');
  const agentRequest = /^\/api\/projects\/[^/]+\/agent(?:[/?]|$)/i.test(url);
  const timeoutController = timeoutMs ? new AbortController() : null;
  let timedOut = false;
  const timer = timeoutController && timeoutMs ? window.setTimeout(() => { timedOut = true; timeoutController.abort(); }, timeoutMs) : undefined;
  const onExternalAbort = () => timeoutController?.abort();
  if (timeoutController && externalSignal) {
    if (externalSignal.aborted) timeoutController.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const signal = timeoutController ? timeoutController.signal : externalSignal;
  let response: Response;
  try {
    response = await fetch(url, { ...fetchOptions, signal, headers, credentials: 'same-origin' });
  } catch (error: unknown) {
    if (timedOut) throw new Error('请求超时，请稍后重试。', { cause: error });
    if (agentRequest && !externalSignal?.aborted) throw new Error(AGENT_FAILURE_MESSAGE, { cause: error });
    throw error;
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
  const data = await response.json().catch(() => undefined);
  assertSameAccountSync(session?.user.id);
  if (data === undefined && response.status !== 204) throw new Error(agentRequest ? AGENT_FAILURE_MESSAGE : `服务响应异常（HTTP ${response.status}），请稍后重试。`);
  if (!response.ok) {
    if (response.status === 403 && data?.code === 'INVITE_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(INVITE_REQUIRED_EVENT));
    }
    const fallback = agentRequest ? AGENT_FAILURE_MESSAGE : `请求失败 (${response.status})`;
    throw new Error((typeof data?.error === 'string' ? data.error : '') || fallback);
  }
  return data as T;
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function apiBlob(url: string): Promise<Blob> {
  const fetchWithSession = async (session: Session | null) => {
    const headers = new Headers();
    if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
    else if (publicAuthRequired) throw new Error('请先登录后下载交付包。');
    return fetch(url, { headers, credentials: 'same-origin' });
  };
  let session = await getCachedAuthSession();
  let response = await fetchWithSession(session);
  if (response.status === 401 && supabase) {
    const { data: current } = await supabase.auth.getSession();
    let fresh = current.session;
    if (!fresh || fresh.access_token === session?.access_token) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      fresh = refreshed.session;
    }
    if (fresh?.access_token && fresh.access_token !== session?.access_token) {
      cachedAuth.initialized = true;
      cachedAuth.session = fresh;
      session = fresh;
      response = await fetchWithSession(session);
    }
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 403 && body?.code === 'INVITE_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(INVITE_REQUIRED_EVENT));
    }
    throw new Error(body.error || '交付包下载失败，请重试。');
  }
  const blob = await response.blob();
  assertSameAccountSync(session?.user.id);
  return blob;
}
