import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Image as ImageIcon, Pause, Play, Plus, Video as VideoIcon, Volume2, VolumeX, X } from 'lucide-react';
import { SPARK_ITEMS, SPARK_TABS, prewarmSparkAssets, type SparkItem, type SparkTabId } from './spark-gallery-data';
import './spark-gallery-modal.css';

interface SparkGalleryModalProps {
  open: boolean;
  initialItemId?: string;
  onClose: () => void;
  onEnterLab: () => void;
  onStartPrompt?: (prompt: string) => void;
}

export default function SparkGalleryModal({
  open,
  initialItemId,
  onClose,
  onEnterLab,
  onStartPrompt,
}: SparkGalleryModalProps) {
  const [activeTab, setActiveTab] = useState<SparkTabId>('Featured');
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pulseIcon, setPulseIcon] = useState<'play' | 'pause' | null>(null);
  const [zoomedItem, setZoomedItem] = useState<SparkItem | null>(null);

  // Dual-buffer GPU ambient glow layers
  const [ambientLayerA, setAmbientLayerA] = useState('');
  const [ambientLayerB, setAmbientLayerB] = useState('');
  const [ambientShowA, setAmbientShowA] = useState(true);
  const ambientToggleRef = useRef(true);
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const pulseTimerRef = useRef<number | null>(null);

  const items = useMemo(() => {
    if (activeTab === 'Featured') return SPARK_ITEMS.filter(i => i.featured);
    return SPARK_ITEMS.filter(i => i.category === activeTab);
  }, [activeTab]);

  // Sync initial item when opening from a specific video or card
  useEffect(() => {
    if (!open) return;
    prewarmSparkAssets();
    setZoomedItem(null);
    setMuted(true);
    setPaused(false);
    setProgress(0);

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
  }, [open, initialItemId]);

  const activeItem = items[activeIdx] ?? items[0];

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

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoomedItem) setZoomedItem(null);
        else onClose();
      } else if (!zoomedItem && e.key === 'ArrowLeft') {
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

  const handleLaunchTemplate = () => {
    onClose();
    if (onStartPrompt) onStartPrompt(activeItem.promptText);
    else onEnterLab();
  };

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

      <div className="sg-dock" style={{ '--sg-accent': activeItem.accentHex } as CSSProperties}>
        <div className="sg-dock-top">
          <div className="sg-dock-sentence">
            <span>{activeItem.promptLead}</span>
            <button type="button" className="sg-slot-pill" onClick={handleLaunchTemplate}>
              <ImageIcon size={13} aria-hidden="true" />
              <span>{activeItem.promptSlot}</span>
            </button>
            <span style={{ opacity: 0.72 }}>with</span>
            <span className="sg-handle-chip">
              <img className="sg-handle-thumb" src={activeItem.type === 'video' ? activeItem.poster : activeItem.src} alt="" />
              <span>{activeItem.promptHandle}</span>
              <ChevronDown size={12} aria-hidden="true" />
            </span>
          </div>
          <button type="button" className="sg-icon-btn" onClick={handleLaunchTemplate} aria-label="进入 Lab 编辑此提示词" title="进入 Lab 编辑">
            <ChevronUp size={15} />
          </button>
        </div>
        <div className="sg-dock-bottom">
          <div className="sg-dock-tools">
            <button type="button" className="sg-dock-tool" onClick={handleLaunchTemplate} aria-label="进入 Lab 添加参考素材">
              <Plus size={16} />
            </button>
            <span className="sg-dock-tool" style={{ cursor: 'default' }}>
              {activeItem.type === 'video' ? <VideoIcon size={15} aria-hidden="true" /> : <ImageIcon size={15} aria-hidden="true" />}
              <span>{activeItem.mediaLabel}</span>
            </span>
          </div>
          <button type="button" className="sg-submit-btn" onClick={handleLaunchTemplate} aria-label="使用此灵感进入 Lab 创作" title="带入此灵感进入 Lab">
            <ArrowUp size={16} strokeWidth={2.4} />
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
