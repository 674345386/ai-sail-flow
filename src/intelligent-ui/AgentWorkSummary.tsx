import { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, Atom, ChevronRight, FileText, Globe, Sparkles, Square, Terminal, Wrench } from 'lucide-react';
import type { AgentWork, AgentWorkStep, AgentWorkStepKind } from '../../shared/agent-message';
import { formatAgentWorkDuration } from '../../shared/agent-work';
import { useLang } from '../i18n';
import { agentTransportPhase } from './agent-transport';

const URL_ONLY = /^https?:\/\/\S+$/i;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SHORT_ID_PATTERN = /\b(?:stepId|videoId|audioId|projectId|itemId|proposalId|routeId)\s*[:=]?\s*[\w.-]+/gi;
const CJK_PATTERN = /[\u4e00-\u9fff]/g;
const RAW_SLUG_PATTERN = /^[a-z0-9_.:/-]+$/i;
const OPENUI_OR_CODE_PATTERN = /(?:```|^\s*[{[]|\b(?:root|const|let|var|function|return)\s*=|\b(?:Col|Row|Card|Grid|Badge|Title|Text|Button|Table|Chart|Map|MapMarker|Slider|Pressable|SearchImage|Icon|Spacer|Box|Carousel|Form|RadioGroup|SegmentedControl|HtmlView|Svg|Caption|IconButton|Popover|Flashcard|Timer|Celebration|Pronunciation|Quote)\s*\(|\$[a-z_]\w*\s*=|@[A-Z][a-zA-Z]+\s*\(|\b(?:openui|viewBox|gap tier|className)\b|[a-zA-Z_$][\w$]*\s*=\s*[A-Z][\w]*\s*\()/i;
const CODE_PUNCTUATION_PATTERN = /[{}[\]()=$@`]/;
const STARTS_WITH_CJK_PATTERN = /^[“"（(【\[]?[\u4e00-\u9fff]/;

const EXPERIMENT_ACTION_HEADLINES: Record<string, { zh: string; en: string }> = {
  'propose-routes': { zh: '规划并更新探索路线提案', en: 'Planning exploration routes' },
  'select-route': { zh: '切换并确认当前执行路线', en: 'Selecting the active route' },
  upsert: { zh: '同步并更新实验台步骤', en: 'Updating experiment workbench steps' },
  update: { zh: '更新实验台节点配置', en: 'Updating workbench node settings' },
  delete: { zh: '清理实验台冗余步骤', en: 'Removing unused workbench steps' },
  remove: { zh: '移除实验台步骤节点', en: 'Removing workbench step node' },
  run: { zh: '触发实验台节点执行', en: 'Running experiment workbench node' },
};

const FEED_ROW_HEIGHT = 26;
const FEED_VISIBLE_ROWS = 3;

function normalizeStepLabel(label: string) {
  return label === '正在连接创作 Agent…' ? '正在准备本轮请求…' : label;
}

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

function sanitizeInlineNoise(text: string) {
  return text
    .replace(UUID_PATTERN, '')
    .replace(SHORT_ID_PATTERN, '')
    .replace(/[*`#>_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[·:：\-—\s]+|[·:：\-—\s]+$/g, '')
    .trim();
}

function extractReadableClause(text: string, maxLength: number) {
  const cleaned = sanitizeInlineNoise(text);
  if (!cleaned) return '';
  const firstClause = cleaned.split(/[。！？\n;；]/).map(part => part.trim()).find(Boolean) || cleaned;
  return firstClause.length > maxLength ? `${firstClause.slice(0, maxLength - 1).trim()}…` : firstClause;
}

function summarizeThinkHeadline(detail: string | undefined, english: boolean) {
  const raw = (detail || '').trim();
  const cleaned = sanitizeInlineNoise(raw);
  if (!cleaned) return english ? 'Analyzing the request and context' : '分析当前需求与上下文';

  if (OPENUI_OR_CODE_PATTERN.test(raw)) {
    return english ? 'Designing interactive UI layout' : '构思交互界面与组件布局';
  }

  if (!english && !CODE_PUNCTUATION_PATTERN.test(cleaned)) {
    const clause = extractReadableClause(cleaned, 32);
    const nonSpaceLen = clause.replace(/\s+/g, '').length;
    const cjkInClause = (clause.match(CJK_PATTERN) || []).length;
    if (STARTS_WITH_CJK_PATTERN.test(clause) && cjkInClause >= 6 && nonSpaceLen > 0 && cjkInClause / nonSpaceLen >= 0.5) {
      return clause;
    }
  }

  if (/blocked|doesn'?t match|mismatch|not selected|needs-setup|env check|fallback/i.test(cleaned)) {
    return english ? 'Checking route compatibility and environment setup' : '校验当前执行路线与工具匹配条件';
  }
  if (/replace-audio|audio|bgm|music|soundtrack|voiceover/i.test(cleaned)) {
    return english ? 'Planning original audio and BGM processing' : '规划原片音轨与音频处理方案';
  }
  if (/ffmpeg|concat|trim|merge|transcode|mux/i.test(cleaned)) {
    return english ? 'Preparing FFmpeg media processing parameters' : '整理 FFmpeg 音视频处理参数';
  }
  if (/generate_image|text-to-image|photo|portrait|illustration|生图|图片生成/i.test(cleaned) && !/generate_video|compose_video|minimax|kling|veo|storyboard|视频/i.test(cleaned)) {
    return english ? 'Preparing image generation prompt and parameters' : '整理图片生成提示词与参数';
  }
  if (/storyboard|分镜|故事板|首尾帧/i.test(cleaned)) {
    return english ? 'Structuring storyboard scenes and keyframes' : '梳理分镜结构与关键帧方案';
  }
  if (/minimax|kling|veo|generate_video|compose_video|成片|视频生成|视频合成/i.test(cleaned)) {
    return english ? 'Planning video generation and composition' : '规划视频生成与成片合成步骤';
  }
  if (/route|propose|workflow|method|plan/i.test(cleaned)) {
    return english ? 'Evaluating the best exploration route' : '评估并规划当前探索路线';
  }
  if (/prompt|style|visual|aesthetic|camera/i.test(cleaned)) {
    return english ? 'Refining visual prompts and shot details' : '推敲画面提示词与镜头细节';
  }
  if (/quality|inspect|verify|check|review/i.test(cleaned)) {
    return english ? 'Inspecting generated outputs and quality' : '核验阶段产物与画面质量';
  }
  if (/\b(?:openui|component|interactive|layout|widget|card|checklist|dashboard|chart|map)\b|组件|页面|交互|卡片/i.test(cleaned)) {
    return english ? 'Designing interactive UI layout' : '构思交互界面与组件布局';
  }
  if (/\b(?:browse|web\s*search|look\s*up|verify|citation|source)\b|查询资料|检索|核验/i.test(cleaned)) {
    return english ? 'Evaluating information lookup needs' : '梳理需要核验的参考信息';
  }
  if (/\b(?:markdown|summary|concise|answer|write|outline|structure|section)\b|结论|总结|梳理|大纲/i.test(cleaned)) {
    return english ? 'Structuring the response and key points' : '梳理回答结构与核心要点';
  }

  if (english && !/^(User:|The user asks|Step added\.|Now call\b)/i.test(cleaned) && !CODE_PUNCTUATION_PATTERN.test(cleaned)) {
    return extractReadableClause(cleaned, 56);
  }
  return english ? 'Reasoning through the next execution step' : '推导当前上下文与下一步执行策略';
}

function summarizeToolHeadline(cleanLabel: string, detail: string | undefined, english: boolean) {
  const rawDetail = (detail || '').trim();
  const lowerDetail = rawDetail.toLowerCase();

  if (/更新(?:创作|视频)实验台|update_experiment/i.test(cleanLabel)) {
    const matched = EXPERIMENT_ACTION_HEADLINES[lowerDetail];
    if (matched) return english ? matched.en : matched.zh;
  }

  if (/ffmpeg/i.test(`${cleanLabel} ${rawDetail}`)) {
    if (/replace[-_\s]?audio|audio|bgm/i.test(lowerDetail)) {
      return english ? 'Replacing video audio track with FFmpeg' : '使用 FFmpeg 替换成片音轨';
    }
    if (/trim|cut|clip/i.test(lowerDetail)) {
      return english ? 'Trimming video clips with FFmpeg' : '使用 FFmpeg 裁剪视频片段';
    }
    if (/concat|merge|compose/i.test(lowerDetail)) {
      return english ? 'Composing final video with FFmpeg' : '使用 FFmpeg 合成视频成片';
    }
    return english ? 'Processing final cut with FFmpeg Skill' : '使用 FFmpeg Skill 处理成片';
  }

  const cleanedDetail = sanitizeInlineNoise(rawDetail);
  const detailLooksInternal = !cleanedDetail
    || RAW_SLUG_PATTERN.test(cleanedDetail)
    || cleanedDetail.length <= 2
    || cleanedDetail === cleanLabel;

  if (!detailLooksInternal) {
    const snippet = extractReadableClause(cleanedDetail, english ? 38 : 20);
    if (snippet && !cleanLabel.includes(snippet)) {
      return `${cleanLabel}：${snippet}`;
    }
  }
  return cleanLabel || (english ? 'Running creative tool' : '执行创作工具');
}

function summarizeCommandHeadline(detail: string | undefined, english: boolean) {
  const raw = (detail || '').trim();
  if (/ffprobe/i.test(raw)) return english ? 'Inspecting media metadata with ffprobe' : '使用 ffprobe 检测音视频参数';
  if (/ffmpeg/i.test(raw)) return english ? 'Running FFmpeg media processing command' : '执行 FFmpeg 音视频处理命令';
  if (/python|uv\b/i.test(raw)) return english ? 'Running Python processing script' : '执行 Python 媒体处理脚本';
  if (/node|tsx|npm|pnpm/i.test(raw)) return english ? 'Running workspace build or script task' : '执行工作区脚本任务';
  const snippet = extractReadableClause(raw, english ? 42 : 24);
  return snippet
    ? (english ? `Running command: ${snippet}` : `执行命令：${snippet}`)
    : (english ? 'Running workspace command' : '正在执行工作区命令');
}

function formatFeedHeadline(
  step: { label: string; detail?: string; kind: AgentWorkStepKind },
  english: boolean,
) {
  const cleanLabel = normalizeStepLabel(step.label).replace(/[…]+$/, '').trim();
  switch (step.kind) {
    case 'status':
      return cleanLabel || (english ? 'Preparing the request' : '正在准备本轮请求');
    case 'reply':
      return english ? 'Synthesizing the final response' : '整理结果并生成回答';
    case 'search': {
      const query = extractReadableClause(step.detail || '', english ? 42 : 24);
      return query
        ? (english ? `Searching: ${query}` : `检索参考资料：${query}`)
        : (english ? 'Searching reference material' : '正在检索参考资料');
    }
    case 'fetch': {
      const rawUrl = (step.detail || '').trim();
      if (URL_ONLY.test(rawUrl)) {
        try {
          const host = new URL(rawUrl).hostname.replace(/^www\./, '');
          return english ? `Reading reference page from ${host}` : `读取网页参考：${host}`;
        } catch {
          // Fall back below.
        }
      }
      return english ? 'Reading web reference page' : '正在读取网页参考内容';
    }
    case 'command':
      return summarizeCommandHeadline(step.detail, english);
    case 'tool':
      return summarizeToolHeadline(cleanLabel, step.detail, english);
    case 'think':
    default:
      return summarizeThinkHeadline(step.detail, english);
  }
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
        isTransport: kind === 'status',
      };
    });
    const meaningful = mapped.filter(step => !step.isTransport);
    return meaningful.length ? meaningful : mapped;
  }, [work.steps]);

  const feedItems = useMemo(() => {
    const items: { key: string; headline: string }[] = [];
    const lastIndex = normalizedSteps.length - 1;
    for (let i = 0; i < normalizedSteps.length; i++) {
      const step = normalizedSteps[i];
      // Skip intermediate "writing reply" placeholders between tool turns; keep only if active at the end.
      if (step.kind === 'reply' && i < lastIndex) continue;
      const headline = formatFeedHeadline(step, english);
      if (!headline) continue;
      const prev = items.at(-1);
      if (prev && prev.headline === headline) continue;
      items.push({ key: step.itemId ? `${step.itemId}:${i}` : `${step.at}:${i}`, headline });
    }
    return items;
  }, [normalizedSteps, english]);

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
