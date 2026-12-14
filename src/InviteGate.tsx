import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, X } from 'lucide-react';
import { getCachedAuthSession } from './api';
import { useDict, type Dict } from './i18n';
import './invite-gate.css';

const BRAND_MARK = '/assets/brand/sail-mark-dark-bold.svg';

const INVITE_COPY: Dict<{
  badge: string;
  closeLabel: string;
  title: string;
  subtitle: string;
  waveStatus: string;
  label: string;
  codeTag: string;
  placeholder: string;
  submit: string;
  verifying: string;
  dismiss: string;
  emptyError: string;
  networkError: string;
  footnote: string;
}> = {
  'zh-CN': {
    badge: '受邀内测 · Invite Only',
    closeLabel: '关闭邀请码弹窗',
    title: '创作工作台正在受邀内测中',
    subtitle: '感谢你的关注与耐心等待。我们正在细致打磨每一处创作体验，目前仅面向受邀创作者小范围开放；体验名额将分批陆续释出，很快就会与大家正式见面。',
    waveStatus: '内测通道运行中 · 公测席位分批释放',
    label: '已有内测邀请码？',
    codeTag: 'CODE',
    placeholder: '输入邀请码，例如 LAB-XXXX-XXXX',
    submit: '验证并进入',
    verifying: '正在验证…',
    dismiss: '先逛逛首页',
    emptyError: '请输入邀请码后再试。',
    networkError: '无法连接验证服务，请稍后重试。',
    footnote: '暂未收到邀请码也别着急，敬请期待下一批开放；已收到专属邀请链接的用户，直接打开即可自动完成验证。',
  },
  en: {
    badge: 'Private Beta · Invite Only',
    closeLabel: 'Close invite dialog',
    title: 'The studio is in invite-only beta',
    subtitle: 'Thank you for your interest and patience. We are carefully refining the creative experience with a small wave of early testers, and will open more seats soon.',
    waveStatus: 'Private beta active · Rolling access in waves',
    label: 'Already have an invite code?',
    codeTag: 'CODE',
    placeholder: 'Enter code, e.g. LAB-XXXX-XXXX',
    submit: 'Verify & Enter',
    verifying: 'Verifying…',
    dismiss: 'Keep exploring',
    emptyError: 'Please enter an invite code.',
    networkError: 'Unable to reach verification service. Please try again.',
    footnote: 'No code yet? Hang tight—more waves are on the way. Direct invite links verify automatically.',
  },
};

export function readUrlInviteCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('invite') || params.get('code') || '').trim();
  } catch {
    return '';
  }
}

export function stripUrlInviteCode(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('invite') && !url.searchParams.has('code')) return;
    url.searchParams.delete('invite');
    url.searchParams.delete('code');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* ignore */
  }
}

export async function verifyInviteCodeRequest(rawCode: string): Promise<{ ok: boolean; error?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const session = await getCachedAuthSession();
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  const response = await fetch('/api/invite/verify', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({ code: rawCode.trim() }),
  });
  const data = await response.json().catch(() => ({})) as { verified?: boolean; error?: string };
  if (!response.ok || !data?.verified) {
    return { ok: false, error: typeof data?.error === 'string' && data.error ? data.error : undefined };
  }
  return { ok: true };
}

export interface InviteGateProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  initialCode?: string;
  initialError?: string;
}

export default function InviteGate({
  open,
  onClose,
  onVerified,
  initialCode = '',
  initialError = '',
}: InviteGateProps) {
  const copy = useDict(INVITE_COPY);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (initialCode) setCode(initialCode);
    setError(initialError);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, initialCode, initialError]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busy, onClose]);

  const verify = useCallback(async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      setError(copy.emptyError);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await verifyInviteCodeRequest(trimmed);
      if (!result.ok) {
        setError(result.error || copy.networkError);
        inputRef.current?.focus();
        return;
      }
      stripUrlInviteCode();
      onVerified();
    } catch {
      setError(copy.networkError);
    } finally {
      setBusy(false);
    }
  }, [copy.emptyError, copy.networkError, onVerified]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    void verify(code);
  };

  if (!open) return null;

  return createPortal(
    <div
      className="invite-modal-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="invite-modal-frame">
        <i className="invite-reticle tl" aria-hidden="true" />
        <i className="invite-reticle tr" aria-hidden="true" />
        <i className="invite-reticle bl" aria-hidden="true" />
        <i className="invite-reticle br" aria-hidden="true" />

        <section
          className="invite-modal-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-modal-heading"
          aria-describedby="invite-modal-desc"
        >
          <div className="invite-modal-prism" aria-hidden="true">
            <div className="invite-prism-beam" />
            <div className="invite-prism-caustic" />
            <div className="invite-prism-grain" />
          </div>
          <div className="invite-modal-top-edge" aria-hidden="true" />

          <header className="invite-modal-header">
            <div className="invite-modal-brand-group">
              <span className="invite-modal-brand">
                <img src={BRAND_MARK} alt="" width={20} height={20} />
                <span>AI Creative Lab</span>
              </span>
              <span className="invite-modal-badge">
                <span className="invite-prism-led" aria-hidden="true" />
                <span>{copy.badge}</span>
              </span>
            </div>

            <button
              type="button"
              className="invite-modal-close"
              onClick={onClose}
              disabled={busy}
              aria-label={copy.closeLabel}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </header>

          <div className="invite-modal-body">
            <h2 id="invite-modal-heading" className="invite-modal-title">{copy.title}</h2>
            <p id="invite-modal-desc" className="invite-modal-subtitle">{copy.subtitle}</p>

            <div className="invite-modal-wave" role="status">
              <span className="invite-wave-pulse" aria-hidden="true" />
              <span>{copy.waveStatus}</span>
            </div>

            <form className="invite-modal-form" onSubmit={handleSubmit} noValidate>
              <label className="invite-modal-field">
                <span className="invite-modal-label">{copy.label}</span>
                <div className={`invite-modal-input-wrap${error ? ' has-error' : ''}`}>
                  <span className="invite-modal-code-tag" aria-hidden="true">{copy.codeTag}</span>
                  <input
                    ref={inputRef}
                    type="text"
                    value={code}
                    onChange={event => {
                      setCode(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder={copy.placeholder}
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    disabled={busy}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'invite-modal-error' : undefined}
                  />
                </div>
              </label>

              {error && (
                <p id="invite-modal-error" className="invite-modal-error" role="alert">
                  {error}
                </p>
              )}

              <div className="invite-modal-actions">
                <button type="submit" className="invite-modal-submit" disabled={busy}>
                  <span className="invite-submit-sheen" aria-hidden="true" />
                  <span className="invite-submit-content">
                    <span className="invite-prism-led" aria-hidden="true" />
                    <span>{busy ? copy.verifying : copy.submit}</span>
                    <span className="invite-submit-keycap" aria-hidden="true">
                      {busy ? <LoaderCircle size={12} className="spin" /> : 'RUN ↵'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="invite-modal-dismiss"
                  onClick={onClose}
                  disabled={busy}
                >
                  {copy.dismiss}
                </button>
              </div>
            </form>

            <p className="invite-modal-footnote">{copy.footnote}</p>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
