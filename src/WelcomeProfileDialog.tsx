import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import type { User } from '@supabase/supabase-js';
import { Check, Image as ImageIcon, LoaderCircle, Mail, Palette, Shuffle, Sparkles, Upload, X } from 'lucide-react';
import { authDisplayName, authEmail, authLoginMethod } from './auth';
import { BloubAvatar } from './bloub/BloubAvatar';
import { BloubCustomizer } from './bloub/BloubCustomizer';
import { DEFAULT_BLOUB_CONFIG, readStoredBloubConfig, type BloubAvatarConfig } from './bloub/bloubConfig';
import { COLORS, SHAPES } from './bloub/bot/skins';
import { EXPRESSIONS } from './bloub/bot/expressions';
import { defaultAvatars, prepareAvatar, savedBloubConfig, saveUserProfile, type AvatarChoice } from './userProfile';
import './welcome-profile.css';

type AvatarTab = 'bloub' | 'palette' | 'upload';

function initialEditableName(user: User, firstRun: boolean): string {
  const current = authDisplayName(user);
  const email = authEmail(user);
  if (firstRun && email && current === email) {
    return email.split('@')[0]?.trim() || current;
  }
  return current;
}

function sameBloub(a: BloubAvatarConfig | null, b: BloubAvatarConfig | null): boolean {
  if (!a || !b) return a === b;
  return a.shape === b.shape && a.color === b.color && a.expression === b.expression;
}

export default function WelcomeProfileDialog({
  user,
  avatarUrl,
  firstRun,
  theme = 'dark',
  onComplete,
  onCancel,
}: {
  user: User;
  avatarUrl: string;
  firstRun: boolean;
  theme?: 'dark' | 'light';
  onComplete: (user: User) => void;
  onCancel: () => void;
}) {
  const existingBloub = useMemo(() => savedBloubConfig(user), [user]);
  const existingPreset = useMemo(
    () => defaultAvatars.find(item => item.url === user.user_metadata?.avatar_url)?.id || '',
    [user],
  );
  const hasCustomImage = !existingBloub && !existingPreset && Boolean(user.user_metadata?.avatar_path || user.user_metadata?.avatar_url);

  const initialName = useMemo(() => initialEditableName(user, firstRun), [user, firstRun]);
  const initialTab: AvatarTab = firstRun || existingBloub ? 'bloub' : existingPreset ? 'palette' : hasCustomImage ? 'upload' : 'bloub';
  const initialBloub = useMemo(
    () => existingBloub || readStoredBloubConfig() || DEFAULT_BLOUB_CONFIG,
    [existingBloub],
  );
  const initialPaletteId = existingPreset || defaultAvatars[0]!.id;

  const [name, setName] = useState(initialName);
  const [avatarTab, setAvatarTab] = useState<AvatarTab>(initialTab);
  const [bloub, setBloub] = useState<BloubAvatarConfig>(initialBloub);
  const [selectedPalette, setSelectedPalette] = useState(initialPaletteId);
  const [upload, setUpload] = useState<Blob | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dialog = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;

  const uploadedUrl = useMemo(() => (upload ? URL.createObjectURL(upload) : ''), [upload]);
  useEffect(() => () => { if (uploadedUrl) URL.revokeObjectURL(uploadedUrl); }, [uploadedUrl]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !firstRun && !saving.current) {
        event.preventDefault();
        cancel.current();
      }
      if (event.key !== 'Tab') return;
      const nodes = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="file"])') || [])];
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, [firstRun]);

  const palettePreviewUrl = defaultAvatars.find(item => item.id === selectedPalette)?.url || defaultAvatars[0]!.url;
  const uploadPreviewUrl = uploadedUrl || (hasCustomImage ? avatarUrl : '');
  const activeImagePreview = avatarTab === 'upload' ? (uploadPreviewUrl || palettePreviewUrl) : palettePreviewUrl;

  const isDirty = useMemo(() => {
    if (firstRun) return true;
    if (name.trim() !== initialName.trim()) return true;
    if (avatarTab !== initialTab) {
      if (avatarTab === 'upload' && !upload && !hasCustomImage) return false;
      return true;
    }
    if (avatarTab === 'bloub') return !sameBloub(bloub, existingBloub);
    if (avatarTab === 'palette') return selectedPalette !== existingPreset;
    if (avatarTab === 'upload') return Boolean(upload);
    return false;
  }, [firstRun, name, initialName, avatarTab, initialTab, bloub, existingBloub, selectedPalette, existingPreset, upload, hasCustomImage]);

  const shuffleBloub = () => {
    if (busy) return;
    const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)]!.id;
    const color = COLORS[Math.floor(Math.random() * COLORS.length)]!.id;
    const expression = EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)]!.id;
    setBloub({ shape, color, expression });
  };

  const chooseUpload = async (file?: File) => {
    if (!file || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      setUpload(await prepareAvatar(file));
      setAvatarTab('upload');
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像处理失败，请重试。');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void chooseUpload(file);
  };

  const save = async () => {
    if (saving.current || !name.trim()) return;
    if (!firstRun && !isDirty) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      let avatar: AvatarChoice;
      if (avatarTab === 'bloub') {
        avatar = { kind: 'bloub', bloub };
      } else if (avatarTab === 'palette') {
        avatar = { kind: 'preset', url: palettePreviewUrl };
      } else if (upload) {
        avatar = { kind: 'upload', blob: upload };
      } else if (hasCustomImage) {
        avatar = { kind: 'existing' };
      } else {
        setError('请先上传一张图片，或切换到动态 Bloub / 默认色盘。');
        saving.current = false;
        setBusy(false);
        return;
      }
      onComplete(await saveUserProfile(user, name, avatar));
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试。');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const email = authEmail(user);
  const methodLabel = authLoginMethod(user);
  const chipPreviewName = name.trim() || (email ? email.split('@')[0] : '未命名');
  const submitDisabled = busy || !name.trim() || (!firstRun && !isDirty) || (avatarTab === 'upload' && !upload && !hasCustomImage);

  return createPortal(
    <div
      className="profile-editor-backdrop"
      data-profile-theme={theme}
      onClick={event => {
        if (event.target === event.currentTarget && !firstRun && !busy) onCancel();
      }}
    >
      <form
        className={`profile-editor-modal${firstRun ? ' is-first-run' : ''}`}
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-editor-title"
        aria-busy={busy}
        onSubmit={event => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="profile-editor-header">
          <div>
            <h1 id="profile-editor-title">{firstRun ? '欢迎使用 AI Creative Lab' : '个人资料与头像'}</h1>
            <p>
              {firstRun
                ? '设置你的昵称和动态 Bloub 头像，让创作空间更有你的风格。'
                : '修改你的显示名称与头像，保存后将同步到顶栏与 Agent。'}
            </p>
          </div>
          {!firstRun && (
            <button
              className="profile-editor-close"
              type="button"
              aria-label="关闭个人资料"
              disabled={busy}
              onClick={onCancel}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="profile-editor-body">
          <aside className="profile-editor-stage" aria-label="资料实时预览">
            <div className="profile-stage-preview">
              <div className="profile-stage-portrait">
                {avatarTab === 'bloub' ? (
                  <BloubAvatar
                    size={92}
                    shape={bloub.shape}
                    color={bloub.color}
                    expression={bloub.expression}
                    framed
                    followPointer
                    label="当前选择的 Bloub 动态头像"
                  />
                ) : (
                  <img src={activeImagePreview} alt="当前选择的头像" />
                )}
              </div>

              {avatarTab === 'bloub' ? (
                <button
                  type="button"
                  className="profile-stage-action"
                  disabled={busy}
                  onClick={shuffleBloub}
                >
                  <Shuffle size={12} aria-hidden="true" />
                  <span>随机搭配</span>
                </button>
              ) : avatarTab === 'upload' ? (
                <button
                  type="button"
                  className="profile-stage-action"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  <Upload size={12} aria-hidden="true" />
                  <span>{uploadPreviewUrl ? '更换图片' : '选择图片'}</span>
                </button>
              ) : null}

              <div className="profile-live-chip-wrap" aria-hidden="true">
                <span className="profile-live-chip-label">顶栏显示预览</span>
                <div className="profile-live-chip">
                  <span className="profile-live-chip-avatar">
                    {avatarTab === 'bloub' ? (
                      <BloubAvatar
                        size={20}
                        shape={bloub.shape}
                        color={bloub.color}
                        expression={bloub.expression}
                        framed
                        frozenAt={0}
                      />
                    ) : (
                      <img src={activeImagePreview} alt="" />
                    )}
                  </span>
                  <span className="profile-live-chip-name">{chipPreviewName}</span>
                </div>
              </div>
            </div>

            <div className="profile-stage-fields">
              <label className="profile-name-field">
                <span>显示名称</span>
                <input
                  value={name}
                  maxLength={64}
                  autoComplete="nickname"
                  placeholder="输入你的昵称"
                  disabled={busy}
                  required
                  onChange={event => setName(event.target.value)}
                />
              </label>

              {email && (
                <div className="profile-account-meta">
                  <div className="profile-account-email" title={email}>
                    <Mail size={13} aria-hidden="true" />
                    <span>{email}</span>
                  </div>
                  <span className="profile-account-badge">{methodLabel}</span>
                </div>
              )}
            </div>
          </aside>

          <section className="profile-editor-controls" aria-label="头像定制">
            <div className="profile-avatar-tabs" role="tablist" aria-label="头像类型">
              <button
                type="button"
                role="tab"
                aria-selected={avatarTab === 'bloub'}
                className={avatarTab === 'bloub' ? 'is-active' : ''}
                disabled={busy}
                onClick={() => setAvatarTab('bloub')}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>动态 Bloub</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={avatarTab === 'palette'}
                className={avatarTab === 'palette' ? 'is-active' : ''}
                disabled={busy}
                onClick={() => setAvatarTab('palette')}
              >
                <Palette size={13} aria-hidden="true" />
                <span>默认色盘</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={avatarTab === 'upload'}
                className={avatarTab === 'upload' ? 'is-active' : ''}
                disabled={busy}
                onClick={() => setAvatarTab('upload')}
              >
                <ImageIcon size={13} aria-hidden="true" />
                <span>自定义图片</span>
              </button>
            </div>

            <div className="profile-controls-panel">
              {avatarTab === 'bloub' && (
                <BloubCustomizer value={bloub} onChange={setBloub} disabled={busy} />
              )}

              {avatarTab === 'palette' && (
                <div className="profile-palette-panel">
                  <p className="profile-panel-caption">选择一款极简色盘作为静态头像</p>
                  <div className="profile-avatar-grid">
                    {defaultAvatars.map(avatar => {
                      const active = selectedPalette === avatar.id;
                      return (
                        <button
                          key={avatar.id}
                          type="button"
                          className={active ? 'is-selected' : ''}
                          aria-label={avatar.name}
                          aria-pressed={active}
                          title={avatar.name}
                          disabled={busy}
                          onClick={() => setSelectedPalette(avatar.id)}
                        >
                          <img src={avatar.url} alt="" />
                          {active && (
                            <span className="profile-avatar-check">
                              <Check size={11} strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {avatarTab === 'upload' && (
                <div className="profile-upload-panel">
                  <button
                    type="button"
                    className={`profile-upload-dropzone${dragOver ? ' is-dragover' : ''}`}
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                    onDragOver={event => {
                      event.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                  >
                    {uploadPreviewUrl ? (
                      <img src={uploadPreviewUrl} alt="已上传的头像预览" className="profile-upload-thumb" />
                    ) : (
                      <span className="profile-upload-icon">
                        <Upload size={22} aria-hidden="true" />
                      </span>
                    )}
                    <strong>{uploadPreviewUrl ? '点击或拖拽替换头像图片' : '点击或拖拽图片到此处上传'}</strong>
                    <span>支持 JPG、PNG、WebP 格式，自动居中裁剪，最大 5 MB</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        <input
          type="file"
          ref={fileInput}
          hidden
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void chooseUpload(file);
          }}
        />

        <footer className="profile-editor-footer">
          <div className="profile-footer-status">
            {error ? (
              <span className="profile-editor-error" role="alert">{error}</span>
            ) : !firstRun ? (
              <span className={`profile-dirty-hint${isDirty ? ' is-dirty' : ''}`}>
                {isDirty ? '有未保存的更改' : '当前资料已是最新'}
              </span>
            ) : null}
          </div>
          <div className="profile-editor-actions">
            {!firstRun && (
              <button type="button" className="profile-btn-cancel" disabled={busy} onClick={onCancel}>
                取消
              </button>
            )}
            <button className="profile-btn-submit" type="submit" disabled={submitDisabled}>
              {busy && <LoaderCircle size={15} className="spin" aria-hidden="true" />}
              <span>{busy ? '正在保存…' : firstRun ? '完成，开始创作' : '保存资料'}</span>
            </button>
          </div>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
