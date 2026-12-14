import { useEffect, useRef, useState } from 'react';
import './landing-toc.css';
import { useDict } from './i18n';
import { LANDING, type LandingMessages } from './landing-i18n';

type SectionId = Exclude<keyof LandingMessages['toc'], 'title'>;

export default function LandingToc() {
  const t = useDict(LANDING).toc;
  const nav = useRef<HTMLElement>(null);
  const [items, setItems] = useState<SectionId[]>([]);
  const [active, setActive] = useState<SectionId>();

  useEffect(() => {
    const page = nav.current?.parentElement;
    if (!page) return;
    const header = page.querySelector<HTMLElement>(':scope > .landing-nav');
    const sections = Array.from(page.querySelectorAll<HTMLElement>(':scope > section')).flatMap(section => {
      // Use the showcase heading as its anchor to preserve the editor's existing section path.
      const id = section.id || section.querySelector('h2[id]')?.id;
      if (!id || id === 'title' || !Object.hasOwn(t, id)) return [];
      return [{ id: id as SectionId, section }];
    });

    let visible = sections;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = header?.getBoundingClientRect().bottom ?? 0;
      const line = top + (window.innerHeight - top) * 0.3;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      let current: SectionId | undefined;
      for (const { id, section } of visible) {
        if (!atEnd && section.getBoundingClientRect().top > line) break;
        current = id;
      }
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const refresh = () => {
      visible = sections.filter(({ section }) => section.offsetHeight > 0);
      setItems(visible.map(({ id }) => id));
      schedule();
    };
    // Published editor settings can hide or restore sections after the first render.
    const observer = new ResizeObserver(refresh);
    sections.forEach(({ section }) => observer.observe(section));
    if (header) observer.observe(header);
    refresh();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [t]);

  const go = (id: SectionId) => {
    const target = document.getElementById(id);
    if (!target) return;
    const header = nav.current?.parentElement?.querySelector<HTMLElement>(':scope > .landing-nav');
    const offset = header ? Math.ceil(header.getBoundingClientRect().bottom) : 76;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - offset, behavior: reduced ? 'auto' : 'smooth' });
    setActive(id);
  };

  return <nav ref={nav} className={`landing-toc${active ? ' is-visible' : ''}`} aria-label={t.title} aria-hidden={!active} inert={!active}>
    <p className="landing-toc-title">{t.title}</p>
    <ol>
      {items.map(id => <li key={id}>
        <a href={`#${id}`} data-label={t[id]} aria-current={active === id ? 'location' : undefined} className={active === id ? 'is-active' : ''} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          go(id);
        }}>
          <span>{t[id]}</span>
        </a>
      </li>)}
    </ol>
  </nav>;
}
