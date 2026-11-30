import type { Session } from '@supabase/supabase-js';
import { publicAuthRequired, supabase } from './auth';
import { AGENT_FAILURE_MESSAGE } from '../shared/intelligent-ui';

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

export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const session = await getCachedAuthSession();
  if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
  else if (publicAuthRequired && url !== '/api/status') throw new Error('请先登录后再使用工作台。');
  const agentRequest = /^\/api\/projects\/[^/]+\/agent(?:[/?]|$)/i.test(url);
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' }).catch((error: unknown) => {
    if (agentRequest && !options.signal?.aborted) throw new Error(AGENT_FAILURE_MESSAGE, { cause: error });
    throw error;
  });
  const data = await response.json().catch(() => undefined);
  assertSameAccountSync(session?.user.id);
  if (data === undefined && response.status !== 204) throw new Error(agentRequest ? AGENT_FAILURE_MESSAGE : `服务响应异常（HTTP ${response.status}），请稍后重试。`);
  if (!response.ok) {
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
  const headers = new Headers();
  const session = await getCachedAuthSession();
  if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
  else if (publicAuthRequired) throw new Error('请先登录后下载交付包。');
  const response = await fetch(url, { headers, credentials: 'same-origin' });
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || '交付包下载失败，请重试。'); }
  const blob = await response.blob();
  assertSameAccountSync(session?.user.id);
  return blob;
}
