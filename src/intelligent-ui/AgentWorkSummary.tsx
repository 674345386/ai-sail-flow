import { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, Atom, ChevronUp, FileText, Globe, Sparkles, Square, Terminal, Wrench } from 'lucide-react';
import type { AgentWork, AgentWorkStep, AgentWorkStepKind } from '../../shared/agent-message';
import { formatAgentWorkDuration } from '../../shared/agent-work';
import { useLang } from '../i18n';

const URL_ONLY = /^https?:\/\/\S+$/i;

const TRANSPORT_LABELS = new Set([
  '已接收请求',
  '正在启动创作 Agent…',
  '正在连接创作 Agent…',
  '正在准备本轮请求…',
  '正在读取模型配置…',
  '正在创建会话…',
  '正在恢复会话…',
  '正在提交本轮请求…',
  '正在等待 Agent 响应…',
  '正在发送补充指令…',
]);

function normalizeStepLabel(label: string) {
  return label === '正在连接创作 Agent…' ? '正在准备本轮请求…' : label;
}

function inferStepKind(step: AgentWorkStep): AgentWorkStepKind {
  if (step.kind) return step.kind;
  const text = `${step.label} ${step.detail || ''}`;
  if (URL_ONLY.test(step.detail?.trim() || '') || /读取网页|抓取|Fetch/i.test(text)) return 'fetch';
  if (/查询资料|搜索|Search/i.test(text)) return 'search';
  if (/执行命令|命令|Terminal|Shell/i.test(text)) return 'command';
  if (/生成回答|回答|Reply|Write/i.test(text)) return 'reply';
  if (TRANSPORT_LABELS.has(step.label)) return 'status';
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

function DeepDiveGlyph() {
  return (
    <svg className="iua-work-dive-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.4 3.4L6.8 6.8L13.6 3.8L8.4 9.2L9.8 13.6L6.6 10.1L3.6 11.4L5.2 8.2L2.4 3.4Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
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

export function AgentWorkSummary({ work }: { work: AgentWork }) {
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
        isTransport: kind === 'status' || TRANSPORT_LABELS.has(step.label),
      };
    });
    const meaningful = mapped.filter(step => !step.isTransport);
    return meaningful.length ? meaningful : mapped;
  }, [work.steps]);

  const latestStep = normalizedSteps.at(-1);
  const latestKind: AgentWorkStepKind = latestStep?.kind || 'think';

  const phaseTitle = running
    ? (english ? 'Analyzing the request' : '正在分析请求')
    : failed
      ? (english ? 'Request failed' : '处理失败')
      : work.status === 'interrupted'
        ? (english ? 'Stopped' : '已停止')
        : (english ? 'Analyzed the request' : '已完成分析');

  const headerPreview = failed
    ? work.error
    : latestStep?.text
      || (displayDuration
        ? (english ? `Worked for ${displayDuration}` : work.estimated ? `约用时 ${displayDuration}` : `用时 ${displayDuration}`)
        : (english ? 'Awaiting response' : '等待回答'));

  const diveText = english
    ? `Deep diving for ${duration || '0s'} …`
    : `深度处理中 ${duration || '0 秒'} …`;

  const renderCollapsedIcon = () => {
    if (failed) return <AlertCircle size={15} aria-hidden="true" />;
    if (!running && work.status === 'interrupted') return <Square size={12} aria-hidden="true" />;
    return <StepIcon kind={latestKind} size={15} />;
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
        title={headerPreview}
      >
        <span className="iua-work-icon">
          {expanded ? <ChevronUp size={15} aria-hidden="true" /> : renderCollapsedIcon()}
        </span>
        <span className="iua-work-header-line">
          <span className="iua-work-phase">{phaseTitle}</span>
          {headerPreview && <>
            <span className="iua-work-dot" aria-hidden="true">·</span>
            <span className="iua-work-preview">{headerPreview}</span>
          </>}
        </span>
        {!running && displayDuration && (
          <span className="iua-work-duration">
            {work.estimated && !english ? `约 ${displayDuration}` : displayDuration}
          </span>
        )}
      </button>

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

      <div className="iua-work-divider" aria-hidden="true" />

      {running && (
        <div className="iua-work-live" role="status" aria-live="polite">
          <DeepDiveGlyph />
          <span>{diveText}</span>
        </div>
      )}
    </section>
  );
}
