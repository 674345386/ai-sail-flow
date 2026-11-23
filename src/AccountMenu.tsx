import { useEffect, useId, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  LogOut,
  Mail,
  Pencil,
  Settings,
  Shuffle,
  UserRound,
} from 'lucide-react';
import { authDisplayName, authEmail, authLoginMethod } from './auth';
import { BloubAvatar } from './bloub/BloubAvatar';
import type { BloubAvatarConfig } from './bloub/bloubConfig';
import { useDict } from './i18n';
import { AUTH_TEXT, LANDING } from './landing-i18n';
import './account-menu.css';

export default function AccountMenu({
  user,
  avatarUrl,
  bloub,
  variant = 'workspace',
  theme = 'dark',
  busy = false,
  shuffling = false,
  error = '',
  signInLabel = '登录',
  onOpenAuth,
  onEditProfile,
  onShuffleBloub,
  onOpenConfig,
  onSignOut,
}: {
  user: User | null;
  avatarUrl: string;
  bloub?: BloubAvatarConfig | null;
  variant?: 'workspace' | 'landing';
  theme?: 'dark' | 'light';
  busy?: boolean;
  shuffling?: boolean;
  error?: string;
  signInLabel?: string;
  onOpenAuth: () => void;
  onEditProfile: () => void;
  onShuffleBloub?: () => void;
  onOpenConfig?: () => void;
  onSignOut: () => void;
}) {
  const t = useDict(AUTH_TEXT);
  const landingAccountLabel = useDict(LANDING).nav.account;
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!user) {
      setOpen(false);
      setConfirmSignOut(false);
    }
  }, [user]);

  useEffect(() => {
    if (!open) {
      setConfirmSignOut(false);
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) {
    if (variant === 'landing') {
      return (
        <button type="button" className="landing-account" onClick={onOpenAuth}>
          <UserRound size={16} aria-hidden="true" />
          <span>{signInLabel}</span>
        </button>
      );
    }
    return (
      <button type="button" className="account-chip" onClick={onOpenAuth}>
        <span>
          {bloub ? (
            <BloubAvatar
              size={22}
              shape={bloub.shape}
              color={bloub.color}
              expression={bloub.expression}
              framed
              frozenAt={0}
            />
          ) : (
            <Mail size={14} aria-hidden="true" />
          )}
        </span>
        <span className="account-chip-label">{signInLabel}</span>
      </button>
    );
  }

  const email = authEmail(user);
  const fullName = authDisplayName(user) || email || t.defaultUser;
  const emailPrefix = email.split('@', 1)[0].trim();
  const shortName = fullName === email ? emailPrefix || fullName : fullName;
  const profileName = email && fullName === emailPrefix ? email : fullName;
  const showEmail = Boolean(email) && profileName !== email;
  const methodLabel = t.method(authLoginMethod(user));
  const triggerClass =
    variant === 'landing'
      ? `landing-account account-menu-trigger${open ? ' is-open' : ''}`
      : `account-chip account-menu-trigger${open ? ' is-open' : ''}`;

  return (
    <div className="account-menu-root" ref={rootRef} data-menu-theme={theme}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={showEmail ? `${profileName} (${email})` : profileName}
        onClick={() => setOpen(current => !current)}
      >
        <span className="account-menu-trigger-avatar">
          {bloub ? (
            <BloubAvatar
              size={variant === 'landing' ? 24 : 22}
              shape={bloub.shape}
              color={bloub.color}
              expression={bloub.expression}
              framed
              frozenAt={0}
            />
          ) : (
            <img src={avatarUrl} alt="" />
          )}
        </span>
        <span className="account-menu-trigger-name">{variant === 'landing' ? landingAccountLabel : shortName}</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={`account-menu-caret${open ? ' is-open' : ''}`}
        />
      </button>

      {open && (
        <div
          id={menuId}
          className="account-menu-popover"
          role="menu"
          aria-label={t.account}
        >
          <div className="account-menu-profile">
            <div className="account-menu-avatar">
              {bloub ? (
                <BloubAvatar
                  size={44}
                  shape={bloub.shape}
                  color={bloub.color}
                  expression={bloub.expression}
                  framed
                  followPointer
                  label={t.avatar}
                />
              ) : (
                <img src={avatarUrl} alt={t.avatar} />
              )}
            </div>
            <div className="account-menu-identity">
              <strong title={profileName}>{profileName}</strong>
              {showEmail && <span title={email}>{email}</span>}
              <span>{methodLabel}</span>
            </div>
            <button
              type="button"
              className="account-menu-quick-edit"
              title={t.menu.editProfile}
              aria-label={t.menu.editProfile}
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onEditProfile();
              }}
            >
              <Pencil size={13} aria-hidden="true" />
            </button>
          </div>

          {error && (
            <div className="account-menu-error" role="alert">
              {error}
            </div>
          )}

          <div className="account-menu-section">
            <button
              type="button"
              role="menuitem"
              className="account-menu-item"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onEditProfile();
              }}
            >
              <Pencil size={15} aria-hidden="true" />
              <span>{t.menu.editProfile}</span>
              <ChevronRight size={14} aria-hidden="true" className="account-menu-item-arrow" />
            </button>

            {onShuffleBloub && (
              <button
                type="button"
                role="menuitem"
                className="account-menu-item"
                disabled={busy || shuffling}
                onClick={() => {
                  onShuffleBloub();
                }}
              >
                {shuffling ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Shuffle size={15} aria-hidden="true" />
                )}
                <span>{shuffling ? t.menu.shufflingAvatar : t.menu.shuffleAvatar}</span>
              </button>
            )}

            {onOpenConfig && (
              <button
                type="button"
                role="menuitem"
                className="account-menu-item"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  onOpenConfig();
                }}
              >
                <Settings size={15} aria-hidden="true" />
                <span>工作台与模型配置</span>
                <ChevronRight size={14} aria-hidden="true" className="account-menu-item-arrow" />
              </button>
            )}
          </div>

          <div className="account-menu-divider" role="separator" />

          <div className="account-menu-footer">
            {confirmSignOut ? (
              <div className="account-menu-confirm">
                <span>确认退出登录？</span>
                <div className="account-menu-confirm-actions">
                  <button
                    type="button"
                    className="account-menu-confirm-cancel"
                    disabled={busy}
                    onClick={() => setConfirmSignOut(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="account-menu-confirm-danger"
                    disabled={busy}
                    onClick={() => {
                      setOpen(false);
                      setConfirmSignOut(false);
                      onSignOut();
                    }}
                  >
                    {busy ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : null}
                    确认退出
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                role="menuitem"
                className="account-menu-item is-danger"
                disabled={busy}
                onClick={() => setConfirmSignOut(true)}
              >
                {busy ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <LogOut size={15} aria-hidden="true" />
                )}
                <span>{t.signOut}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
