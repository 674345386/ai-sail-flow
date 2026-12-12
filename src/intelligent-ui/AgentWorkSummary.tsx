import { memo, useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, Atom, ChevronRight, FileText, Globe, Sparkles, Square, Terminal, Wrench } from 'lucide-react';
import type { AgentWork, AgentWorkStep, AgentWorkStepKind } from '../../shared/agent-message';
import { formatAgentWorkDuration } from '../../shared/agent-work';
import { useLang } from '../i18n';
import { agentTransportPhase } from './agent-transport';
import { formatFeedHeadline, hasCodingTaskSignal, normalizeStepLabel, STREAMING_CODE_SIGNAL, URL_ONLY } from './work-summary-classifier';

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

function stepKindLabel(kind: AgentWorkStepKind, english: boolean) {
  if (english) {
    switch (kind) {
      case 'think': return 'Think';
      case 'search': return 'Search';
      case 'fetch': return 'Fetch';
      case 'tool': return 'Tool';
      case 'command': return 'Run';
      case 'reply': return 'Write';
      case 'status': return 'Status';
    }
  }
  switch (kind) {
    case 'think': return '思考';
    case 'search': return '搜索';
    case 'fetch': return '读取';
    case 'tool': return '工具';
    case 'command': return '命令';
    case 'reply': return '生成';
    case 'status': return '准备';
  }
}

function StepIcon({ kind, size = 14 }: { kind: AgentWorkStepKind; size?: number }) {
  switch (kind) {
    case 'search': return <Globe size={size} aria-hidden="true" />;
    case 'fetch': return <FileText size={size} aria-hidden="true" />;
    case 'tool': return <Wrench size={size} aria-hidden="true" />;
    case 'command': return <Terminal size={size} aria-hidden="true" />;
    case 'reply': return <Sparkles size={size} aria-hidden="true" />;
    case 'think':
    case 'status':
    default:
      return <Atom size={size} aria-hidden="true" />;
  }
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

interface AgentWorkSummaryProps {
  work: AgentWork;
  userPrompt?: string;
  priorContext?: string;
  streamingReplyText?: string;
}

function AgentWorkSummaryInner({ work, userPrompt, priorContext, streamingReplyText }: AgentWorkSummaryProps) {
  const { lang } = useLang();
  const english = lang === 'en';
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now);
  const panelId = useId();
  const running = work.status === 'running';
  const failed = work.status === 'failed';

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, work.startedAt]);

  const end = running ? now : Date.parse(work.finishedAt ?? '');
  const elapsed = end - Date.parse(work.startedAt);
  const duration = formatAgentWorkDuration(elapsed, english);
  const displayDuration = duration && work.estimated && english ? `~${duration}` : duration;

  const normalizedSteps = useMemo(() => {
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
    const codingTurn = hasCodingTaskSignal(userPrompt, priorContext);
    for (let i = 0; i < normalizedSteps.length; i++) {
      const step = normalizedSteps[i];
      // Skip intermediate "writing reply" placeholders between tool turns; keep only if active at the end.
      if (step.kind === 'reply' && i < lastIndex) continue;
      const headline = formatFeedHeadline(step, english, userPrompt, priorContext);
      if (!headline) continue;
      const prev = items.at(-1);
      if (prev && prev.headline === headline) continue;
      const baseKey = step.itemId || `${step.at}:${step.kind}`;
      const seen = keyCounts.get(baseKey) || 0;
      keyCounts.set(baseKey, seen + 1);
      items.push({ key: seen ? `${baseKey}#${seen}` : baseKey, headline });
    }
    const liveText = (streamingReplyText || '').trim();
    if (running && liveText) {
      const writingCode = STREAMING_CODE_SIGNAL.test(liveText) || (codingTurn && liveText.length >= 120);
      const liveHeadline = writingCode
        ? (english ? 'Writing interactive preview code' : '正在编写交互预览代码')
        : (english ? 'Writing response' : '正在生成回答内容');
      if (items.at(-1)?.headline !== liveHeadline) {
        items.push({ key: 'live-stream-output', headline: liveHeadline });
      }
    }
    return items;
  }, [normalizedSteps, english, userPrompt, priorContext, running, streamingReplyText]);

  const latestFeedItem = feedItems.at(-1);

  const transport = agentTransportPhase(work.steps.at(-1)?.label);
  const phaseTitle = running
    ? (transport?.[lang] ?? (english ? 'Thinking it through' : '正在思考中'))
    : failed
      ? (english ? 'Request failed' : '处理失败')
      : work.status === 'interrupted'
        ? (english ? 'Stopped' : '已停止')
        : (english ? 'Thought it through' : '已完成分析');

  const collapsedSummary = failed
    ? work.error
    : (!running && latestFeedItem?.headline)
      ? latestFeedItem.headline
      : undefined;

  const visibleRowCount = Math.min(FEED_VISIBLE_ROWS, feedItems.length);
  const scrollOffset = Math.max(0, feedItems.length - FEED_VISIBLE_ROWS) * FEED_ROW_HEIGHT;

  const renderHeaderIcon = () => {
    if (failed) return <AlertCircle size={15} aria-hidden="true" />;
    if (!running && work.status === 'interrupted') return <Square size={12} aria-hidden="true" />;
    return <OrbitDotsGlyph active={running} />;
  };

  return (
    <section
      className={`iua-work-summary${running ? ' is-running' : ''}${expanded ? ' is-expanded' : ''}${failed ? ' is-failed' : ''}`}
      aria-label={phaseTitle}
    >
      <button
        type="button"
        className="iua-work-header"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded(open => !open)}
        title={collapsedSummary || phaseTitle}
      >
        <span className="iua-work-icon">{renderHeaderIcon()}</span>
        <span className="iua-work-header-line">
          <span className="iua-work-phase">{phaseTitle}</span>
          <ChevronRight className="iua-work-chevron" size={14} aria-hidden="true" />
          {!running && collapsedSummary && (
            <>
              <span className="iua-work-dot" aria-hidden="true">·</span>
              <span className="iua-work-preview">{collapsedSummary}</span>
            </>
          )}
        </span>
        {displayDuration && (
          <span className="iua-work-duration">
            {work.estimated && !english ? `约 ${displayDuration}` : displayDuration}
          </span>
        )}
      </button>

      {running && !expanded && feedItems.length > 0 && (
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

      {expanded && (
        <div className="iua-work-details" id={panelId}>
          {work.estimated && duration && (
            <p className="iua-work-note">
              {english ? 'Duration estimated from the question and last saved reply.' : '耗时根据提问与最后一条回答的时间估算。'}
            </p>
          )}
          {normalizedSteps.length ? (
            <ol className="iua-work-steps">
              {normalizedSteps.map((step, index) => {
                const isLastRunning = running && index === normalizedSteps.length - 1;
                const isUrl = URL_ONLY.test(step.text);
                return (
                  <li
                    key={`${step.at}:${index}`}
                    className={`iua-work-step${isLastRunning ? ' is-active' : ''}`}
                    title={step.text}
                  >
                    <span className="iua-work-icon">
                      <StepIcon kind={step.kind} size={14} />
                    </span>
                    <span className="iua-work-step-line">
                      <span className="iua-work-step-kind">{stepKindLabel(step.kind, english)}</span>
                      <span className="iua-work-dot" aria-hidden="true">·</span>
                      {isUrl ? (
                        <a
                          className="iua-work-step-link"
                          href={step.text}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {step.text}
                        </a>
                      ) : (
                        <span className="iua-work-step-text">{step.text}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="iua-work-note">
              {english ? 'No activity details were saved for this conversation.' : '这轮历史对话没有保存处理详情。'}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export const AgentWorkSummary = memo(AgentWorkSummaryInner, (prev, next) => {
  if (
    prev.userPrompt !== next.userPrompt
    || prev.priorContext !== next.priorContext
    || prev.streamingReplyText !== next.streamingReplyText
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
