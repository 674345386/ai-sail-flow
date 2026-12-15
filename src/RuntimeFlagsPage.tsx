import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  LoaderCircle,
  Lock,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Unlock,
} from 'lucide-react';
import { getCachedAuthSession } from './api';
import InviteAdminPanel from './InviteAdminPanel';
import './runtime-flags-page.css';

interface InviteGateConfigState {
  enabled: boolean;
  source: 'runtime' | 'env';
  envDefault: boolean;
  override: boolean | null;
  updatedAt: string | null;
  envCodeCount: number;
  dynamicCodeCount: number;
  activeDynamicCodeCount: number;
  redeemedAccountCount: number;
}

interface AdminConfigResponse {
  inviteGate: InviteGateConfigState;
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

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '未覆盖（沿用环境默认）';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function RuntimeFlagsPage() {
  const [adminToken, setAdminToken] = useState(() => readStoredAdminToken());
  const [tokenInput, setTokenInput] = useState('');
  const [needsToken, setNeedsToken] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [config, setConfig] = useState<InviteGateConfigState | null>(null);
  const [panelRefreshKey, setPanelRefreshKey] = useState(0);

  const buildHeaders = useCallback(async (tokenOverride?: string): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    const session = await getCachedAuthSession();
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const effectiveToken = tokenOverride !== undefined ? tokenOverride : adminToken;
    if (effectiveToken) headers['X-Invite-Admin-Token'] = effectiveToken;
    return headers;
  }, [adminToken]);

  const loadConfig = useCallback(async (tokenOverride?: string) => {
    setLoading(true);
    setError('');
    try {
      const headers = await buildHeaders(tokenOverride);
      const response = await fetch('/api/invite/admin/config', {
        headers,
        credentials: 'same-origin',
      });
      if (response.status === 403) {
        setNeedsToken(true);
        setConfig(null);
        if (tokenOverride) setError('管理密钥无效，请核对 SOP_INVITE_ADMIN_TOKEN 后重试。');
        return;
      }
      const body = await response.json().catch(() => null) as AdminConfigResponse | { error?: string } | null;
      if (!response.ok || !body || !('inviteGate' in body)) {
        setError((body && 'error' in body && body.error) || '加载动态配置失败。');
        return;
      }
      setNeedsToken(false);
      setConfig(body.inviteGate);
    } catch {
      setError('无法连接动态配置接口，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    document.title = '动态配置开关 · AI Creative Lab';
    void loadConfig();
  }, [loadConfig]);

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
    await loadConfig(trimmed);
    setPanelRefreshKey(k => k + 1);
  };

  const handleLock = () => {
    setAdminToken('');
    saveStoredAdminToken('');
    setNeedsToken(true);
    setConfig(null);
    setNotice('');
    setError('');
  };

  const updateInviteGate = async (nextEnabled: boolean | null) => {
    if (saving) return;
    setSaving(true);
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
      const body = await response.json().catch(() => null) as (AdminConfigResponse & { ok?: boolean }) | { error?: string } | null;
      if (!response.ok || !body || !('inviteGate' in body)) {
        setError((body && 'error' in body && body.error) || '更新配置失败。');
        return;
      }
      setConfig(body.inviteGate);
      setPanelRefreshKey(k => k + 1);
      if (nextEnabled === null) {
        setNotice(`已恢复环境变量默认（当前：${body.inviteGate.enabled ? '开启' : '关闭'}）。`);
      } else {
        setNotice(nextEnabled ? '已开启内测邀请码拦截，实时生效。' : '已关闭内测邀请码拦截，访客现可直接访问工作台。');
      }
    } catch {
      setError('更新配置失败，请检查网络连接。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rfp-shell" data-ws-theme="dark">
      <header className="rfp-topbar">
        <div className="rfp-topbar-inner">
          <div className="rfp-brand">
            <span className="rfp-brand-mark" aria-hidden="true">
              <SlidersHorizontal size={15} />
            </span>
            <div className="rfp-brand-copy">
              <strong>动态配置开关</strong>
              <span className="rfp-route-tag">/admin/flags</span>
            </div>
          </div>

          <div className="rfp-topbar-actions">
            {!needsToken && (
              <button
                type="button"
                className="rfp-btn"
                disabled={loading || saving}
                onClick={() => {
                  void loadConfig();
                  setPanelRefreshKey(k => k + 1);
                }}
              >
                <RefreshCw size={13} className={loading ? 'spin' : undefined} aria-hidden="true" />
                <span>刷新</span>
              </button>
            )}
            {adminToken && !needsToken && (
              <button type="button" className="rfp-btn" onClick={handleLock}>
                <Lock size={13} aria-hidden="true" />
                <span>退出管理</span>
              </button>
            )}
            <a className="rfp-btn" href="/">
              <ArrowLeft size={13} aria-hidden="true" />
              <span>返回工作台</span>
            </a>
          </div>
        </div>
      </header>

      <main className="rfp-main">
        {loading && !config && !needsToken ? (
          <section className="rfp-card rfp-loading">
            <LoaderCircle size={18} className="spin" aria-hidden="true" />
            <span>正在读取运行时配置…</span>
          </section>
        ) : needsToken ? (
          <section className="rfp-card rfp-unlock-card">
            <div className="rfp-card-head">
              <div>
                <h1>管理员验证</h1>
                <p>
                  输入服务端 <code>SOP_INVITE_ADMIN_TOKEN</code> 解锁动态配置开关（如已使用管理员账号登录，刷新即可自动通过）。密钥仅暂存在当前标签页会话中。
                </p>
              </div>
              <span className="rfp-pill is-muted">需鉴权</span>
            </div>

            <form className="rfp-unlock-form" onSubmit={handleUnlock}>
              <input
                className="rfp-input"
                type="password"
                value={tokenInput}
                onChange={event => setTokenInput(event.target.value)}
                placeholder="输入 SOP_INVITE_ADMIN_TOKEN"
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              <button type="submit" className="rfp-btn-primary" disabled={loading}>
                <Unlock size={14} aria-hidden="true" />
                <span>解锁配置</span>
              </button>
            </form>

            {error && <p className="rfp-feedback is-error" role="alert">{error}</p>}
          </section>
        ) : config ? (
          <>
            <section className="rfp-section">
              <div className="rfp-section-head">
                <div>
                  <h1>运行时功能开关</h1>
                  <p>修改后立即写入持久化配置并全站生效，无需重启容器；本页面不受内测门禁拦截。</p>
                </div>
              </div>

              <div className="rfp-card rfp-flag-card">
                <div className="rfp-flag-row">
                  <div className="rfp-flag-info">
                    <div className="rfp-flag-title-row">
                      <Shield size={16} className="rfp-flag-icon" aria-hidden="true" />
                      <h2>内测邀请码门禁</h2>
                      <code className="rfp-flag-key">invite_gate</code>
                      <span className={`rfp-status-pill ${config.enabled ? 'is-on' : 'is-off'}`}>
                        <span className="rfp-status-dot" aria-hidden="true" />
                        <span>{config.enabled ? '已开启拦截' : '已关闭 · 开放访问'}</span>
                      </span>
                    </div>
                    <p className="rfp-flag-desc">
                      {config.enabled
                        ? '当前仅放行已验证邀请码的访客与已激活账号，其余用户进入工作台前会看到受邀内测弹窗。'
                        : '当前已关闭内测拦截，所有访客可直接进入工作台，不校验邀请码。'}
                    </p>
                  </div>

                  <div className="rfp-flag-control">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.enabled}
                      aria-label={config.enabled ? '关闭内测邀请码门禁' : '开启内测邀请码门禁'}
                      className={`rfp-switch${config.enabled ? ' is-checked' : ''}`}
                      disabled={saving}
                      onClick={() => { void updateInviteGate(!config.enabled); }}
                    >
                      <span className="rfp-switch-thumb" />
                    </button>
                    <span className="rfp-switch-label">{saving ? '保存中…' : config.enabled ? 'ON' : 'OFF'}</span>
                  </div>
                </div>

                {(notice || error) && (
                  <p className={`rfp-feedback ${error ? 'is-error' : 'is-ok'}`} role={error ? 'alert' : 'status'}>
                    {error || notice}
                  </p>
                )}

                <div className="rfp-meta-bar">
                  <div className="rfp-meta-items">
                    <span>
                      生效来源：<strong>{config.source === 'runtime' ? '运行时动态覆盖' : '环境变量默认'}</strong>
                    </span>
                    <span>
                      环境默认：<code>{config.envDefault ? 'ON' : 'OFF'}</code>
                    </span>
                    <span>
                      最近切换：<code>{formatTimestamp(config.updatedAt)}</code>
                    </span>
                  </div>

                  {config.source === 'runtime' && (
                    <button
                      type="button"
                      className="rfp-link-btn"
                      disabled={saving}
                      onClick={() => { void updateInviteGate(null); }}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>恢复环境变量默认</span>
                    </button>
                  )}
                </div>

                <div className="rfp-metrics">
                  <div className="rfp-metric">
                    <span>动态邀请码（可用 / 总数）</span>
                    <strong>{config.activeDynamicCodeCount} / {config.dynamicCodeCount}</strong>
                  </div>
                  <div className="rfp-metric">
                    <span>环境变量静态码</span>
                    <strong>{config.envCodeCount}</strong>
                  </div>
                  <div className="rfp-metric">
                    <span>已激活账号</span>
                    <strong>{config.redeemedAccountCount}</strong>
                  </div>
                </div>
              </div>
            </section>

            <section className="rfp-section">
              <div className="rfp-section-head">
                <div>
                  <h2>邀请码管理</h2>
                  <p>按需生成、复制或停用动态邀请码；即使当前处于关闭状态，也可提前准备邀请码。</p>
                </div>
              </div>

              <div className="rfp-embedded-panel">
                <InviteAdminPanel
                  hideStatusCard
                  refreshKey={panelRefreshKey}
                  onCodesChanged={() => { void loadConfig(); }}
                />
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
