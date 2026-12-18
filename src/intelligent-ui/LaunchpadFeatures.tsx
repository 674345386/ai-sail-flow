import { useId, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Bell, GalleryHorizontal, Gift, Play, X } from 'lucide-react';
import { useDict } from '../i18n';
import { ExampleVideoPlayer } from '../LandingVideoShowcase';
import './launchpad-features.css';

const filmId = 'scenic-aerial-bloom';
const dismissedKey = 'sail-launchpad-film-' + filmId;
const article = 'https://sgi-lab.com/blog/articles/archival-dialectic-collage-skill/';
const copy = {
  'zh-CN': {
    news: '最新动态', gallery: '灵感库', tasks: '任务进度',
    feature: '用参考视频尝试不同改编幅度',
    detail: '保留原片的镜头节奏，或换一套场景和光线。在灵感库里选一段视频，试试不同的改编方案。',
    tryFilm: '查看航拍案例', article: '从 14 张参考图到一个视觉 Skill', badge: '研究',
    summary: '把牡丹换成三棱镜，怎样保留原来的拼贴风格？', read: '阅读原文',
    title: '看看 AI Creative Lab 能做什么',
    description: '飞越雪山与海岸，看黑白风景一点点染上色彩。',
    watch: '观看短片', explore: '探索更多作品', dismiss: '关闭短片推荐',
  },
  en: {
    news: "What's new", gallery: 'Gallery', tasks: 'Task progress',
    feature: 'Remix a reference video',
    detail: 'Keep the pacing of a shot or change the light and scenery. Pick a video in the gallery to explore different ways to remix it.',
    tryFilm: 'Explore the aerial film', article: 'From 14 reference images to one visual skill', badge: 'Research',
    summary: 'How do you swap peonies for prisms and keep the same collage style?', read: 'Read article',
    title: 'See what AI Creative Lab can do',
    description: 'Watch a black-and-white landscape bloom into color.',
    watch: 'Watch the film', explore: 'Explore gallery', dismiss: 'Dismiss featured film',
  },
};

export interface LaunchpadTools {
  sidebarToggle: ReactNode;
  account: ReactNode;
  onOpenTasks: () => void;
  onOpenGallery: (itemId?: string) => void;
}

export function LaunchpadHeader({ tools, palette }: { tools: LaunchpadTools; palette: ReactNode }) {
  const t = useDict(copy);
  const updatesId = useId();
  const updates = useRef<HTMLDivElement>(null);
  return <header className="iua-launchpad-header">
    {tools.sidebarToggle}
    <div className="iua-launchpad-tools">
      <button type="button" popoverTarget={updatesId} aria-label={t.news} title={t.news}>
        <Gift size={15} aria-hidden="true" /><span>{t.news}</span>
      </button>
      <div ref={updates} id={updatesId} popover="auto" className="iua-launchpad-news">
        <strong>{t.feature}</strong>
        <p>{t.detail}</p>
        <button type="button" onClick={() => { updates.current?.hidePopover(); tools.onOpenGallery(filmId); }}>
          {t.tryFilm}<ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
      <button type="button" className="iua-launchpad-gallery" aria-label={t.gallery} title={t.gallery} onClick={() => tools.onOpenGallery()}>
        <GalleryHorizontal size={16} aria-hidden="true" /><span>{t.gallery}</span>
      </button>
      {palette}
      <button type="button" className="iua-launchpad-tasks" aria-label={t.tasks} title={t.tasks} onClick={tools.onOpenTasks}>
        <Bell size={16} aria-hidden="true" />
      </button>
      <div className="iua-launchpad-account">{tools.account}</div>
    </div>
  </header>;
}

export function LaunchpadHighlights({ onOpenGallery }: Pick<LaunchpadTools, 'onOpenGallery'>) {
  const t = useDict(copy);
  const [playing, setPlaying] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(dismissedKey) === 'hidden'; } catch { return false; }
  });
  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(dismissedKey, 'hidden'); } catch { /* In-memory only. */ }
  }
  return <div className="iua-launchpad-highlights">
    <a className="iua-launchpad-article" href={article} target="_blank" rel="noopener noreferrer">
      <img className="iua-launchpad-cover" src="/assets/research/archival-dialectic-collage.webp" alt="" width="68" height="44" />
      <span className="iua-launchpad-article-copy">
        <strong>{t.article}<span>{t.badge}</span></strong>
        <small>{t.summary}</small>
      </span>
      <span className="iua-launchpad-read">{t.read}</span><ArrowUpRight size={16} aria-hidden="true" />
    </a>
    {!dismissed && <section className="iua-launchpad-film">
      <button type="button" className="iua-launchpad-dismiss" aria-label={t.dismiss} title={t.dismiss} onClick={dismiss}><X size={15} aria-hidden="true" /></button>
      <h2>{t.title}</h2>
      <p>{t.description}</p>
      <div className="iua-launchpad-film-actions">
        <button type="button" aria-haspopup="dialog" onClick={() => setPlaying(true)}>
          <Play size={15} fill="currentColor" aria-hidden="true" />{t.watch}
        </button>
        <button type="button" onClick={() => onOpenGallery()}>{t.explore}</button>
      </div>
    </section>}
    {playing && <ExampleVideoPlayer id={filmId} onClose={() => setPlaying(false)} />}
  </div>;
}
