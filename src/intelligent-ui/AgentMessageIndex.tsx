import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { legacyActionMeta, type AgentMessage } from '../../shared/agent-message';
import { useLang } from '../i18n';
import { pageZoom } from '../pageZoom';
import { TurnIndex } from './TurnIndex';

const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function readingIndex(log: HTMLElement, prompts: HTMLCollectionOf<Element>) {
  if (log.scrollHeight - log.scrollTop - log.clientHeight <= 2) return prompts.length - 1;
  const box = log.getBoundingClientRect();
  const line = box.top + Math.min(98 * pageZoom(), box.height * 0.23);
  let low = 0, high = prompts.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (prompts[mid].getBoundingClientRect().top <= line) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

type Props = { messages: AgentMessage[]; scrollRef: RefObject<HTMLDivElement | null> };

export const AgentMessageIndex = memo(function AgentMessageIndex({ messages, scrollRef }: Props) {
  const { lang } = useLang();
  const en = lang === 'en';
  const destination = useRef<{ index: number; top: number } | null>(null);
  const [current, setCurrent] = useState(messages.length - 1);
  const entries = useMemo(() => messages.map((message, index) => {
    const action = message.action || legacyActionMeta(message.text);
    const title = action?.title || message.text.trim() || message.images?.[0]?.name
      || message.videos?.[0]?.name || message.audios?.[0]?.name || (en ? 'Attachment' : '附件');
    const date = new Date(message.createdAt);
    return { id: message.id, label: String(index + 1), title, sent: message.createdAt, date: Number.isNaN(date.getTime()) ? '' : dateLabel.format(date) };
  }), [messages, en]);

  useLayoutEffect(() => {
    const log = scrollRef.current;
    if (!log) return;
    // The live collection also reflects replacement of an optimistic message by the saved one.
    const prompts = log.getElementsByClassName('iua-message-user');
    let frame = 0;
    const read = () => {
      frame = 0;
      if (!prompts.length) return;
      const target = destination.current;
      // Several short turns can share the last scroll position. Honor an explicit jump.
      setCurrent(target && target.index < prompts.length && Math.abs(log.scrollTop - target.top) < 1
        ? target.index : readingIndex(log, prompts));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(read); };
    const release = () => { destination.current = null; };
    // Replies, images and expanded work summaries can move the reading line without a scroll event.
    const resize = new ResizeObserver(schedule);
    resize.observe(log);
    for (const child of log.children) resize.observe(child);
    const changes = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.removedNodes) if (node instanceof Element) resize.unobserve(node);
        for (const node of record.addedNodes) if (node instanceof Element) resize.observe(node);
      }
      schedule();
    });
    changes.observe(log, { childList: true });
    log.addEventListener('scroll', schedule, { passive: true });
    log.addEventListener('pointerdown', release);
    log.addEventListener('wheel', release, { passive: true });
    log.addEventListener('keydown', release);
    read();
    return () => {
      window.cancelAnimationFrame(frame);
      changes.disconnect();
      resize.disconnect();
      log.removeEventListener('scroll', schedule);
      log.removeEventListener('pointerdown', release);
      log.removeEventListener('wheel', release);
      log.removeEventListener('keydown', release);
    };
  }, [scrollRef]);

  function scrollChat(event: WheelEvent) {
    const log = scrollRef.current;
    if (!log) return;
    destination.current = null;
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? log.clientHeight : 1 / pageZoom();
    log.scrollTop += event.deltaY * unit;
  }

  function jump(index: number) {
    const log = scrollRef.current;
    const prompt = log?.getElementsByClassName('iua-message-user')[index];
    if (!log || !prompt) return;
    const offset = (prompt.getBoundingClientRect().top - log.getBoundingClientRect().top) / pageZoom();
    const top = Math.max(0, Math.min(log.scrollHeight - log.clientHeight, log.scrollTop + offset - 16));
    destination.current = { index, top };
    setCurrent(index);
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    log.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' });
    if (!instant) (prompt.querySelector('.iua-user-bubble, .iua-action-pill') || prompt).animate(
      [{ boxShadow: '0 0 0 2px rgb(37 99 235 / 35%)', offset: 0.45 }, { boxShadow: 'none' }],
      { duration: 1350, easing: 'ease-out' },
    );
  }

  return <TurnIndex kind="messages" entries={entries} current={current} onJump={jump} onWheel={scrollChat} />;
});
