import { useEffect, useRef } from 'react';
import { ArrowDown, LoaderCircle } from 'lucide-react';
import { useDict } from './i18n';
import { landingPromptModels } from './landing-prompt-models';
import LandingVideoShowcase from './LandingVideoShowcase';
import VgpuPrismBackground from './VgpuPrismBackground';
import './landing-prompt-hero.css';

const messages = {
  'zh-CN': {
    title: '创作灵感，成为灵感',
    subtitle: '探索发现，让灵感先做一次实验',
    models: 'AI 创作模型',
    start: '开始创作',
    preparing: '正在进入…',
    overview: '认识 AI Creative Lab',
  },
  en: {
    title: 'Create inspiration.\nBecome inspiration.',
    subtitle: 'Explore. Discover. Put inspiration to the test.',
    models: 'AI creative models',
    start: 'Start',
    preparing: 'Opening…',
    overview: 'Meet AI Creative Lab',
  },
};

export default function LandingPromptHero({ onEnter, busy, error }: {
  onEnter: () => void; busy: boolean; error?: string;
}) {
  const t = useDict(messages);
  const section = useRef<HTMLElement>(null);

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
        <span className={`lp-reticle-wrap${busy ? ' is-busy' : ''}`}>
          <i className="lp-reticle-corner tl" aria-hidden="true" />
          <i className="lp-reticle-corner tr" aria-hidden="true" />
          <i className="lp-reticle-corner bl" aria-hidden="true" />
          <i className="lp-reticle-corner br" aria-hidden="true" />
          <button type="button" className="lp-start-btn" data-ui-target="landing-start-creating" aria-label={busy ? t.preparing : t.start} title={busy ? t.preparing : t.start} disabled={busy} onClick={onEnter}>
            <span className="lp-reticle-led" aria-hidden="true" />
            <span>{busy ? t.preparing : t.start}</span>
            <span className="lp-reticle-code" aria-hidden="true">{busy ? <LoaderCircle className="spin" size={13} /> : 'RUN ↵'}</span>
          </button>
        </span>
      </div>
      {error && <p id="lp-error" className="lp-error" role="alert">{error}</p>}
    </div>
    <a className="lp-scroll-cue" href="#overview"><span>{t.overview}</span><ArrowDown size={15} /></a>
  </section><LandingVideoShowcase /></>;
}
