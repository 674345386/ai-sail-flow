import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Link2,
  LoaderCircle,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { getCachedAuthSession } from './api';
import './invite-admin-panel.css';

interface InviteCodeRecord {
  code: string;
  maxUses: number | null;
  usedCount: number;
  expiresAt?: string;
  note?: string;
  disabled?: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

interface AdminCodesResponse {
  enabled: boolean;
  source?: 'runtime' | 'env';
  envDefault?: boolean;
  override?: boolean | null;
  updatedAt?: string | null;
  envCodes: string[];
  codes: InviteCodeRecord[];
  redeemedAccountCount: number;
}

export interface InviteAdminPanelProps {
  hideStatusCard?: boolean;
  refreshKey?: number;
  onCodesChanged?: () => void;
}

const ADMIN_TOKEN_STORAGE_KEY = 'sop-invite-admin-token';

function readStoredAdminToken(): string {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveStoredAdminToken(token: string): void {
  try {
    if (token) sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    else sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function codeStatus(record: InviteCodeRecord): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  if (record.disabled) return { label: '已停用', tone: 'muted' };
  if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
    return { label: '已过期', tone: 'warn' };
  }
  if (record.maxUses !== null && record.usedCount >= record.maxUses) {
    return { label: '已用完', tone: 'warn' };
  }
  return { label: '可用', tone: 'ok' };
}

function computeExpiresAt(preset: string): string | undefined {
  const now = Date.now();
  if (preset === '24h') return new Date(now + 24 * 3600_000).toISOString();
  if (preset === '7d') return new Date(now + 7 * 86400_000).toISOString();
  if (preset === '30d') return new Date(now + 30 * 86400_000).toISOString();
  return undefined;
}

export default function InviteAdminPanel({ hideStatusCard = false, refreshKey = 0, onCodesChanged }: InviteAdminPanelProps = {}) {
  const [adminToken, setAdminToken] = useState(() => readStoredAdminToken());
  const [tokenInput, setTokenInput] = useState('');
  const [needsToken, setNeedsToken] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [data, setData] = useState<AdminCodesResponse | null>(null);

  const [customCode, setCustomCode] = useState('');
  const [maxUses, setMaxUses] = useState('1');
  const [expiryPreset, setExpiryPreset] = useState<'never' | '24h' | '7d' | '30d'>('7d');
  const [note, setNote] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const buildHeaders = useCallback(async (tokenOverride?: string): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    const session = await getCachedAuthSession();
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const effectiveToken = tokenOverride !== undefined ? tokenOverride : adminToken;
    if (effectiveToken) headers['X-Invite-Admin-Token'] = effectiveToken;
    return headers;
  }, [adminToken]);

  const loadCodes = useCallback(async (tokenOverride?: string) => {
    setLoading(true);
    setError('');
    try {
      const headers = await buildHeaders(tokenOverride);
      const response = await fetch('/api/invite/admin/codes', {
        headers,
        credentials: 'same-origin',
      });
      if (response.status === 403) {
        setNeedsToken(true);
        setData(null);
        if (tokenOverride) setError('管理密钥无效，请检查 SOP_INVITE_ADMIN_TOKEN 后重试。');
        return;
      }
      const body = await response.json().catch(() => null) as AdminCodesResponse | { error?: string } | null;
      if (!response.ok || !body || !('codes' in body)) {
        setError((body && 'error' in body && body.error) || '加载邀请码列表失败。');
        return;
      }
      setNeedsToken(false);
      setData(body);
    } catch {
      setError('无法连接邀请码管理接口，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes, refreshKey]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey(current => (current === key ? '' : current));
      }, 1800);
    } catch {
      setError('剪贴板写入失败，请手动复制。');
    }
  };

  const inviteLinkFor = (code: string) => `${window.location.origin}/?invite=${encodeURIComponent(code)}`;

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setError('请输入管理密钥。');
      return;
    }
    setAdminToken(trimmed);
    saveStoredAdminToken(trimmed);
    setTokenInput('');
    await loadCodes(trimmed);
  };

  const handleLock = () => {
    setAdminToken('');
    saveStoredAdminToken('');
    setNeedsToken(true);
    setData(null);
    setNotice('');
    setError('');
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const headers = await buildHeaders();
      headers['Content-Type'] = 'application/json';
      const trimmedMax = maxUses.trim();
      const payload: Record<string, unknown> = {
        ...(customCode.trim() ? { code: customCode.trim() } : {}),
        ...(trimmedMax ? { maxUses: Number(trimmedMax) } : { maxUses: null }),
        ...(computeExpiresAt(expiryPreset) ? { expiresAt: computeExpiresAt(expiryPreset) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      };
      const response = await fetch('/api/invite/admin/codes', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({})) as { code?: InviteCodeRecord; error?: string };
      if (!response.ok || !body.code) {
        setError(body.error || '创建邀请码失败。');
        return;
      }
      setCustomCode('');
      setNote('');
      setNotice(`已创建邀请码 ${body.code.code}，可直接复制邀请链接发送。`);
      await loadCodes();
      onCodesChanged?.();
    } catch {
      setError('创建邀请码失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDisable = async (record: InviteCodeRecord) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const headers = await buildHeaders();
      const endpoint = record.disabled
        ? `/api/invite/admin/codes/${encodeURIComponent(record.code)}/enable`
        : `/api/invite/admin/codes/${encodeURIComponent(record.code)}`;
      const response = await fetch(endpoint, {
        method: record.disabled ? 'POST' : 'DELETE',
        headers,
        credentials: 'same-origin',
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(body.error || '更新邀请码状态失败。');
        return;
      }
      setNotice(record.disabled ? `已重新启用 ${record.code}。` : `已停用 ${record.code}。`);
      await loadCodes();
      onCodesChanged?.();
    } catch {
      setError('更新邀请码状态失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleGate = async (nextEnabled: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const headers = await buildHeaders();
      headers['Content-Type'] = 'application/json';
      const response = await fetch('/api/invite/admin/config', {
        method: 'PATCH',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(body.error || '切换门禁状态失败。');
        return;
      }
      setNotice(nextEnabled ? '已开启内测邀请码门禁（实时生效）。' : '已关闭内测邀请码门禁（实时生效）。');
      await loadCodes();
      onCodesChanged?.();
    } catch {
      setError('切换门禁状态失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data && !needsToken) {
    return (
      <div className="ws-card invite-admin-loading">
        <LoaderCircle size={18} className="spin" aria-hidden="true" />
        <span>正在加载邀请码配置…</span>
      </div>
    );
  }

  if (needsToken) {
    return (
      <div className="ws-group">
        <h3>管理员验证</h3>
        <form className="ws-card invite-admin-unlock" onSubmit={handleUnlock}>
          <div className="ws-row">
            <div className="ws-row-copy">
              <strong>输入管理密钥以管理邀请码</strong>
              <small>输入服务端配置的 SOP_INVITE_ADMIN_TOKEN（或将当前账号加入 SOP_LANDING_EDITOR_USER_IDS）。密钥仅暂存在当前标签页会话中。</small>
            </div>
            <span className="ws-badge">需鉴权</span>
          </div>
          <div className="invite-admin-inline-form">
            <input
              className="ws-input"
              type="password"
              value={tokenInput}
              onChange={event => setTokenInput(event.target.value)}
              placeholder="输入 SOP_INVITE_ADMIN_TOKEN"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="ws-btn-primary" disabled={loading}>
              <Unlock size={14} aria-hidden="true" />
              <span>解锁管理</span>
            </button>
          </div>
          {error && <p className="invite-admin-error" role="alert">{error}</p>}
        </form>
      </div>
    );
  }

  return (
    <div className="invite-admin-root">
      {!hideStatusCard && (
      <div className="ws-group">
        <div className="invite-admin-section-head">
          <h3>门禁状态</h3>
          <div className="invite-admin-head-actions">
            <a className="ws-btn" href="/admin/flags">
              <span>独立开关页</span>
            </a>
            <button type="button" className="ws-btn" disabled={loading || busy} onClick={() => { void loadCodes(); }}>
              <RefreshCw size={13} className={loading ? 'spin' : undefined} aria-hidden="true" />
              <span>刷新</span>
            </button>
            {adminToken && (
              <button type="button" className="ws-btn" onClick={handleLock}>
                <Lock size={13} aria-hidden="true" />
                <span>退出管理</span>
              </button>
            )}
          </div>
        </div>

        <div className="ws-card">
          <div className="ws-row">
            <div className="ws-row-copy">
              <strong>邀请码访问门禁</strong>
              <small>
                {data?.enabled
                  ? '已开启：未验证邀请码的访客与未绑定账号会被拦截在门禁页。'
                  : '已关闭：所有访客可直接进入工作台，无需输入邀请码。'}
              </small>
            </div>
            <div className="invite-admin-head-actions">
              <span className={`ws-badge${data?.enabled ? ' is-ok' : ''}`}>
                <ShieldCheck size={12} aria-hidden="true" />
                <span>{data?.enabled ? '已开启' : '已关闭'}</span>
              </span>
              <button
                type="button"
                className="ws-btn"
                disabled={busy}
                onClick={() => { void handleToggleGate(!data?.enabled); }}
              >
                <span>{data?.enabled ? '关闭拦截' : '开启拦截'}</span>
              </button>
            </div>
          </div>

          <div className="invite-admin-stats">
            <div className="invite-admin-stat">
              <span>动态邀请码</span>
              <strong>{data?.codes.length ?? 0}</strong>
            </div>
            <div className="invite-admin-stat">
              <span>环境变量静态码</span>
              <strong>{data?.envCodes.length ?? 0}</strong>
            </div>
            <div className="invite-admin-stat">
              <span>已激活账号</span>
              <strong>{data?.redeemedAccountCount ?? 0}</strong>
            </div>
          </div>
        </div>
      </div>
      )}

      <div className="ws-group">
        <h3>生成新邀请码</h3>
        <form className="ws-card invite-admin-create" onSubmit={handleCreate}>
          <div className="invite-admin-grid">
            <label className="invite-admin-field">
              <span>自定义码（留空自动生成）</span>
              <input
                className="ws-input"
                type="text"
                value={customCode}
                onChange={event => setCustomCode(event.target.value)}
                placeholder="例如 VIP-2026"
                autoComplete="off"
                spellCheck={false}
              />
            </label>

            <label className="invite-admin-field">
              <span>可用次数（留空为不限）</span>
              <input
                className="ws-input"
                type="number"
                min={1}
                step={1}
                value={maxUses}
                onChange={event => setMaxUses(event.target.value)}
                placeholder="不限"
              />
            </label>
          </div>

          <div className="invite-admin-presets">
            <span className="invite-admin-preset-label">快捷次数：</span>
            {(['1', '5', '10', ''] as const).map(val => (
              <button
                key={val || 'unlimited'}
                type="button"
                className={`invite-admin-chip${maxUses === val ? ' is-active' : ''}`}
                onClick={() => setMaxUses(val)}
              >
                {val ? `${val} 次` : '不限'}
              </button>
            ))}
          </div>

          <div className="invite-admin-presets">
            <span className="invite-admin-preset-label">有效期：</span>
            {([
              ['24h', '24 小时'],
              ['7d', '7 天'],
              ['30d', '30 天'],
              ['never', '永久'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`invite-admin-chip${expiryPreset === key ? ' is-active' : ''}`}
                onClick={() => setExpiryPreset(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="invite-admin-field">
            <span>备注（可选）</span>
            <input
              className="ws-input"
              type="text"
              value={note}
              onChange={event => setNote(event.target.value)}
              placeholder="例如：发给内测用户 / 演示专用"
              maxLength={200}
            />
          </label>

          <div className="invite-admin-submit-row">
            <button type="submit" className="ws-btn-primary" disabled={busy}>
              {busy ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
              <span>生成邀请码</span>
            </button>
          </div>

          {notice && <p className="invite-admin-notice" role="status">{notice}</p>}
          {error && <p className="invite-admin-error" role="alert">{error}</p>}
        </form>
      </div>

      <div className="ws-group">
        <h3>动态邀请码列表</h3>
        <div className="ws-card invite-admin-list">
          {!data?.codes.length ? (
            <div className="invite-admin-empty">
              <KeyRound size={16} aria-hidden="true" />
              <span>还没有动态邀请码，点击上方「生成邀请码」即可创建。</span>
            </div>
          ) : (
            data.codes.map(record => {
              const st = codeStatus(record);
              const codeKey = `code:${record.code}`;
              const linkKey = `link:${record.code}`;
              return (
                <div key={record.code} className={`invite-admin-item${record.disabled ? ' is-disabled' : ''}`}>
                  <div className="invite-admin-item-main">
                    <div className="invite-admin-code-row">
                      <code className="invite-admin-code">{record.code}</code>
                      <span className={`invite-admin-pill is-${st.tone}`}>{st.label}</span>
                      <span className="invite-admin-usage">
                        已用 {record.usedCount} / {record.maxUses === null ? '不限' : record.maxUses}
                      </span>
                    </div>
                    <div className="invite-admin-meta">
                      {record.note && <span>{record.note}</span>}
                      <span>创建于 {formatDateTime(record.createdAt)}</span>
                      {record.expiresAt && <span>到期 {formatDateTime(record.expiresAt)}</span>}
                    </div>
                  </div>
                  <div className="invite-admin-item-actions">
                    <button
                      type="button"
                      className="ws-btn"
                      title="复制邀请码"
                      onClick={() => { void copyText(codeKey, record.code); }}
                    >
                      {copiedKey === codeKey ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                      <span>{copiedKey === codeKey ? '已复制' : '复制码'}</span>
                    </button>
                    <button
                      type="button"
                      className="ws-btn"
                      title="复制带邀请码的访问链接"
                      onClick={() => { void copyText(linkKey, inviteLinkFor(record.code)); }}
                    >
                      {copiedKey === linkKey ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
                      <span>{copiedKey === linkKey ? '已复制' : '复制链接'}</span>
                    </button>
                    <button
                      type="button"
                      className={`ws-btn${record.disabled ? '' : ' invite-admin-danger-btn'}`}
                      disabled={busy}
                      onClick={() => { void handleToggleDisable(record); }}
                    >
                      {record.disabled ? <RotateCcw size={13} aria-hidden="true" /> : <Ban size={13} aria-hidden="true" />}
                      <span>{record.disabled ? '启用' : '停用'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {Boolean(data?.envCodes.length) && (
        <div className="ws-group">
          <h3>环境变量静态码（只读）</h3>
          <div className="ws-card invite-admin-list">
            {data!.envCodes.map(code => {
              const linkKey = `env-link:${code}`;
              return (
                <div key={code} className="invite-admin-item">
                  <div className="invite-admin-item-main">
                    <div className="invite-admin-code-row">
                      <code className="invite-admin-code">{code}</code>
                      <span className="invite-admin-pill is-ok">静态配置</span>
                    </div>
                    <div className="invite-admin-meta">
                      <span>来自 SOP_INVITE_CODES 环境变量（不限次数）</span>
                    </div>
                  </div>
                  <div className="invite-admin-item-actions">
                    <button
                      type="button"
                      className="ws-btn"
                      onClick={() => { void copyText(linkKey, inviteLinkFor(code)); }}
                    >
                      {copiedKey === linkKey ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
                      <span>{copiedKey === linkKey ? '已复制' : '复制链接'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
