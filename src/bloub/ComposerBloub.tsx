import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Snowflake } from 'lucide-react';
import { useReducedMotion } from '../useReducedMotion';
import { BloubAvatar } from './BloubAvatar';
import type { BloubAvatarConfig } from './bloubConfig';
import type { Look } from './bot/engine';
import type { ExpressionId } from './bot/expressions';
import { COLOR_BY_ID } from './bot/skins';
import './composer-bloub.css';

type Props = {
  avatar: BloubAvatarConfig;
  launchpad: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  formRef: RefObject<HTMLFormElement | null>;
  snow: boolean;
  draft: string;
  imageCount: number;
  running: boolean;
  completed: boolean;
};

const durations = { greet: 2350, wave: 1400, read: 1600, inspect: 2600, celebrate: 1450, wake: 950 };
type Reaction = keyof typeof durations;
type Spot = 'edge' | 'beside' | 'above' | 'drift' | 'ledge';
type Beat = { spot: Spot; action: 'rest' | 'peek' | 'catch' | 'stretch' | 'walk' | 'sit' | 'tap' | 'hide' | 'shy' | 'wave'; ms: number };
type Pose = Reaction | Beat['action'] | 'think' | 'nap' | 'reach';

// The edge route also fits narrow composers. The longer loop takes the high
// path across the heading, then lands on the free stretch of the rim.
const edgeRoute: Beat[] = [
  { spot: 'edge', action: 'rest', ms: 1700 },
  { spot: 'ledge', action: 'walk', ms: 1700 },
  { spot: 'ledge', action: 'sit', ms: 3800 },
  { spot: 'ledge', action: 'tap', ms: 2000 },
  { spot: 'edge', action: 'peek', ms: 2800 },
  { spot: 'edge', action: 'hide', ms: 2500 },
  { spot: 'edge', action: 'shy', ms: 2400 },
];
const beside: Beat = { spot: 'beside', action: 'rest', ms: 3600 };
const lowRoute = [edgeRoute[0], beside, ...edgeRoute];
const skyRoute: Beat[] = [
  edgeRoute[0], beside,
  { spot: 'above', action: 'rest', ms: 4100 },
  { spot: 'drift', action: 'catch', ms: 3800 },
  { spot: 'above', action: 'stretch', ms: 2900 },
  { spot: 'beside', action: 'wave', ms: 2600 },
  ...edgeRoute,
];
const routes = { compact: edgeRoute, low: lowRoute, open: skyRoute };

const expressions: Partial<Record<Pose, ExpressionId>> = {
  greet: 'heureux', read: 'attentif', inspect: 'curieux', think: 'confus', celebrate: 'heureux',
  nap: 'somnolent', wake: 'surpris', peek: 'curieux', catch: 'excite', stretch: 'heureux',
  sit: 'blase', tap: 'attentif', hide: 'surpris', shy: 'timide', reach: 'curieux',
};

const looks: Partial<Record<Pose, Look>> = {
  read: { yaw: 13, pitch: -27, mix: 1, spin: 0, wander: 0.12 },
  inspect: { yaw: -12, pitch: -26, mix: 1, spin: 0, wander: 0.3 },
  think: { yaw: 22, pitch: 22, mix: 1, spin: 0, wander: 0.55 },
  catch: { yaw: 29, pitch: 18, mix: 1, spin: 0, wander: 0.14 },
  tap: { yaw: 23, pitch: -22, mix: 1, spin: 0, wander: 0.15 },
  hide: { yaw: 5, pitch: 21, mix: 1, spin: 0, wander: 0.3 },
};

function useNapping(busy: boolean) {
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    setAsleep(false);
    if (busy) return;
    let timer: number;
    const wake = () => {
      setAsleep(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAsleep(true), 45000);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'input', 'focusin'];
    for (const event of events) document.addEventListener(event, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of events) document.removeEventListener(event, wake);
    };
  }, [busy]);
  return asleep;
}

export function ComposerBloub({ avatar, launchpad, titleRef, formRef, snow, draft, imageCount, running, completed }: Props) {
  const perch = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [space, setSpace] = useState<keyof typeof routes>('compact');
  const [dragging, setDragging] = useState(false);
  const [reaction, setReaction] = useState<Reaction | null>(() => launchpad ? 'greet' : null);
  const lastDraft = useRef(draft);
  const lastImages = useRef(imageCount);
  const asleep = useNapping(running || dragging || !!reaction);
  const wasAsleep = useRef(false);

  useLayoutEffect(() => {
    const stage = perch.current;
    const heading = titleRef.current;
    const conversation = stage?.closest('.iua-conversation');
    if (!launchpad || !stage || !heading || !conversation) return;
    const measure = () => {
      const gap = (stage.clientWidth - heading.offsetWidth) / 2;
      const headroom = heading.getBoundingClientRect().top - conversation.getBoundingClientRect().top;
      stage.style.setProperty('--title-gap', gap + 'px');
      stage.style.setProperty('--title-height', heading.offsetHeight + 'px');
      if (stage.clientWidth <= 600 || gap < 135) setSpace('compact');
      else setSpace(headroom > 122 ? 'open' : 'low');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    observer.observe(conversation);
    if (stage.parentElement) observer.observe(stage.parentElement);
    return () => observer.disconnect();
  }, [launchpad, titleRef]);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const approach = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node && form.contains(event.relatedTarget))) setDragging(false);
    };
    const end = () => setDragging(false);
    form.addEventListener('dragover', approach);
    form.addEventListener('dragleave', leave);
    window.addEventListener('drop', end);
    window.addEventListener('dragend', end);
    return () => {
      form.removeEventListener('dragover', approach);
      form.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', end);
      window.removeEventListener('dragend', end);
    };
  }, [formRef]);

  useEffect(() => {
    if (wasAsleep.current && !asleep && !running && !dragging && !reaction) setReaction('wake');
    wasAsleep.current = asleep;
  }, [asleep, running, dragging, reaction]);

  useEffect(() => {
    if (completed && !running) setReaction('celebrate');
  }, [completed, running]);

  useEffect(() => {
    const addedImage = imageCount > lastImages.current;
    const edited = draft !== lastDraft.current;
    lastImages.current = imageCount;
    lastDraft.current = draft;
    if (running) setReaction(null);
    else if (addedImage) setReaction('inspect');
    else if (edited) setReaction(draft ? 'read' : null);
  }, [draft, imageCount, running]);

  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => setReaction(null), durations[reaction]);
    return () => window.clearTimeout(timer);
  }, [reaction, draft, imageCount]);

  const roam = launchpad && !reduced && !draft && !dragging && !running && !reaction && !asleep;
  const route = routes[space];
  const [step, setStep] = useState(0);
  const beat = route[step] ?? route[0];
  useEffect(() => {
    if (!roam) return;
    const timer = window.setTimeout(() => setStep(current => (current + 1) % route.length), beat.ms);
    return () => window.clearTimeout(timer);
  }, [roam, route, beat]);
  useEffect(() => { setStep(0); }, [roam, route]);

  const spot = roam ? beat.spot : 'edge';
  let pose: Pose = roam ? beat.action : 'rest';
  if (pose === 'catch' && !snow) pose = 'stretch';
  if (asleep) pose = 'nap';
  if (reaction) pose = reaction;
  if (dragging) pose = 'reach';
  if (running) pose = 'think';

  return (
    <div ref={perch} className="bloub-perch" data-home={launchpad} data-space={space} data-pose={pose} data-spot={spot}
      style={{ '--bloub-ink': COLOR_BY_ID.get(avatar.color)?.hex } as CSSProperties}>
      <button type="button" className="bloub-companion" aria-label={roam ? '让 Bloub 换个动作' : '和 Bloub 打招呼'}
        onClick={() => roam ? setStep(current => (current + 1) % route.length) : setReaction('wave')} disabled={running}>
        <span className="bloub-window">
          <span className="bloub-head">
            <BloubAvatar {...avatar} size={78} expression={expressions[pose] ?? avatar.expression}
              state={pose === 'wave' ? 'wink' : 'idle'} look={looks[pose]}
              followPointer={pose === 'rest' || pose === 'reach' || pose === 'sit' || pose === 'peek'} />
          </span>
        </span>
        <span className="bloub-paw is-left" />
        <span className="bloub-paw is-right" />
        {(pose === 'walk' || pose === 'sit') && <span className="bloub-feet" aria-hidden="true"><i /><i /></span>}
        {pose === 'catch' && <Snowflake aria-hidden="true" className="bloub-flake" />}
        {pose === 'celebrate' && <span className="bloub-confetti" aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => <i key={index} style={{ rotate: (index - 4.5) * 21 + 'deg' }} />)}
        </span>}
      </button>
    </div>
  );
}
