import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronRight, Square } from 'lucide-react';
import type { AgentWork, AgentWorkStep, AgentWorkStepKind } from '../../shared/agent-message';
import { formatAgentWorkDuration } from '../../shared/agent-work';
import { computeCacheHitRate, formatCacheHitRate, formatCompactTokens, formatTokenUsageTooltip } from '../../shared/token-usage';
import { useLang } from '../i18n';
import { agentTransportPhase } from './agent-transport';
import { AgentExecutionDiagram, type NormalizedWorkStep } from './AgentExecutionDiagram';
import { formatFeedHeadline, normalizeStepLabel, URL_ONLY } from './work-summary-classifier';

const FEED_ROW_HEIGHT = 26;
const FEED_VISIBLE_ROWS = 3;

function inferStepKind(step: AgentWorkStep): AgentWorkStepKind {
  if (step.kind) return step.kind;
  if (agentTransportPhase(step.label)) return 'status';
  const text = `${step.label} ${step.detail || ''}`;
  if (URL_ONLY.test(step.detail?.trim() || '') || /读取网页|抓取|Fetch/i.test(text)) return 'fetch';
  if (/查询资料|搜索|Search/i.test(text)) return 'search';
  if (/执行命令|命令|Terminal|Shell/i.test(text)) return 'command';
  if (/生成回答|回答|Reply|Write/i.test(text)) return 'reply';
  if (/思考|分析|Think/i.test(text)) return 'think';
  return 'tool';
}

function OrbitDotsGlyph({ active }: { active: boolean }) {
  return (
    <svg
      className={`iua-work-orbit${active ? ' is-active' : ''}`}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle className="iua-work-orbit-dot is-a" cx="5.2" cy="5.2" r="1.35" />
      <circle className="iua-work-orbit-dot is-b" cx="10.8" cy="5.2" r="1.35" />
      <circle className="iua-work-orbit-dot is-c" cx="10.8" cy="10.8" r="1.35" />
      <circle className="iua-work-orbit-dot is-d" cx="5.2" cy="10.8" r="1.35" />
    </svg>
  );
}

function stepDisplayText(step: AgentWorkStep, kind: AgentWorkStepKind) {
  const cleanLabel = normalizeStepLabel(step.label).replace(/[…]+$/, '').trim();
  const detail = step.detail?.replace(/\s+/g, ' ').trim();
  if (detail) {
    if (kind === 'tool' && cleanLabel && !detail.startsWith(cleanLabel)) return `${cleanLabel} · ${detail}`;
    return detail;
  }
  return cleanLabel || step.label;
}

/**
 * Isolated ref-driven timer so 1s elapsed ticks never re-render AgentWorkSummary or the SVG diagram.
 */
const LiveElapsedDuration = memo(function LiveElapsedDuration({
  startedAt,
  finishedAt,
  running,
  estimated,
  english,
}: {
  startedAt: string;
  finishedAt?: string;
  running: boolean;
  estimated?: boolean;
  english: boolean;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const startMs = Date.parse(startedAt);

  useEffect(() => {
    if (!running || !Number.isFinite(startMs)) return;
    const sync = () => {
      if (!spanRef.current) return;
      const text = formatAgentWorkDuration(Date.now() - startMs, english);
      spanRef.current.textContent = text || '';
    };
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [running, startMs, english]);

  if (running) {
    const initial = Number.isFinite(startMs) ? formatAgentWorkDuration(Date.now() - startMs, english) : '';
    return <span ref={spanRef} className="iua-work-duration">{initial}</span>;
  }

  const endMs = Date.parse(finishedAt ?? '');
  const duration = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? formatAgentWorkDuration(endMs - startMs, english)
    : '';
  if (!duration) return null;
  const formatted = estimated ? (english ? `~${duration}` : `约 ${duration}`) : duration;
  return <span className="iua-work-duration">{formatted}</span>;
});

interface AgentWorkSummaryProps {
  work: AgentWork;
  userPrompt?: string;
  priorContext?: string;
  hasReplyStarted?: boolean;
  streamingReplyText?: string;
  modelLabel?: string;
  effortLabel?: string;
  onOpenTrajectory?: () => void;
}

function AgentWorkSummaryInner({
  work,
  userPrompt,
  priorContext,
  hasReplyStarted,
  streamingReplyText,
  modelLabel,
  effortLabel,
  onOpenTrajectory,
}: AgentWorkSummaryProps) {
  const { lang } = useLang();
  const english = lang === 'en';
  const panelId = useId();
  const running = work.status === 'running';
  const failed = work.status === 'failed';
  const replyStarted = Boolean(hasReplyStarted || streamingReplyText?.trim());

  // Lifecycle state machine:
  // - Auto-expand when a turn starts running (before first token)
  // - Auto-collapse at TTFT (exact moment replyStarted flips false -> true)
  // - Clicking header manually overrides open/closed state at any time
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const prevRunningRef = useRef(running);
  const prevReplyStartedRef = useRef(replyStarted);

  useEffect(() => {
    if (running && !prevRunningRef.current && !replyStarted) {
      setManualExpanded(null);
    }
    if (running && replyStarted && !prevReplyStartedRef.current) {
      setManualExpanded(null);
    }
    prevRunningRef.current = running;
    prevReplyStartedRef.current = replyStarted;
  }, [running, replyStarted]);

  const expanded = manualExpanded !== null ? manualExpanded : (running && !replyStarted);

  const usage = !running && work.usage && work.usage.inputTokens > 0 ? work.usage : undefined;
  const cacheHitRate = usage ? computeCacheHitRate(usage.inputTokens, usage.cachedInputTokens) : null;
  const cacheMissWarn = Boolean(usage && usage.inputTokens >= 20_000 && usage.cachedInputTokens === 0);

  const normalizedSteps = useMemo<NormalizedWorkStep[]>(() => {
    const mapped = work.steps.map(step => {
      const kind = inferStepKind(step);
      return {
        ...step,
        kind,
        text: stepDisplayText(step, kind),
        isTransport: kind === 'status',
      };
    });
    const meaningful = mapped.filter(step => !step.isTransport);
    return meaningful.length ? meaningful : mapped;
  }, [work.steps]);

  const feedItems = useMemo(() => {
    const items: { key: string; headline: string }[] = [];
    const keyCounts = new Map<string, number>();
    const lastIndex = normalizedSteps.length - 1;
    for (let i = 0; i < normalizedSteps.length; i++) {
      const step = normalizedSteps[i];
      if (step.kind === 'reply' && (i < lastIndex || !running)) continue;
      const headline = formatFeedHeadline(step, english, userPrompt, priorContext);
      if (!headline) continue;
      const prev = items.at(-1);
      if (prev && prev.headline === headline) continue;
      const baseKey = step.itemId || `${step.at}:${step.kind}`;
      const seen = keyCounts.get(baseKey) || 0;
      keyCounts.set(baseKey, seen + 1);
      items.push({ key: seen ? `${baseKey}#${seen}` : baseKey, headline });
    }
    return items;
  }, [normalizedSteps, english, userPrompt, priorContext, running]);

  const latestFeedItem = feedItems.at(-1);

  const transport = agentTransportPhase(work.steps.at(-1)?.label);
  const phaseTitle = running
    ? replyStarted
      ? (english ? 'Writing response' : '正在生成回答')
      : (transport?.[lang] ?? (english ? 'Thinking it through' : '正在思考中'))
    : failed
      ? (english ? 'Request failed' : '处理失败')
      : work.status === 'interrupted'
        ? (english ? 'Stopped' : '已停止')
        : (english ? 'Thought it through' : '已完成分析');

  const collapsedSummary = failed
    ? work.error
    : latestFeedItem?.headline;

  const visibleRowCount = Math.min(FEED_VISIBLE_ROWS, feedItems.length);
  const scrollOffset = Math.max(0, feedItems.length - FEED_VISIBLE_ROWS) * FEED_ROW_HEIGHT;

  const renderHeaderIcon = () => {
    if (failed) return <AlertCircle size={15} aria-hidden="true" />;
    if (!running && work.status === 'interrupted') return <Square size={12} aria-hidden="true" />;
    return <OrbitDotsGlyph active={running} />;
  };

  if (work.directImages) {
    const title = running ? (english ? 'Generating images' : '正在生成图片')
      : work.status === 'interrupted' ? (english ? 'Stopped' : '已停止')
      : failed ? (english ? 'Incomplete' : '部分图片未完成') : (english ? 'Images ready' : '图片已生成');
    return (
      <section className={`iua-work-summary${running ? ' is-running' : ''}${failed ? ' is-failed' : ''}`}>
        <button type="button" className="iua-work-header" onClick={onOpenTrajectory} title={english ? 'View generation timeline' : '查看生成记录'}>
          <span className="iua-work-icon">{renderHeaderIcon()}</span>
          <span className="iua-work-header-line">
            <span className="iua-work-phase">{title} · {work.directImages.completed}/{work.directImages.total}</span>
            <ChevronRight className="iua-work-chevron" size={14} aria-hidden="true" />
          </span>
          <LiveElapsedDuration startedAt={work.startedAt} finishedAt={work.finishedAt} running={running} english={english} />
        </button>
      </section>
    );
  }

  return (
    <section
      className={`iua-work-summary is-diagram-mode${running ? ' is-running' : ''}${expanded ? ' is-expanded' : ''}${failed ? ' is-failed' : ''}`}
      aria-label={phaseTitle}
    >
      <button
        type="button"
        className="iua-work-header"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setManualExpanded(!expanded)}
        title={collapsedSummary || phaseTitle}
      >
        <span className="iua-work-icon">{renderHeaderIcon()}</span>
        <span className="iua-work-header-line">
          <span className="iua-work-phase">{phaseTitle}</span>
          <ChevronRight className="iua-work-chevron" size={14} aria-hidden="true" />
          {collapsedSummary && (
            <>
              <span className="iua-work-dot" aria-hidden="true">·</span>
              <span className="iua-work-preview">{collapsedSummary}</span>
            </>
          )}
        </span>
        {running && !replyStarted && (
          <span className="iua-work-live-pill">LIVE</span>
        )}
        {usage && (
          <span
            className={`iua-work-usage${cacheMissWarn ? ' is-cache-miss' : ''}`}
            title={formatTokenUsageTooltip(usage)}
          >
            {formatCompactTokens(usage.inputTokens)} in · {formatCacheHitRate(cacheHitRate)} cached · {formatCompactTokens(usage.outputTokens)} out
          </span>
        )}
        <LiveElapsedDuration
          startedAt={work.startedAt}
          finishedAt={work.finishedAt}
          running={running}
          estimated={work.estimated}
          english={english}
        />
      </button>

      {running && !expanded && !replyStarted && feedItems.length > 0 && (
        <div className="iua-work-feed" role="status" aria-live="polite">
          <div
            className="iua-work-feed-viewport"
            style={{ height: `${visibleRowCount * FEED_ROW_HEIGHT}px` }}
          >
            <ol
              className="iua-work-feed-track"
              style={{ transform: `translateY(-${scrollOffset}px)` }}
            >
              {feedItems.map((item, index) => {
                const age = feedItems.length - 1 - index;
                const tier = age === 0 ? 'is-current' : age === 1 ? 'is-recent' : age === 2 ? 'is-faded' : 'is-exited';
                return (
                  <li key={item.key} className={`iua-work-feed-item ${tier}`} title={item.headline}>
                    <span>{item.headline}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      <div className="ed-inline-collapse" id={panelId} aria-hidden={!expanded}>
        {expanded && (
          <AgentExecutionDiagram
            work={work}
            steps={normalizedSteps}
            userPrompt={userPrompt}
            priorContext={priorContext}
            english={english}
            running={running}
            hasReplyStarted={replyStarted}
            modelLabel={modelLabel}
            effortLabel={effortLabel}
            onOpenTrajectory={onOpenTrajectory}
          />
        )}
      </div>
    </section>
  );
}

export const AgentWorkSummary = memo(AgentWorkSummaryInner, (prev, next) => {
  const prevReplyStarted = Boolean(prev.hasReplyStarted || prev.streamingReplyText?.trim());
  const nextReplyStarted = Boolean(next.hasReplyStarted || next.streamingReplyText?.trim());
  if (
    prev.userPrompt !== next.userPrompt
    || prev.priorContext !== next.priorContext
    || prevReplyStarted !== nextReplyStarted
    || prev.modelLabel !== next.modelLabel
    || prev.effortLabel !== next.effortLabel
  ) return false;
  const a = prev.work;
  const b = next.work;
  if (a === b) return true;
  if (
    a.status !== b.status
    || a.startedAt !== b.startedAt
    || a.finishedAt !== b.finishedAt
    || a.estimated !== b.estimated
    || a.error !== b.error
    || a.usage !== b.usage
    || a.steps.length !== b.steps.length
  ) return false;
  const lastA = a.steps.at(-1);
  const lastB = b.steps.at(-1);
  return (
    lastA?.at === lastB?.at
    && lastA?.kind === lastB?.kind
    && lastA?.label === lastB?.label
    && lastA?.detail === lastB?.detail
    && lastA?.itemId === lastB?.itemId
  );
});
