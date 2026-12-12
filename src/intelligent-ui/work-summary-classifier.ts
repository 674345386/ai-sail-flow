import type { AgentWorkStepKind } from '../../shared/agent-message';

export const URL_ONLY = /^https?:\/\/\S+$/i;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SHORT_ID_PATTERN = /\b(?:stepId|videoId|audioId|projectId|itemId|proposalId|routeId)\s*[:=]?\s*[\w.-]+/gi;
const CJK_PATTERN = /[\u4e00-\u9fff]/g;
const RAW_SLUG_PATTERN = /^[a-z0-9_.:/-]+$/i;
const OPENUI_OR_CODE_PATTERN = /(?:```|^\s*[{[]|\b(?:root|const|let|var|function|return)\s*=|\b(?:Col|Row|Card|Grid|Badge|Title|Text|Button|Table|Chart|Map|MapMarker|Slider|Pressable|SearchImage|Icon|Spacer|Box|Carousel|Form|RadioGroup|SegmentedControl|HtmlView|Svg|Caption|IconButton|Popover|Flashcard|Timer|Celebration|Pronunciation|Quote)\s*\(|\$[a-z_]\w*\s*=|@[A-Z][a-zA-Z]+\s*\(|\b(?:openui|viewBox|gap tier|className)\b|[a-zA-Z_$][\w$]*\s*=\s*[A-Z][\w]*\s*\()/i;
const CODE_PUNCTUATION_PATTERN = /[{}[\]()=$@`]/;
const STARTS_WITH_CJK_PATTERN = /^[“"（(【\[]?[\u4e00-\u9fff]/;

// Explicit, non-polysemous domain signal matchers.
const EXPLICIT_VIDEO_SIGNAL = /\b(?:minimax|kling|veo|generate_video|compose_video|generate_first_last_frame_video|generate_grid_video|animatic|storyboard|shot\s*list|camera\s*(?:move|angle|pan|tilt|zoom)|cinematography|ffmpeg|ffprobe)\b|参考视频|原片|分镜|故事板|首尾帧|成片|视频生成|视频合成|剪辑|镜头语言|运镜|景别/i;
const EXPLICIT_IMAGE_GEN_SIGNAL = /\b(?:generate_image|text-to-image|img2img|inpaint|midjourney|flux)\b|文生图|图生图|生图|图片生成|出图|(?:生成|画|绘制|制作)一?[张幅].{0,16}(?:图|插画|海报|照片|壁纸)/i;
const EXPLICIT_CODING_SIGNAL = /\b(?:html|css|javascript|typescript|jsx|tsx|react|vue|svelte|canvas|webgl|svg|dom|keyframes|requestanimationframe|particle|shader|tailwind|algorithm|refactor|debug|compile|lint|publish_coding_preview|run_coding_judge|code\s*lab|orca|webapp|frontend|backend|python|sql|regex|json|api|playground|demo|prototype|live\s*preview|interactive\s*preview)\b|代码|编程|前端|后端|网页|页面|动效|动画|动态展示|粒子|交互|脚本|组件|小游戏|模拟器|可视化|实时点阵|点阵预览|色板|滑杆|预览页|交互预览|原型|导出\s*png/i;
const EXPLICIT_ANIMATION_SIGNAL = /\b(?:canvas|webgl|svg|keyframes|requestanimationframe|particle|snowflake|snowfall|animation|motion|shader|fps|physics|easing)\b|动效|动画|动态展示|飘落|粒子|雪花|渲染循环/i;
const EXPLICIT_UI_SIGNAL = /\b(?:openui|component|interactive|layout|widget|card|checklist|dashboard|chart|map|css|styling|responsive)\b|组件|界面|布局|交互|卡片|仪表盘|样式|色板|滑杆|点阵预览/i;
const EXPLICIT_EXPERIMENT_ROUTE_SIGNAL = /\b(?:propose[-_\s]?routes|proposalId|routeId|experiment\s*(?:route|plan|workbench))\b|探索路线|路线提案|实验台/i;
export const STREAMING_CODE_SIGNAL = /(?:```|<!doctype\s+html|<html\b|<canvas\b|<script\b|\b(?:HtmlView|Col|Row|Card|Slider)\s*\(|\broot\s*=)/i;
const EXPLICIT_VLM_QUALITY_SIGNAL = /\b(?:inspect_artifact_quality|vlm|visual\s*quality|frame\s*quality)\b|画面质检|画面质量|抽帧质检/i;

const EXPERIMENT_ACTION_HEADLINES: Record<string, { zh: string; en: string }> = {
  'propose-routes': { zh: '规划并更新探索路线提案', en: 'Planning exploration routes' },
  'select-route': { zh: '切换并确认当前执行路线', en: 'Selecting the active route' },
  upsert: { zh: '同步并更新实验台步骤', en: 'Updating experiment workbench steps' },
  update: { zh: '更新实验台节点配置', en: 'Updating workbench node settings' },
  delete: { zh: '清理实验台冗余步骤', en: 'Removing unused workbench steps' },
  remove: { zh: '移除实验台步骤节点', en: 'Removing workbench step node' },
  run: { zh: '触发实验台节点执行', en: 'Running experiment workbench node' },
};

export function normalizeStepLabel(label: string) {
  return label === '正在连接创作 Agent…' ? '正在准备本轮请求…' : label;
}

export function sanitizeInlineNoise(text: string) {
  return text
    .replace(UUID_PATTERN, '')
    .replace(SHORT_ID_PATTERN, '')
    .replace(/[*`#>_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[·:：\-—\s]+|[·:：\-—\s]+$/g, '')
    .trim();
}

export function extractReadableClause(text: string, maxLength: number) {
  const cleaned = sanitizeInlineNoise(text);
  if (!cleaned) return '';
  const firstClause = cleaned.split(/[。！？\n;；]/).map(part => part.trim()).find(Boolean) || cleaned;
  return firstClause.length > maxLength ? `${firstClause.slice(0, maxLength - 1).trim()}…` : firstClause;
}

export function hasCodingTaskSignal(userPrompt?: string, priorContext?: string, detail?: string): boolean {
  const promptContext = (userPrompt || '').trim();
  const inheritedContext = (priorContext || '').trim();
  const body = (detail || '').trim();
  const combined = [promptContext, inheritedContext, body].filter(Boolean).join('\n');
  if (!combined) return false;
  const hasExplicitVideo = EXPLICIT_VIDEO_SIGNAL.test(promptContext) || EXPLICIT_VIDEO_SIGNAL.test(body);
  const hasExplicitImageGen = EXPLICIT_IMAGE_GEN_SIGNAL.test(promptContext) || EXPLICIT_IMAGE_GEN_SIGNAL.test(body);
  return EXPLICIT_CODING_SIGNAL.test(combined) && !hasExplicitVideo && !hasExplicitImageGen;
}

export function summarizeThinkHeadline(
  detail: string | undefined,
  english: boolean,
  userPrompt?: string,
  priorContext?: string,
): string {
  const raw = (detail || '').trim();
  const cleaned = sanitizeInlineNoise(raw);
  if (!cleaned) return english ? 'Analyzing the request and context' : '分析当前需求与上下文';

  if (OPENUI_OR_CODE_PATTERN.test(raw)) {
    return english ? 'Designing interactive UI and code layout' : '构思交互界面与代码结构';
  }

  if (!english && !CODE_PUNCTUATION_PATTERN.test(cleaned)) {
    const clause = extractReadableClause(cleaned, 32);
    const nonSpaceLen = clause.replace(/\s+/g, '').length;
    const cjkInClause = (clause.match(CJK_PATTERN) || []).length;
    if (STARTS_WITH_CJK_PATTERN.test(clause) && cjkInClause >= 6 && nonSpaceLen > 0 && cjkInClause / nonSpaceLen >= 0.5) {
      return clause;
    }
  }

  const promptContext = (userPrompt || '').trim();
  const hasExplicitVideo = EXPLICIT_VIDEO_SIGNAL.test(cleaned) || EXPLICIT_VIDEO_SIGNAL.test(promptContext);
  const hasExplicitImageGen = EXPLICIT_IMAGE_GEN_SIGNAL.test(cleaned) || EXPLICIT_IMAGE_GEN_SIGNAL.test(promptContext);
  const isCodingTask = hasCodingTaskSignal(promptContext, priorContext, cleaned);

  if (/blocked|doesn'?t match|mismatch|not selected|needs-setup|env check|fallback/i.test(cleaned)) {
    return english ? 'Checking route compatibility and environment setup' : '校验当前执行条件与环境配置';
  }

  // 1. Coding / Interactive Animation / Frontend domain (strictly isolated from video/shot labels)
  if (isCodingTask) {
    if (/\b(?:test|debug|verify|check|inspect|review|lint|compile|judge|error|fix)\b|测试|调试|排查|核验|评测/i.test(cleaned)) {
      return english ? 'Verifying code implementation and runtime behavior' : '核验代码实现与运行细节';
    }
    if (EXPLICIT_ANIMATION_SIGNAL.test(cleaned) || (EXPLICIT_ANIMATION_SIGNAL.test(promptContext) && /\b(?:style|visual|effect|render|draw|loop|frame|speed|wind|layer|depth|color)\b/i.test(cleaned))) {
      return english ? 'Designing interactive animation and rendering logic' : '设计交互动效与渲染逻辑';
    }
    if (EXPLICIT_UI_SIGNAL.test(cleaned)) {
      return english ? 'Designing interactive UI and styling' : '构思交互界面与样式布局';
    }
    return english ? 'Structuring code and implementation logic' : '规划代码结构与实现逻辑';
  }

  // 2. Explicit video / audio-track / FFmpeg / storyboard domain (zero polysemous tokens)
  if (/\b(?:replace[-_\s]?audio|soundtrack|voiceover|bgm)\b|原片音轨|配音|配乐/i.test(cleaned)) {
    return english ? 'Planning audio track and BGM processing' : '规划音轨与背景音乐处理方案';
  }
  if (/\b(?:ffmpeg|ffprobe|transcode|remux)\b|音视频转码|音视频合成/i.test(cleaned)) {
    return english ? 'Preparing FFmpeg media processing parameters' : '整理 FFmpeg 音视频处理参数';
  }
  if (EXPLICIT_IMAGE_GEN_SIGNAL.test(cleaned) && !hasExplicitVideo) {
    return english ? 'Preparing image generation prompt and parameters' : '整理图片生成提示词与参数';
  }
  if (/\b(?:storyboard|keyframe|shot\s*list)\b|分镜|故事板|首尾帧/i.test(cleaned)) {
    return english ? 'Structuring storyboard scenes and keyframes' : '梳理分镜结构与关键帧方案';
  }
  if (/\b(?:minimax|kling|veo|generate_video|compose_video|animatic)\b|成片|视频生成|视频合成/i.test(cleaned)) {
    return english ? 'Planning video generation and composition' : '规划视频生成与成片合成步骤';
  }
  if (EXPLICIT_EXPERIMENT_ROUTE_SIGNAL.test(cleaned)) {
    return english ? 'Evaluating the best exploration route' : '评估并规划当前探索路线';
  }
  if (/\b(?:cinematography|camera\s*(?:move|angle|pan|tilt|zoom)|shot\s*(?:composition|scale|prompt))\b|镜头语言|运镜|分镜提示词|景别/i.test(cleaned)) {
    return english ? 'Refining shot composition and camera details' : '推敲分镜构图与镜头细节';
  }
  if (hasExplicitImageGen && /\b(?:prompt|style|lighting|composition|aesthetic)\b/i.test(cleaned)) {
    return english ? 'Refining visual style and image prompt' : '推敲画面风格与生图提示词';
  }

  // 3. Domain-neutral verification, UI, research, and writing
  if (EXPLICIT_VLM_QUALITY_SIGNAL.test(cleaned)) {
    return english ? 'Inspecting generated media quality' : '核验阶段产物与画面质量';
  }
  if (/\b(?:quality|inspect|verify|check|review)\b|核验|检查|复核/i.test(cleaned)) {
    return english ? 'Verifying current output and details' : '核验当前输出与细节';
  }
  if (EXPLICIT_UI_SIGNAL.test(cleaned)) {
    return english ? 'Designing interactive UI layout' : '构思交互界面与组件布局';
  }
  if (/\b(?:browse|web\s*search|look\s*up|citation|source)\b|查询资料|检索|核验/i.test(cleaned)) {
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

export function summarizeToolHeadline(cleanLabel: string, detail: string | undefined, english: boolean): string {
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
  return cleanLabel || (english ? 'Running tool' : '执行工具');
}

export function summarizeCommandHeadline(detail: string | undefined, english: boolean): string {
  const raw = (detail || '').trim();
  if (/\bffprobe\b/i.test(raw)) return english ? 'Inspecting media metadata with ffprobe' : '使用 ffprobe 检测音视频参数';
  if (/\bffmpeg\b/i.test(raw)) return english ? 'Running FFmpeg media processing command' : '执行 FFmpeg 音视频处理命令';
  if (/\b(?:python3?|uv)\b/i.test(raw)) {
    if (/\b(?:ffmpeg|moviepy|cv2|opencv|pillow|pil|imageio|video|frame)\b/i.test(raw)) {
      return english ? 'Running Python media processing script' : '执行 Python 媒体处理脚本';
    }
    return english ? 'Running Python script' : '执行 Python 脚本';
  }
  if (/\b(?:node|tsx|npm|pnpm|bun|vite)\b/i.test(raw)) return english ? 'Running workspace build or script task' : '执行工作区脚本任务';
  const snippet = extractReadableClause(raw, english ? 42 : 24);
  return snippet
    ? (english ? `Running command: ${snippet}` : `执行命令：${snippet}`)
    : (english ? 'Running workspace command' : '正在执行工作区命令');
}

export function formatFeedHeadline(
  step: { label: string; detail?: string; kind: AgentWorkStepKind },
  english: boolean,
  userPrompt?: string,
  priorContext?: string,
): string {
  const cleanLabel = normalizeStepLabel(step.label).replace(/[…]+$/, '').trim();
  switch (step.kind) {
    case 'status':
      return cleanLabel || (english ? 'Preparing the request' : '正在准备本轮请求');
    case 'reply':
      return hasCodingTaskSignal(userPrompt, priorContext)
        ? (english ? 'Writing interactive preview and response' : '正在编写交互预览与回答')
        : (english ? 'Synthesizing the final response' : '整理结果并生成回答');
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
      return summarizeThinkHeadline(step.detail, english, userPrompt, priorContext);
  }
}
