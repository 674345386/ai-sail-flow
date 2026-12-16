import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  LoaderCircle,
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
  type SparkItem,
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
  onEnterLab: () => void;
  onExecutePrompt?: (prompt: string, files: File[]) => void;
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

async function fetchSparkItemAsFile(item: SparkItem): Promise<File> {
  const response = await fetch(item.src, { cache: 'force-cache' });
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
  onEnterLab,
  onExecutePrompt,
}: SparkGalleryModalProps) {
  const [activeTab, setActiveTab] = useState<SparkTabId>('Featured');
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pulseIcon, setPulseIcon] = useState<'play' | 'pause' | null>(null);
  const [zoomedItem, setZoomedItem] = useState<SparkItem | null>(null);

  // Interactive Composer & Reference State
  const [promptInput, setPromptInput] = useState('');
  const [cardAttached, setCardAttached] = useState(true);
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
  const pulseTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const items = useMemo(() => {
    if (activeTab === 'Featured') return SPARK_ITEMS.filter(i => i.featured);
    return SPARK_ITEMS.filter(i => i.category === activeTab);
  }, [activeTab]);

  // Cleanup object URLs for extra local uploads
  const clearExtraFiles = useCallback(() => {
    setExtraFiles(prev => {
      prev.forEach(item => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  }, []);

  useEffect(() => () => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
  }, []);

  // Sync initial item when opening from a specific video or card
  useEffect(() => {
    if (!open) return;
    prewarmSparkAssets();
    setZoomedItem(null);
    setMuted(true);
    setPaused(false);
    setProgress(0);
    setCardAttached(true);
    setDockError('');
    setSubmitting(false);
    setRemixLevel('L1');
    setSlotIndexMap({});
    setPromptInput('');
    clearExtraFiles();

    if (initialItemId) {
      const featuredList = SPARK_ITEMS.filter(i => i.featured);
      const featuredIdx = featuredList.findIndex(i => i.id === initialItemId);
      if (featuredIdx >= 0) {
        setActiveTab('Featured');
        setActiveIdx(featuredIdx);
        return;
      }
      const match = SPARK_ITEMS.find(i => i.id === initialItemId);
      if (match) {
        const catList = SPARK_ITEMS.filter(i => i.category === match.category);
        setActiveTab(match.category);
        setActiveIdx(Math.max(0, catList.findIndex(i => i.id === initialItemId)));
        return;
      }
    }
    setActiveTab('Featured');
    setActiveIdx(0);
  }, [open, initialItemId, clearExtraFiles]);

  const activeItem = items[activeIdx] ?? items[0];

  // Re-attach newly focused card & reset slot choices when switching cards
  useEffect(() => {
    if (!open || !activeItem) return;
    setCardAttached(true);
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
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  // Dual-buffer radial ambient color sync
  useEffect(() => {
    if (!open || !activeItem) return;
    const rgb = activeItem.ambientRgb;
    const bg = `radial-gradient(ellipse 84% 78% at 50% 42%, rgba(${rgb}, 0.74) 0%, rgba(${rgb}, 0.40) 44%, rgba(${rgb}, 0.14) 76%, rgba(8, 10, 18, 0.96) 100%)`;
    const nextA = !ambientToggleRef.current;
    ambientToggleRef.current = nextA;
    if (nextA) {
      setAmbientLayerA(bg);
      setAmbientShowA(true);
    } else {
      setAmbientLayerB(bg);
      setAmbientShowA(false);
    }
  }, [open, activeItem]);

  // Sync active video autoplay (muted by default) and pause inactive ones
  useEffect(() => {
    if (!open) return;
    setPaused(false);
    setProgress(0);
    videoRefs.current.forEach((video, id) => {
      if (activeItem?.type === 'video' && id === activeItem.id) {
        video.muted = muted;
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [open, activeItem?.id, activeItem?.type]);

  useEffect(() => {
    if (!open || !activeItem || activeItem.type !== 'video') return;
    const vid = videoRefs.current.get(activeItem.id);
    if (vid) vid.muted = muted;
  }, [muted, open, activeItem]);

  const triggerPulse = useCallback((kind: 'play' | 'pause') => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    setPulseIcon(kind);
    pulseTimerRef.current = window.setTimeout(() => {
      pulseTimerRef.current = null;
      setPulseIcon(null);
    }, 460);
  }, []);

  const toggleActiveVideoPlay = useCallback(() => {
    if (!activeItem || activeItem.type !== 'video') return;
    const vid = videoRefs.current.get(activeItem.id);
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {});
      setPaused(false);
      triggerPulse('play');
    } else {
      vid.pause();
      setPaused(true);
      triggerPulse('pause');
    }
  }, [activeItem, triggerPulse]);

  const step = useCallback((delta: number) => {
    setZoomedItem(null);
    setActiveIdx(prev => (prev + delta + items.length) % items.length);
  }, [items.length]);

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
      } else if (!zoomedItem && e.key === ' ' && activeItem?.type === 'video') {
        e.preventDefault();
        toggleActiveVideoPlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, zoomedItem, onClose, step, activeItem?.type, toggleActiveVideoPlay]);

  if (!open || !activeItem) return null;

  const activeTier = activeItem.remixTiers.find(t => t.level === remixLevel) ?? activeItem.remixTiers[0];
  const currentSlotValues: Record<string, string> = {};
  for (const slot of activeTier.slots) {
    const idx = slotIndexMap[`${activeItem.id}:${activeTier.level}:${slot.key}`] ?? 0;
    currentSlotValues[slot.key] = slot.options[idx % slot.options.length];
  }
  const composedTierPrompt = renderTierText(activeTier, currentSlotValues);

  const cycleSlotOption = (slotKey: string, optionCount: number) => {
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
    const finalPrompt = promptInput.trim() || composedTierPrompt || activeItem.promptText;
    setSubmitting(true);
    setDockError('');
    try {
      const files: File[] = [];
      if (cardAttached) {
        files.push(await fetchSparkItemAsFile(activeItem));
      }
      for (const extra of extraFiles) {
        files.push(extra.file);
      }
      clearExtraFiles();
      onClose();
      if (onExecutePrompt) onExecutePrompt(finalPrompt, files);
      else onEnterLab();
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

  const isCenterWide = activeItem.aspect === 'video16x9' || activeItem.aspect === 'landscape';

  const handleScrub = (e: MouseEvent<HTMLDivElement>, videoId: string) => {
    e.stopPropagation();
    const vid = videoRefs.current.get(videoId);
    if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    vid.currentTime = ratio * vid.duration;
    setProgress(ratio * 100);
  };

  const recipeTokens = splitTemplateTokens(activeTier.template);

  return createPortal(
    <div
      className="sg-backdrop"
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
                setActiveIdx(0);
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

        <div className="sg-track" data-center-wide={String(isCenterWide)}>
          {items.map((item, idx) => {
            const pos = relPos(idx);
            const isActive = pos === 0;
            const isVideo = item.type === 'video';
            return (
              <article
                key={item.id}
                className={`sg-card${isActive && isVideo && paused ? ' is-paused' : ''}`}
                data-pos={String(pos)}
                data-aspect={item.aspect}
                data-type={item.type}
                onClick={() => {
                  if (!isActive) {
                    setActiveIdx(idx);
                    return;
                  }
                  if (isVideo) toggleActiveVideoPlay();
                  else setZoomedItem(item);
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
                      muted={muted}
                      loop
                      playsInline
                      preload={isActive ? 'auto' : 'metadata'}
                      onTimeUpdate={e => {
                        if (!isActive) return;
                        const v = e.currentTarget;
                        if (v.duration > 0) setProgress((v.currentTime / v.duration) * 100);
                      }}
                    />
                    <button
                      type="button"
                      className="sg-video-pill"
                      aria-label={muted ? '开启声音' : '静音'}
                      title={muted ? '点击取消静音' : '点击静音'}
                      onClick={e => {
                        e.stopPropagation();
                        setMuted(m => !m);
                      }}
                    >
                      <span className={`sg-video-dot${isActive && paused ? ' is-paused' : ''}`} />
                      {muted ? <VolumeX size={12} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
                      <span>{item.duration}</span>
                    </button>
                    {isActive && (
                      <>
                        <div className={`sg-play-ghost${paused || pulseIcon ? ' is-visible' : ''}`} aria-hidden="true">
                          {paused || pulseIcon === 'pause' ? <Play size={20} fill="currentColor" /> : <Pause size={20} fill="currentColor" />}
                        </div>
                        <div className="sg-scrubber" onClick={e => handleScrub(e, item.id)} role="slider" aria-label="播放进度" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
                          <div className="sg-scrubber-track">
                            <div className="sg-scrubber-fill" style={{ width: `${progress}%` }} />
                          </div>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <img
                    className="sg-media"
                    src={item.src}
                    alt={item.title}
                    style={{ objectPosition: item.focal || '50% 50%' }}
                    decoding="async"
                  />
                )}

                <div className="sg-creator">
                  <span className="sg-avatar" style={{ background: item.avatarBg }}>{item.avatarInitial}</span>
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
      <div className="sg-dock" style={{ '--sg-accent': activeItem.accentHex } as CSSProperties}>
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
                title={`已挂载参考：${activeItem.title}（点击放大预览）`}
                onClick={() => {
                  if (activeItem.type === 'image') setZoomedItem(activeItem);
                  else toggleActiveVideoPlay();
                }}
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
                onClick={() => setCardAttached(false)}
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
          ) : (
            <button type="button" className="sg-ref-restore-btn" onClick={() => setCardAttached(true)}>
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
              activeItem.type === 'video'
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
        {remixOpen && (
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
            </button>
            <span className="sg-dock-tool" style={{ cursor: 'default' }}>
              {activeItem.type === 'video' ? <VideoIcon size={15} aria-hidden="true" /> : <ImageIcon size={15} aria-hidden="true" />}
              <span>{activeItem.mediaLabel}</span>
            </span>
            <button
              type="button"
              className={`sg-dock-tool${remixOpen ? ' is-active' : ''}`}
              aria-expanded={remixOpen}
              onClick={() => setRemixOpen(v => !v)}
              title="展开或收起当前素材的分级 Remix 槽位提示"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>Remix 灵感</span>
            </button>
          </div>
          <button
            type="button"
            className="sg-submit-btn"
            disabled={submitting}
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
          <img
            className="sg-lightbox-img"
            src={zoomedItem.src}
            alt={zoomedItem.title}
            onClick={e => { e.stopPropagation(); setZoomedItem(null); }}
          />
          <div className="sg-lightbox-caption" onClick={e => e.stopPropagation()}>
            <span className="sg-avatar" style={{ background: zoomedItem.avatarBg, width: 20, height: 20, fontSize: 10 }}>{zoomedItem.avatarInitial}</span>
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
