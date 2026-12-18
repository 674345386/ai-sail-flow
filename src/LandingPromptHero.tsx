import { useEffect, useRef, useState } from 'react';
import { ArrowDown, LoaderCircle } from 'lucide-react';
import { useDict } from './i18n';
import { landingPromptModels } from './landing-prompt-models';
import LandingVideoShowcase from './LandingVideoShowcase';
import VgpuPrismBackground from './VgpuPrismBackground';
import { ShaderBorder } from './ShaderBackdrop';
import { prewarmSparkAssets } from './spark-gallery-data';
import './landing-prompt-hero.css';
import './spark-gallery-modal.css';

const messages = {
  'zh-CN': {
    title: '创作灵感，成为灵感',
    subtitle: '探索发现，让灵感先做一次实验',
    models: 'AI 创作模型',
    start: '开始创作',
    preparing: '正在进入…',
    overview: '认识 AI Creative Lab',
    enterLab: '进入 Lab',
    spark: 'Spark',
    branchGroup: '创作入口分支',
  },
  en: {
    title: 'Create inspiration.\nBecome inspiration.',
    subtitle: 'Explore. Discover. Put inspiration to the test.',
    models: 'AI creative models',
    start: 'Start',
    preparing: 'Opening…',
    overview: 'Meet AI Creative Lab',
    enterLab: 'Enter Lab',
    spark: 'Spark',
    branchGroup: 'Creation entry branches',
  },
};

export default function LandingPromptHero({ onEnter, onOpenSpark, busy, error }: {
  onEnter: () => void;
  onOpenSpark: (itemId?: string) => void;
  busy: boolean;
  error?: string;
}) {
  const t = useDict(messages);
  const section = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [mindmapOpen, setMindmapOpen] = useState(false);
  const [mindmapPinned, setMindmapPinned] = useState(false);
  const [branchNudge, setBranchNudge] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);

  const openMindmap = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setMindmapOpen(true);
    prewarmSparkAssets();
  };

  const scheduleCloseMindmap = () => {
    if (mindmapPinned) return;
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setMindmapOpen(false);
    }, 220);
  };

  const triggerBranchNudge = () => {
    setMindmapPinned(true);
    openMindmap();
    setBranchNudge(false);
    if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
    window.requestAnimationFrame(() => {
      setBranchNudge(true);
      nudgeTimerRef.current = window.setTimeout(() => {
        nudgeTimerRef.current = null;
        setBranchNudge(false);
      }, 480);
    });
  };

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!mindmapPinned) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        setMindmapPinned(false);
        setMindmapOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMindmapPinned(false);
        setMindmapOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mindmapPinned]);

  useEffect(() => {
    const hero = section.current;
    const nav = hero?.parentElement?.querySelector<HTMLElement>('.landing-nav');
    const announcement = hero?.parentElement?.querySelector<HTMLElement>('.landing-announcement');
    if (!hero || !nav) return;
    const syncChrome = () => {
      const navHeight = Math.round(nav.getBoundingClientRect().height);
      const announcementHeight = announcement ? Math.round(announcement.getBoundingClientRect().height) : 0;
      hero.style.setProperty('--lp-chrome-height', `${navHeight + announcementHeight}px`);
    };
    syncChrome();
    const observer = new ResizeObserver(syncChrome);
    observer.observe(nav);
    if (announcement) observer.observe(announcement);
    return () => observer.disconnect();
  }, []);

  return <><section className="lp-hero lp-prism-hero" id="create" ref={section} aria-labelledby="lp-title" data-hero-theme="true">
    <VgpuPrismBackground />
    <div className="lp-body">
      <div className="lp-marquee" role="region" aria-label={t.models} tabIndex={0}>
        <div className="lp-model-track">{[false, true].map(duplicate => <div key={String(duplicate)} className="lp-model-group" role={duplicate ? undefined : 'list'} aria-hidden={duplicate || undefined}>
          {landingPromptModels.map(item => <span className="lp-model" role={duplicate ? undefined : 'listitem'} key={item.id}><img className={item.icon === 'openai' ? 'lp-mono-logo' : undefined} src={`/assets/landing/prompt-models/${item.icon}.svg`} width={23} height={23} alt="" /><span>{item.label}</span></span>)}
        </div>)}</div>
      </div>
      <div className="lp-heading"><h1 id="lp-title">{t.title}</h1><p className="lp-subtitle">{t.subtitle}</p></div>
      <div className="lp-cta-row">
        <div
          ref={rootRef}
          className={`lp-mm-root${mindmapOpen ? ' is-open' : ''}${branchNudge ? ' is-nudged' : ''}`}
          onMouseEnter={openMindmap}
          onMouseLeave={scheduleCloseMindmap}
          onFocus={openMindmap}
          onBlur={e => {
            if (!mindmapPinned && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setMindmapOpen(false);
            }
          }}
        >
          <span className={`lp-reticle-wrap${busy ? ' is-busy' : ''}`}>
            <i className="lp-reticle-corner tl" aria-hidden="true" />
            <i className="lp-reticle-corner tr" aria-hidden="true" />
            <i className="lp-reticle-corner bl" aria-hidden="true" />
            <i className="lp-reticle-corner br" aria-hidden="true" />
            <button
              type="button"
              className="lp-start-btn"
              data-ui-target="landing-start-creating"
              aria-label={busy ? t.preparing : t.start}
              aria-haspopup="menu"
              aria-expanded={mindmapOpen}
              title={busy ? t.preparing : t.branchGroup}
              disabled={busy}
              onClick={event => {
                event.preventDefault();
                triggerBranchNudge();
              }}
            >
              <ShaderBorder variant="start" />
              <span className="lp-reticle-led" aria-hidden="true" />
              <span>{busy ? t.preparing : t.start}</span>
              <span className="lp-reticle-code" aria-hidden="true">{busy ? <LoaderCircle className="spin" size={13} /> : '→'}</span>
            </button>
          </span>

          <div className="lp-mm-corridor" aria-hidden="true" />

          <svg className="lp-mm-svg" viewBox="0 0 108 124" aria-hidden="true">
            <defs>
              <linearGradient id="lpMmGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#1ee69a" stopOpacity="0.96" />
              </linearGradient>
              <linearGradient id="lpMmGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#ff4d79" stopOpacity="0.96" />
              </linearGradient>
            </defs>
            <path className="lp-mm-ray lp-mm-ray-1" stroke="url(#lpMmGrad1)" d="M 0,54 L 104,22" />
            <path className="lp-mm-ray lp-mm-ray-2" stroke="url(#lpMmGrad2)" d="M 0,70 L 104,102" />
          </svg>

          <div className="lp-mm-nodes" role="group" aria-label={t.branchGroup}>
            <button
              type="button"
              className="lp-mm-node"
              disabled={busy}
              onClick={() => {
                setMindmapPinned(false);
                setMindmapOpen(false);
                onEnter();
              }}
            >
              <span className="lp-mm-dot" style={{ background: '#1ee69a', boxShadow: '0 0 8px #1ee69a' }} aria-hidden="true" />
              <span>{t.enterLab}</span>
              <span className="lp-mm-badge">WORKSPACE</span>
            </button>
            <button
              type="button"
              className="lp-mm-node is-spark"
              disabled={busy}
              onClick={() => {
                setMindmapPinned(false);
                setMindmapOpen(false);
                onOpenSpark();
              }}
            >
              <span className="lp-mm-dot" style={{ background: '#ff4d79', boxShadow: '0 0 8px #ff4d79' }} aria-hidden="true" />
              <span>{t.spark}</span>
              <span className="lp-mm-badge">PRISM GALLERY</span>
            </button>
          </div>
        </div>
      </div>
      {error && <p id="lp-error" className="lp-error" role="alert">{error}</p>}
    </div>
    <a className="lp-scroll-cue" href="#overview"><span>{t.overview}</span><ArrowDown size={15} /></a>
  </section><LandingVideoShowcase onSelectVideo={id => onOpenSpark(id)} /></>;
}
