import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Expand, Pause, Play, VolumeX, X } from 'lucide-react';
import { useDict } from './i18n';
import { SPARK_ITEMS } from './spark-gallery-data';
import { useReducedMotion } from './useReducedMotion';
import './landing-video-showcase.css';

const examples = [
  { id: 'commercial-en-v4', duration: '1:43' },
  { id: 'scenic-aerial-bloom', duration: '1:13' },
  { id: 'travel-vlog', duration: '0:10' },
  { id: 'motion-graphics', duration: '1:13' },
  { id: 'fashion-ad', duration: '0:10' },
] as const;
type Example = typeof examples[number];
const sequence = [...examples, ...examples];
const images = SPARK_ITEMS.filter(item => item.type === 'image');
const asset = (id: Example['id'], suffix: string) => `/assets/landing/video-examples/${id}${suffix}`;

const copy = {
  'zh-CN': {
    title: '创作示例', hint: '点击作品，在 Spark 中查看与改编', pause: '暂停轮播', resume: '继续轮播',
    videos: '视频作品', images: '图片作品', open: '在 Spark 中打开', close: '关闭播放器', muted: '静音预览', unsupported: '浏览器无法播放此视频。',
    examples: {
      'commercial-en-v4': { title: '未来科技宣传片', detail: '电影感剪辑 · 品牌叙事' },
      'scenic-aerial-bloom': { title: '航拍风光', detail: '雪山、沙丘与海岸 · 从黑白到彩色' },
      'travel-vlog': { title: '旅行生活 Vlog', detail: '实景叙事 · 氛围剪辑' },
      'motion-graphics': { title: '程序化动效演示', detail: '动态图形 · 视觉特效' },
      'fashion-ad': { title: '时尚创意广告', detail: '服饰展示 · 创意转场' },
    },
  },
  en: {
    title: 'Creative examples', hint: 'Open any work in Spark to explore or remix it', pause: 'Pause carousel', resume: 'Resume carousel',
    videos: 'Videos', images: 'Images', open: 'Open in Spark', close: 'Close player', muted: 'Muted preview', unsupported: 'Your browser cannot play this video.',
    examples: {
      'commercial-en-v4': { title: 'Future technology commercial', detail: 'Cinematic editing · Brand storytelling' },
      'scenic-aerial-bloom': { title: 'Aerial landscapes', detail: 'Mountains, dunes & coasts · From monochrome to color' },
      'travel-vlog': { title: 'Travel & lifestyle vlog', detail: 'Visual storytelling · Atmosphere' },
      'motion-graphics': { title: 'Procedural motion graphics', detail: 'Motion design · Visual effects' },
      'fashion-ad': { title: 'Creative fashion ad', detail: 'Fashion showcase · Creative transitions' },
    },
  },
};

export default function LandingMediaShowcase({ onOpenSpark, sparkOpen }: {
  onOpenSpark: (id: string) => void;
  sparkOpen: boolean;
}) {
  const t = useDict(copy);
  const titleId = 'examples';
  const section = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const reducedMotion = useReducedMotion();
  const [hidden, setHidden] = useState(() => document.hidden);
  const stopped = paused || !inView || hidden || reducedMotion || sparkOpen;

  useEffect(() => {
    const updateVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', updateVisibility);
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.1 });
    if (section.current) observer.observe(section.current);
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const rail = viewport.current;
    if (!rail) return;
    const videos = Array.from(rail.querySelectorAll<HTMLVideoElement>('video'));
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (!stopped && entry.isIntersecting) {
          if (!video.getAttribute('src')) video.src = video.dataset.preview!;
          video.muted = true;
          void video.play().catch(() => { /* The poster remains visible if autoplay is unavailable. */ });
        } else video.pause();
      }
    }, { root: rail, threshold: 0.15 });
    videos.forEach(video => observer.observe(video));
    return () => {
      observer.disconnect();
      videos.forEach(video => video.pause());
    };
  }, [stopped]);

  return <section ref={section} className="lvs-showcase" aria-labelledby={titleId}>
    <header className="lvs-heading">
      <div><h2 id={titleId}>{t.title}</h2><span>{t.hint}</span></div>
      {!reducedMotion && <button type="button" className="lvs-pause" aria-pressed={paused} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}<span>{paused ? t.resume : t.pause}</span>
      </button>}
    </header>
    <div ref={viewport} className="lvs-viewport" role="group" aria-label={t.videos}>
      <div className="lvs-track" data-paused={stopped}>
        {[0, 1].map(group => <div className="lvs-group" key={group} aria-hidden={group === 1 || undefined}>
          {sequence.map((example, index) => {
            const duplicate = group === 1 || index >= examples.length;
            const label = t.examples[example.id];
            return <button type="button" className="lvs-card" key={`${example.id}-${index}`} tabIndex={duplicate ? -1 : 0}
              aria-hidden={duplicate || undefined} aria-label={`${t.open} · ${label.title}`} aria-haspopup="dialog"
              onClick={() => onOpenSpark(example.id)}>
              <video data-preview={asset(example.id, '-preview.mp4')} poster={asset(example.id, '.jpg')} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" disablePictureInPicture />
              <span className="lvs-muted" title={t.muted}><VolumeX size={14} aria-hidden="true" /></span>
              <span className="lvs-duration">{example.duration}</span>
              <span className="lvs-caption"><span><strong>{label.title}</strong><span>{label.detail}</span></span><span className="lvs-play"><Play size={18} fill="currentColor" aria-hidden="true" /></span></span>
            </button>;
          })}
        </div>)}
      </div>
    </div>
    <div className="lvs-viewport lvs-images" role="group" aria-label={t.images}>
      <div className="lvs-track" data-paused={stopped}>
        {[false, true].map(duplicate => <div className="lvs-group" key={String(duplicate)} aria-hidden={duplicate || undefined}>
          {images.map(item => <button type="button" key={item.id} className="lvs-card" data-aspect={item.aspect}
            tabIndex={duplicate ? -1 : 0} aria-label={`${t.open} · ${item.title}`} aria-haspopup="dialog"
            onClick={() => onOpenSpark(item.id)}>
            <img src={item.src} alt="" style={{ objectPosition: item.focal }} fetchPriority="low" decoding="async" />
            <span className="lvs-caption"><strong>{item.title}</strong><Expand size={16} aria-hidden="true" /></span>
          </button>)}
        </div>)}
      </div>
    </div>
  </section>;
}

export function ExampleVideoPlayer({ id, onClose }: { id: Example['id']; onClose: () => void }) {
  const t = useDict(copy);
  const dialogTitleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current!;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    return () => {
      modal.querySelector('video')?.pause();
      modal.close();
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  return <dialog ref={dialog} className="lvs-dialog" aria-labelledby={dialogTitleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
    <header className="lvs-player-heading">
      <div><h2 id={dialogTitleId}>{t.examples[id].title}</h2><p>{t.examples[id].detail}</p></div>
      <button type="button" className="lvs-close" aria-label={t.close} onClick={onClose}><X size={21} /></button>
    </header>
    <video className="lvs-player" src={asset(id, '.mp4')} poster={asset(id, '.jpg')} controls autoPlay playsInline preload="metadata">{t.unsupported}</video>
  </dialog>;
}
