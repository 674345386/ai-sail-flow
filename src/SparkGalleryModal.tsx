import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { User } from '@supabase/supabase-js';
import { useLibrary } from './AssetLibrary';
import { libraryFile } from './mediaLibrary';
import SparkTemplateCard from './SparkTemplateCard';
import { asTemplate, templateAspect, type GalleryItem } from './spark-templates';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  LoaderCircle,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Video as VideoIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { promptMediaAccept, promptMediaKind } from '../shared/prompt-media';
import {
  SPARK_ITEMS,
  SPARK_TABS,
  prewarmSparkAssets,
  type SparkRemixLevel,
  type SparkRemixTier,
  type SparkTabId,
} from './spark-gallery-data';
import './spark-gallery-modal.css';

interface ExtraAttachment {
  id: string;
  file: File;
  kind: 'image' | 'video' | 'audio';
  previewUrl: string;
}

interface SparkGalleryModalProps {
  open: boolean;
  initialItemId?: string;
  onClose: () => void;
  user: User | null;
  canUpload: boolean;
  onRequestAccess: () => void;
  onExecutePrompt: (prompt: string, files: File[], libraryId?: string) => void;
}

function renderTierText(tier: SparkRemixTier, slotValues: Record<string, string>): string {
  return tier.template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const chosen = slotValues[key];
    if (chosen) return chosen;
    const slot = tier.slots.find(s => s.key === key);
    return slot?.options[0] ?? key;
  });
}

function splitTemplateTokens(template: string): Array<{ type: 'text'; value: string } | { type: 'slot'; key: string }> {
  const parts: Array<{ type: 'text'; value: string } | { type: 'slot'; key: string }> = [];
  let cursor = 0;
  const regex = /\{(\w+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(template)) !== null) {
    if (match.index > cursor) {
      parts.push({ type: 'text', value: template.slice(cursor, match.index) });
    }
    parts.push({ type: 'slot', key: match[1] });
    cursor = match.index + match[0].length;
  }
  if (cursor < template.length) {
    parts.push({ type: 'text', value: template.slice(cursor) });
  }
  return parts;
}

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

async function fetchSparkItemAsFile(item: GalleryItem): Promise<File> {
  const targetSrc = item.type === 'video' ? (item.fullSrc || item.src) : item.src;
  const response = await fetch(targetSrc);
  if (!response.ok) throw new Error('参考素材加载失败，请稍后重试。');
  const blob = await response.blob();
  const ext = item.type === 'video' ? 'mp4' : 'webp';
  const mime = item.type === 'video' ? (blob.type || 'video/mp4') : (blob.type || 'image/webp');
  const safeName = `${item.id}.${ext}`;
  return new File([blob], safeName, { type: mime });
}

export default function SparkGalleryModal({
  open,
  initialItemId,
  onClose,
  user,
  canUpload,
  onRequestAccess,
  onExecutePrompt,
}: SparkGalleryModalProps) {
  const [activeTab, setActiveTab] = useState<SparkTabId>('Featured');
  const [activeId, setActiveId] = useState<string | undefined>(initialItemId);
  const [imageAspects, setImageAspects] = useState<Record<string, GalleryItem['aspect']>>({});
  const [zoomedItem, setZoomedItem] = useState<GalleryItem | null>(null);
  const [lightboxMuted, setLightboxMuted] = useState(false);
  const [lightboxPaused, setLightboxPaused] = useState(false);
  const [lightboxBuffering, setLightboxBuffering] = useState(false);
  const [lightboxCurrentTime, setLightboxCurrentTime] = useState(0);
  const [lightboxDuration, setLightboxDuration] = useState(0);

  // Interactive Composer & Reference State
  const [promptInput, setPromptInput] = useState('');
  const [detached, setDetached] = useState(false);
  const [extraFiles, setExtraFiles] = useState<ExtraAttachment[]>([]);
  const [remixOpen, setRemixOpen] = useState(true);
  const [remixLevel, setRemixLevel] = useState<SparkRemixLevel>('L1');
  const [slotIndexMap, setSlotIndexMap] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [dockError, setDockError] = useState('');

  // Dual-buffer GPU ambient glow layers
  const [ambientLayerA, setAmbientLayerA] = useState('');
  const [ambientLayerB, setAmbientLayerB] = useState('');
  const [ambientShowA, setAmbientShowA] = useState(true);
  const ambientToggleRef = useRef(true);
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const lightboxVideoRef = useRef<HTMLVideoElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const wheelAccumRef = useRef(0);
  const wheelLastEventAtRef = useRef(0);
  const wheelLastStepAtRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { items: templates, nextCursor, loading, loadMore, warning } = useLibrary(user, 'template', '', 'recent', open && canUpload);
  // Keep the selected card stable as the user's templates arrive or change order.
  // The empty first slot is the upload button, never a media reference.
  const items = useMemo<Array<GalleryItem | undefined>>(() => {
    if (activeTab === 'Featured') return [undefined, ...templates.map(asTemplate), ...SPARK_ITEMS.filter(i => i.featured)];
    return SPARK_ITEMS.filter(i => i.category === activeTab);
  }, [activeTab, templates]);
  const activeIdx = Math.max(0, items.findIndex(item => item?.id === activeId));
  const activeItem = items[activeIdx];
  const cardAttached = !!activeItem && !detached;
  useEffect(() => {
    if (activeItem?.media && activeIdx >= templates.length - 2 && nextCursor && !loading && !warning) loadMore();
  }, [activeIdx, activeItem, templates.length, nextCursor, loading, warning, loadMore]);

  // Cleanup object URLs for extra local uploads
  const clearExtraFiles = useCallback(() => {
    setExtraFiles(prev => {
      prev.forEach(item => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  }, []);

  // Sync initial item when opening from a specific video or card
  useEffect(() => {
    if (!open) return;
    prewarmSparkAssets();
    setZoomedItem(null);
    setLightboxMuted(false);
    setLightboxPaused(false);
    setLightboxBuffering(false);
    setLightboxCurrentTime(0);
    setLightboxDuration(0);
    setDetached(false);
    setRemixOpen(true);
    setDockError('');
    setSubmitting(false);
    setRemixLevel('L1');
    setSlotIndexMap({});
    setPromptInput('');
    clearExtraFiles();

    const match = SPARK_ITEMS.find(item => item.id === initialItemId);
    setActiveTab(match && !match.featured ? match.category : 'Featured');
    setActiveId(match?.id);
  }, [open, initialItemId, clearExtraFiles]);

  // Re-attach newly focused card & reset slot choices when switching cards
  useEffect(() => {
    if (!open) return;
    setDetached(false);
    setDockError('');
    setSlotIndexMap({});
  }, [open, activeItem?.id]);

  // Auto-resize prompt textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(92, Math.max(28, el.scrollHeight))}px`;
  }, [promptInput, open]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    const trigger = document.activeElement;
    document.body.style.overflow = 'hidden';
    backdropRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  // Dual-buffer radial ambient color sync
  useEffect(() => {
    if (!open) return;
    const rgb = activeItem?.ambientRgb;
    const bg = rgb
      ? `radial-gradient(ellipse 84% 78% at 50% 42%, rgba(${rgb}, 0.74) 0%, rgba(${rgb}, 0.40) 44%, rgba(${rgb}, 0.14) 76%, rgba(8, 10, 18, 0.96) 100%)`
      : 'radial-gradient(ellipse 54% 66% at 50% 76%, #574785 0%, transparent 84%), radial-gradient(ellipse at 24% 12%, #2c4a7a, transparent 68%), radial-gradient(ellipse at 81% 28%, #353d76, #0a1229 76%)';
    const nextA = !ambientToggleRef.current;
    ambientToggleRef.current = nextA;
    if (nextA) {
      setAmbientLayerA(bg);
      setAmbientShowA(true);
    } else {
      setAmbientLayerB(bg);
      setAmbientShowA(false);
    }
  }, [open, activeItem?.ambientRgb]);

  // Sync active preview video autoplay (always muted) and pause while lightbox is open
  useEffect(() => {
    if (!open) return;
    videoRefs.current.forEach((video, id) => {
      if (!zoomedItem && activeItem?.type === 'video' && id === activeItem.id) {
        video.muted = true;
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [open, zoomedItem, activeItem?.id, activeItem?.type]);

  // Keep lightbox full video mute state in sync
  useEffect(() => {
    const vid = lightboxVideoRef.current;
    if (vid) vid.muted = lightboxMuted;
  }, [lightboxMuted, zoomedItem?.id]);

  const openLightbox = useCallback((item: GalleryItem) => {
    setLightboxMuted(false);
    setLightboxPaused(false);
    setLightboxBuffering(item.type === 'video');
    setLightboxCurrentTime(0);
    setLightboxDuration(0);
    setZoomedItem(item);
  }, []);

  const toggleLightboxVideoPlay = useCallback(() => {
    const vid = lightboxVideoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, []);

  const step = useCallback((delta: number) => {
    setZoomedItem(null);
    setActiveId(current => {
      const index = Math.max(0, items.findIndex(item => item?.id === current));
      return items[(index + delta + items.length) % items.length]?.id;
    });
  }, [items]);

  // Mouse wheel & trackpad swipe to switch cards (simple, reliable across macOS/Windows mouse wheels & trackpads)
  useEffect(() => {
    if (!open) return;
    wheelAccumRef.current = 0;
    wheelLastEventAtRef.current = 0;
    wheelLastStepAtRef.current = 0;

    const onWheel = (e: WheelEvent) => {
      if (zoomedItem || items.length <= 1 || e.ctrlKey) return;
      const targetEl = e.target instanceof Element
        ? e.target
        : e.target instanceof Node
          ? e.target.parentElement
          : null;
      if (targetEl?.closest('.sg-lightbox')) return;

      // Only yield to native scrolling when hovering an actually overflowing prompt textarea
      const scrollableInput = targetEl?.closest('.sg-input') as HTMLTextAreaElement | null;
      if (scrollableInput && scrollableInput.scrollHeight > scrollableInput.clientHeight + 2) {
        const atTop = scrollableInput.scrollTop <= 0 && e.deltaY < 0;
        const atBottom = scrollableInput.scrollTop + scrollableInput.clientHeight >= scrollableInput.scrollHeight - 2 && e.deltaY > 0;
        if (!atTop && !atBottom) return;
      }

      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 1;
      const dx = e.deltaX * scale;
      const dy = e.deltaY * scale;
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      const absDelta = Math.abs(delta);
      if (absDelta < 0.2) return;

      e.preventDefault();
      const now = performance.now();
      const gap = now - wheelLastEventAtRef.current;
      wheelLastEventAtRef.current = now;

      if (now - wheelLastStepAtRef.current < 220) {
        wheelAccumRef.current = 0;
        return;
      }

      if (gap > 350 || (wheelAccumRef.current !== 0 && Math.sign(delta) !== Math.sign(wheelAccumRef.current))) {
        wheelAccumRef.current = 0;
      }

      wheelAccumRef.current += delta;
      if (absDelta >= 4 || Math.abs(wheelAccumRef.current) >= 10) {
        const dir = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        wheelLastStepAtRef.current = now;
        step(dir);
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [open, zoomedItem, items.length, step]);

  // Keyboard shortcuts (safely suppressed when typing in prompt input)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing = Boolean(target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable));
      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoomedItem) setZoomedItem(null);
        else if (isEditing && target) target.blur();
        else onClose();
        return;
      }
      if (isEditing) return;
      if (!zoomedItem && e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      } else if (!zoomedItem && e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (zoomedItem?.type === 'video' && e.key === ' ') {
        e.preventDefault();
        toggleLightboxVideoPlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, zoomedItem, onClose, step, toggleLightboxVideoPlay]);

  if (!open) return null;

  const activeTier = activeItem?.remixTiers.find(t => t.level === remixLevel) ?? activeItem?.remixTiers[0];
  const currentSlotValues: Record<string, string> = {};
  for (const slot of activeTier?.slots || []) {
    const idx = slotIndexMap[`${activeId}:${activeTier?.level}:${slot.key}`] ?? 0;
    currentSlotValues[slot.key] = slot.options[idx % slot.options.length];
  }
  const composedTierPrompt = activeTier ? renderTierText(activeTier, currentSlotValues) : '';

  const cycleSlotOption = (slotKey: string, optionCount: number) => {
    if (!activeTier || !activeItem) return;
    const mapKey = `${activeItem.id}:${activeTier.level}:${slotKey}`;
    const nextIdx = ((slotIndexMap[mapKey] ?? 0) + 1) % optionCount;
    const nextMap = { ...slotIndexMap, [mapKey]: nextIdx };
    setSlotIndexMap(nextMap);

    const updatedValues: Record<string, string> = {};
    for (const slot of activeTier.slots) {
      const i = nextMap[`${activeItem.id}:${activeTier.level}:${slot.key}`] ?? 0;
      updatedValues[slot.key] = slot.options[i % slot.options.length];
    }
    setPromptInput(renderTierText(activeTier, updatedValues));
    textareaRef.current?.focus({ preventScroll: true });
  };

  const applyTierToInput = () => {
    setPromptInput(composedTierPrompt);
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleLocalFileAdd = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (!picked.length) return;
    setDockError('');

    const added: ExtraAttachment[] = [];
    for (const file of picked) {
      const kind = promptMediaKind(file);
      if (!kind) {
        setDockError('仅支持 JPG / PNG / WebP 图片、MP4 / WebM 视频或常见音频格式。');
        continue;
      }
      if (kind === 'image') {
        const currentImages = (cardAttached && activeItem.type === 'image' ? 1 : 0) + extraFiles.filter(f => f.kind === 'image').length + added.filter(f => f.kind === 'image').length;
        if (currentImages >= 3) {
          setDockError('最多同时附带 3 张参考图。');
          continue;
        }
      }
      if (kind === 'video') {
        const currentVideos = (cardAttached && activeItem.type === 'video' ? 1 : 0) + extraFiles.filter(f => f.kind === 'video').length + added.filter(f => f.kind === 'video').length;
        if (currentVideos >= 1) {
          setDockError('每次最多附带 1 个参考视频（可先移除当前视频参考）。');
          continue;
        }
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        kind,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (added.length) setExtraFiles(prev => [...prev, ...added]);
  };

  const removeExtraFile = (id: string) => {
    setExtraFiles(prev => {
      const target = prev.find(f => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(f => f.id !== id);
    });
  };

  const handleConfirmExecute = async () => {
    if (submitting) return;
    const trimmedPrompt = promptInput.trim();
    if (!cardAttached && !trimmedPrompt) {
      setDockError(activeItem ? '已移除参考素材，请先输入创作 Prompt，或重新挂载参考素材。' : '请先上传模版或输入创作 Prompt。');
      textareaRef.current?.focus({ preventScroll: true });
      return;
    }
    if (extraFiles.filter(f => f.kind === 'image').length + Number(cardAttached && activeItem.type === 'image') > 3 ||
        extraFiles.filter(f => f.kind === 'video').length + Number(cardAttached && activeItem.type === 'video') > 1) {
      setDockError('最多同时附带 3 张参考图和 1 个参考视频。');
      return;
    }
    const finalPrompt = trimmedPrompt || composedTierPrompt;
    setSubmitting(true);
    setDockError('');
    try {
      const files: File[] = [];
      // Use the existing server-side asset for personal templates so large
      // videos don't make an unnecessary round trip through the browser.
      const media = cardAttached ? activeItem.media : undefined;
      const libraryId = media?.filename ? media.id : undefined;
      if (cardAttached && !libraryId) {
        files.push(media ? await libraryFile(media) : await fetchSparkItemAsFile(activeItem));
      }
      for (const extra of extraFiles) {
        files.push(extra.file);
      }
      clearExtraFiles();
      onExecutePrompt(finalPrompt, files, libraryId);
    } catch (err) {
      setDockError(err instanceof Error ? err.message : '准备参考素材失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  };

  const relPos = (idx: number) => {
    const n = items.length;
    let d = idx - activeIdx;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    return Math.max(-2, Math.min(2, d));
  };

  const centerAspect = activeItem && (imageAspects[activeItem.id] || activeItem.aspect);
  const isCenterWide = centerAspect === 'video16x9' || centerAspect === 'landscape';

  const handleLightboxScrub = (e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const vid = lightboxVideoRef.current;
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const nextTime = ratio * vid.duration;
    vid.currentTime = nextTime;
    setLightboxCurrentTime(nextTime);
  };

  const recipeTokens = activeTier ? splitTemplateTokens(activeTier.template) : [];
  const showRemixPanel = cardAttached && remixOpen && !!activeTier;

  return createPortal(
    <div
      ref={backdropRef}
      tabIndex={-1}
      className="sg-backdrop"
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDrop={event => { if (event.dataTransfer.files.length) event.preventDefault(); }}
      role="dialog"
      aria-modal="true"
      aria-label="Spark 灵感库"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="sg-ambient" style={{ background: ambientLayerA, opacity: ambientShowA ? 1 : 0 }} />
      <div className="sg-ambient" style={{ background: ambientLayerB, opacity: ambientShowA ? 0 : 1 }} />
      <div className="sg-vignette" aria-hidden="true" />

      <div className="sg-topbar">
        <div className="sg-tabs" role="tablist" aria-label="灵感分类">
          {SPARK_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={tab.id === activeTab}
              className={`sg-tab${tab.id === activeTab ? ' is-active' : ''}`}
              onClick={() => {
                setActiveTab(tab.id);
                setActiveId(tab.id === 'Featured' ? undefined : SPARK_ITEMS.find(i => i.category === tab.id)?.id);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="sg-top-actions">
          <button type="button" className="sg-icon-btn" onClick={onClose} aria-label="关闭 Spark 浮窗" title="关闭 (Esc)">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="sg-stage">
        <button type="button" className="sg-nav-btn prev" onClick={() => step(-1)} aria-label="上一张">
          <ChevronLeft size={18} />
        </button>

        <div className="sg-track" data-center-wide={String(isCenterWide)} data-upload={!activeItem}>
          {items.map((item, idx) => {
            const pos = relPos(idx);
            if (!item) return (
              <SparkTemplateCard key="upload" position={pos} canUpload={canUpload} onRequestAccess={onRequestAccess}
                onFocusCard={() => setActiveId(undefined)} onSaved={id => { setActiveId(current => current ?? id); setRemixOpen(true); }} />
            );
            if (item.media && Math.abs(pos) > 1) return null;
            const isActive = pos === 0;
            const isVideo = item.type === 'video';
            return (
              <article
                key={item.id}
                className="sg-card"
                data-pos={String(pos)}
                data-aspect={imageAspects[item.id] || item.aspect}
                data-type={item.type}
                data-personal={!!item.media}
                onClick={() => {
                  if (!isActive) {
                    setActiveId(item.id);
                    return;
                  }
                  openLightbox(item);
                }}
              >
                {isVideo ? (
                  <>
                    <video
                      ref={el => {
                        if (el) videoRefs.current.set(item.id, el);
                        else videoRefs.current.delete(item.id);
                      }}
                      className="sg-media"
                      src={Math.abs(pos) <= 1 ? item.src : undefined}
                      poster={item.poster}
                      muted
                      loop
                      playsInline
                      preload={isActive ? 'auto' : 'metadata'}
                    />
                    <span className="sg-video-pill" aria-hidden="true">
                      <span className="sg-video-dot" />
                      <Play size={10} fill="currentColor" />
                      <span>{item.duration}</span>
                      {isActive && <span className="sg-video-pill-hint">完整版</span>}
                    </span>
                  </>
                ) : (
                  <img
                    className="sg-media"
                    src={item.src}
                    alt={item.title}
                    onLoad={item.media ? event => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      const aspect = templateAspect(naturalWidth, naturalHeight);
                      setImageAspects(prev => prev[item.id] === aspect ? prev : { ...prev, [item.id]: aspect });
                    } : undefined}
                    style={{ objectPosition: item.focal || '50% 50%' }}
                    decoding="async"
                  />
                )}

                <div className="sg-creator">
                  <span className="sg-avatar" style={{ background: item.avatarBg }}>{item.media ? <LockKeyhole size={13} /> : item.avatarInitial}</span>
                  <span className="sg-creator-name">{item.creator}</span>
                </div>
                <div className="sg-scrim-bottom" />
                <div className="sg-title">{item.title}</div>
              </article>
            );
          })}
        </div>

        <button type="button" className="sg-nav-btn next" onClick={() => step(1)} aria-label="下一张">
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Upgraded Interactive Reference & Tiered Remix Dock */}
      <div className="sg-dock" style={{ '--sg-accent': activeItem?.accentHex || '#7189d2' } as CSSProperties}>
        <input
          ref={fileInputRef}
          type="file"
          accept={promptMediaAccept}
          multiple
          hidden
          onChange={handleLocalFileAdd}
        />

        {/* Reference Attachment Strip with Hover Mini-Zoom Preview */}
        <div className="sg-ref-strip" aria-label="已选参考素材">
          {cardAttached ? (
            <div className="sg-ref-item">
              <button
                type="button"
                className="sg-ref-thumb-btn"
                title={`已挂载参考：${activeItem.title}（${activeItem.type === 'video' ? '点击播放完整版' : '点击放大预览'}）`}
                onClick={() => openLightbox(activeItem)}
              >
                <img
                  className="sg-ref-thumb-img"
                  src={activeItem.type === 'video' ? activeItem.poster : activeItem.src}
                  alt={activeItem.title}
                />
                <span className="sg-ref-kind-tag">{activeItem.type === 'video' ? '视频参考' : '图片参考'}</span>
              </button>
              <button
                type="button"
                className="sg-ref-remove"
                aria-label="移除当前卡片参考"
                title="移除参考"
                onClick={() => {
                  setDetached(true);
                  setRemixOpen(false);
                }}
              >
                <X size={11} />
              </button>
              <div className="sg-ref-popover" role="tooltip">
                {activeItem.type === 'video' ? (
                  <video
                    className="sg-ref-popover-media"
                    src={activeItem.src}
                    poster={activeItem.poster}
                    muted
                    loop
                    autoPlay
                    playsInline
                  />
                ) : (
                  <img className="sg-ref-popover-media" src={activeItem.src} alt={activeItem.title} />
                )}
                <div className="sg-ref-popover-meta">
                  <strong>{activeItem.title}</strong>
                  <span className="sg-ref-popover-sub">{activeItem.promptHandle}</span>
                </div>
              </div>
            </div>
          ) : activeItem && (
            <button type="button" className="sg-ref-restore-btn" onClick={() => setDetached(false)}>
              <RotateCcw size={12} aria-hidden="true" />
              <span>重新挂载「{activeItem.title}」作为参考</span>
            </button>
          )}

          {extraFiles.map(extra => (
            <div key={extra.id} className="sg-ref-item">
              <button type="button" className="sg-ref-thumb-btn" title={extra.file.name}>
                {extra.kind === 'video' ? (
                  <video className="sg-ref-thumb-img" src={extra.previewUrl} muted playsInline />
                ) : (
                  <img className="sg-ref-thumb-img" src={extra.previewUrl} alt={extra.file.name} />
                )}
                <span className="sg-ref-kind-tag">{extra.kind === 'video' ? '本地视频' : '本地图'}</span>
              </button>
              <button
                type="button"
                className="sg-ref-remove"
                aria-label={`移除 ${extra.file.name}`}
                onClick={() => removeExtraFile(extra.id)}
              >
                <X size={11} />
              </button>
              <div className="sg-ref-popover" role="tooltip">
                {extra.kind === 'video' ? (
                  <video className="sg-ref-popover-media" src={extra.previewUrl} muted loop autoPlay playsInline />
                ) : (
                  <img className="sg-ref-popover-media" src={extra.previewUrl} alt={extra.file.name} />
                )}
                <div className="sg-ref-popover-meta">
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{extra.file.name}</strong>
                  <span className="sg-ref-popover-sub">已上传</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Editable Prompt Input */}
        <div className="sg-input-wrap">
          <textarea
            ref={textareaRef}
            className="sg-input"
            rows={1}
            value={promptInput}
            placeholder={
              !cardAttached
                ? '输入你的创作 Prompt，或上传本地参考素材…'
                : activeItem.type === 'video'
                  ? `基于「${activeItem.title}」描述你想生成的视频或剪辑改写，或点下方 Remix 槽位填入…`
                  : `基于「${activeItem.title}」输入你的创作 Prompt，或点下方 Remix 槽位快速组合…`
            }
            aria-label="输入创作 Prompt"
            onChange={e => setPromptInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleConfirmExecute();
              }
            }}
          />
        </div>

        {/* Tiered Remix Suggestions & Interactive Slots */}
        {showRemixPanel && (
          <div className="sg-remix-bar" aria-label="分级 Remix 写法提示">
            <div className="sg-remix-head">
              <div className="sg-tier-tabs" role="tablist" aria-label="Remix 等级">
                {activeItem.remixTiers.map(tier => (
                  <button
                    key={tier.level}
                    type="button"
                    role="tab"
                    aria-selected={tier.level === activeTier.level}
                    className={`sg-tier-tab${tier.level === activeTier.level ? ' is-active' : ''}`}
                    onClick={() => setRemixLevel(tier.level)}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
              <span className="sg-remix-desc" title={activeTier.desc}>{activeTier.desc}</span>
              <button type="button" className="sg-remix-apply-btn" onClick={applyTierToInput}>
                填入输入框
              </button>
            </div>
            <div className="sg-remix-recipe">
              {recipeTokens.map((token, idx) => {
                if (token.type === 'text') return <Fragment key={idx}>{token.value}</Fragment>;
                const slot = activeTier.slots.find(s => s.key === token.key);
                if (!slot) return null;
                const val = currentSlotValues[slot.key];
                return (
                  <button
                    key={`${activeTier.level}-${slot.key}-${idx}`}
                    type="button"
                    className="sg-slot-chip"
                    title={`点击切换「${slot.label}」槽位并填入输入框`}
                    onClick={() => cycleSlotOption(slot.key, slot.options.length)}
                  >
                    <span className="sg-slot-label">{slot.label}</span>
                    <span>{val}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!activeItem && warning && <p className="sg-dock-error" role="alert">{warning}</p>}
        {dockError && <p className="sg-dock-error" role="alert">{dockError}</p>}

        {/* Bottom Action Toolbar */}
        <div className="sg-dock-bottom">
          <div className="sg-dock-tools">
            <button
              type="button"
              className="sg-dock-tool"
              onClick={() => fileInputRef.current?.click()}
              aria-label="添加更多本地参考图片或视频"
              title="上传本地参考素材"
            >
              <Plus size={16} />
              {!activeItem && <span>添加参考素材</span>}
            </button>
            {activeItem && <>
              <span className="sg-dock-tool" style={{ cursor: 'default' }}>
                {activeItem.type === 'video' ? <VideoIcon size={15} aria-hidden="true" /> : <ImageIcon size={15} aria-hidden="true" />}
                <span>{activeItem.mediaLabel}</span>
              </span>
              <button
                type="button"
                className={`sg-dock-tool${showRemixPanel ? ' is-active' : ''}`}
                aria-expanded={showRemixPanel}
                onClick={() => {
                  if (!cardAttached) {
                    setDetached(false);
                    setRemixOpen(true);
                  } else {
                    setRemixOpen(v => !v);
                  }
                }}
                title={cardAttached ? '展开或收起当前素材的分级 Remix 槽位提示' : '重新挂载当前参考素材并展开 Remix 灵感'}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>Remix 灵感</span>
              </button>
            </>}
          </div>
          <button
            type="button"
            className="sg-submit-btn"
            disabled={submitting || (!activeItem && !promptInput.trim())}
            onClick={() => { void handleConfirmExecute(); }}
            aria-label="确认并进入控制台执行"
            title="确认并进入控制台执行 (Enter)"
          >
            {submitting ? <LoaderCircle size={16} className="sg-spin" /> : <ArrowUp size={16} strokeWidth={2.4} />}
          </button>
        </div>
      </div>

      {zoomedItem && (
        <div className="sg-lightbox" onClick={() => setZoomedItem(null)} role="dialog" aria-label={zoomedItem.title}>
          <button
            type="button"
            className="sg-lightbox-close"
            onClick={e => { e.stopPropagation(); setZoomedItem(null); }}
            aria-label="关闭放大预览"
          >
            <X size={17} />
          </button>
          {zoomedItem.type === 'video' ? (
            <div className="sg-lightbox-video-wrap" onClick={e => e.stopPropagation()}>
              <video
                key={zoomedItem.id}
                ref={lightboxVideoRef}
                className="sg-lightbox-video"
                src={zoomedItem.fullSrc || zoomedItem.src}
                poster={zoomedItem.poster}
                autoPlay
                playsInline
                muted={lightboxMuted}
                onLoadStart={() => setLightboxBuffering(true)}
                onLoadedMetadata={e => {
                  const v = e.currentTarget;
                  v.currentTime = 0;
                  v.muted = lightboxMuted;
                  setLightboxCurrentTime(0);
                  setLightboxDuration(Number.isFinite(v.duration) ? v.duration : 0);
                  void v.play().catch(() => {
                    setLightboxPaused(true);
                  });
                }}
                onCanPlay={() => setLightboxBuffering(false)}
                onWaiting={() => setLightboxBuffering(true)}
                onPlaying={() => {
                  setLightboxBuffering(false);
                  setLightboxPaused(false);
                }}
                onPlay={() => setLightboxPaused(false)}
                onPause={() => setLightboxPaused(true)}
                onEnded={() => setLightboxPaused(true)}
                onError={() => setLightboxBuffering(false)}
                onTimeUpdate={e => {
                  setLightboxCurrentTime(e.currentTarget.currentTime);
                }}
                onClick={toggleLightboxVideoPlay}
              />
              {lightboxBuffering && (
                <div className="sg-lightbox-buffering" aria-label="视频加载中">
                  <LoaderCircle size={28} className="sg-spin" />
                </div>
              )}
              <div className="sg-lightbox-controls">
                <button
                  type="button"
                  className="sg-lightbox-ctrl-btn"
                  onClick={toggleLightboxVideoPlay}
                  aria-label={lightboxPaused ? '播放' : '暂停'}
                  title={lightboxPaused ? '播放 (Space)' : '暂停 (Space)'}
                >
                  {lightboxPaused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
                </button>
                <div
                  className="sg-lightbox-scrubber"
                  onClick={handleLightboxScrub}
                  role="slider"
                  aria-label="完整视频播放进度"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(lightboxDuration)}
                  aria-valuenow={Math.round(lightboxCurrentTime)}
                >
                  <div className="sg-lightbox-scrubber-track">
                    <div
                      className="sg-lightbox-scrubber-fill"
                      style={{ width: `${lightboxDuration > 0 ? Math.min(100, (lightboxCurrentTime / lightboxDuration) * 100) : 0}%` }}
                    />
                  </div>
                </div>
                <span className="sg-lightbox-time">
                  {formatVideoTime(lightboxCurrentTime)} / {lightboxDuration > 0 ? formatVideoTime(lightboxDuration) : (zoomedItem.duration || '0:00')}
                </span>
                <button
                  type="button"
                  className="sg-lightbox-ctrl-btn"
                  onClick={() => setLightboxMuted(m => !m)}
                  aria-label={lightboxMuted ? '取消静音' : '静音'}
                  title={lightboxMuted ? '取消静音' : '静音'}
                >
                  {lightboxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
              </div>
            </div>
          ) : (
            <img
              className="sg-lightbox-img"
              src={zoomedItem.src}
              alt={zoomedItem.title}
              onClick={e => { e.stopPropagation(); setZoomedItem(null); }}
            />
          )}
          <div className="sg-lightbox-caption" onClick={e => e.stopPropagation()}>
            <span className="sg-avatar" style={{ background: zoomedItem.avatarBg, width: 20, height: 20, fontSize: 10 }}>{zoomedItem.media ? <LockKeyhole size={11} /> : zoomedItem.avatarInitial}</span>
            <span>{zoomedItem.creator}</span>
            <span style={{ opacity: 0.45 }}>·</span>
            <span>{zoomedItem.title}</span>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
