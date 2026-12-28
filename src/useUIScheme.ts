import { useCallback, useEffect, useRef, useState } from 'react';
import { isIntelligentUIEngine, type IntelligentUIConfig, type IntelligentUIEngine } from '../shared/agent-presentation';
import { getCachedAuthSession } from './api';

const tokenKey = 'sop-invite-admin-token';
const endpoint = '/api/invite/admin/config';
const changes = 'sop-ui-scheme-changed';

export function readStoredAdminToken() {
  try { return sessionStorage.getItem(tokenKey) || ''; }
  catch { return ''; }
}

export function saveStoredAdminToken(token: string) {
  try {
    if (token) sessionStorage.setItem(tokenKey, token);
    else sessionStorage.removeItem(tokenKey);
  } catch { /* Session storage can be disabled. */ }
}

export async function adminHeaders(token = readStoredAdminToken()) {
  const headers: Record<string, string> = {};
  const session = await getCachedAuthSession();
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  if (token) headers['X-Invite-Admin-Token'] = token;
  return headers;
}

// Both pages read and write the same administrator-only record. The flags
// page already fetches this with the rest of its settings on initial load.
export function useUIScheme(mode: 'flags' | 'preview' | 'off', token = readStoredAdminToken()) {
  const [config, setConfig] = useState<IntelligentUIConfig | null>(null);
  const [pending, setPending] = useState<IntelligentUIEngine | null>(null);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const saving = useRef(false);

  const accept = useCallback((next: IntelligentUIConfig | null) => {
    revision.current++;
    setConfig(next);
    setError('');
  }, []);

  useEffect(() => {
    if (mode === 'off') { accept(null); return; }
    const refresh = async () => {
      if (saving.current) return;
      const current = ++revision.current;
      try {
        const response = await fetch(endpoint, { headers: await adminHeaders(token), cache: 'no-store' });
        const body = await response.json();
        if (current !== revision.current) return;
        if (response.status === 403) { accept(null); return; }
        if (!response.ok || !isIntelligentUIEngine(body?.intelligentUI?.engine)) throw new Error();
        accept(body.intelligentUI);
      } catch {
        if (current === revision.current) setError('无法读取全站 UI 方案，请刷新重试。');
      }
    };
    if (mode === 'preview') void refresh();
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(changes) : null;
    channel?.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      revision.current++;
      channel?.close();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [mode, token, accept]);

  async function select(engine: IntelligentUIEngine, onDenied?: () => void) {
    if (!config || mode === 'off' || saving.current || config.engine === engine) return;
    const current = ++revision.current;
    saving.current = true;
    setPending(engine);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { ...await adminHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ intelligentUIEngine: engine }),
      });
      const body = await response.json();
      if (current !== revision.current) return;
      if (response.status === 403) {
        accept(null);
        onDenied?.();
        setError('管理员验证已失效，请重新验证。');
        return;
      }
      if (!response.ok || body?.intelligentUI?.engine !== engine) {
        setError(body?.error || '未能切换 UI 方案，请刷新重试。');
        return;
      }
      accept(body.intelligentUI);
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(changes);
        channel.postMessage('refresh');
        channel.close();
      }
    } catch {
      if (current === revision.current) setError('未收到保存结果，请刷新确认当前方案。');
    } finally {
      saving.current = false;
      setPending(null);
    }
  }

  return { config: mode === 'off' ? null : config, pending, error, select, accept };
}
