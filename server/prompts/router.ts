export type ReferenceVideoWorkflow = 'analysis' | 'plan';
export type AgentInstructionMode = 'qa' | 'workspace' | 'creative';

export interface InstructionRouteContext {
  prompt: string;
  official?: boolean;
  hasResolvedAction?: boolean;
  referenceWorkMode?: ReferenceVideoWorkflow;
  hasReferenceVideo?: boolean;
  hasImageAttachments?: boolean;
  hasVideoAttachments?: boolean;
  hasAudioAttachments?: boolean;
  hasVideoArtifacts?: boolean;
  hasImageArtifacts?: boolean;
  hasExperimentNodes?: boolean;
  priorUserTexts?: string[];
  hasPriorAction?: boolean;
  hasPriorCreativeTurn?: boolean;
  hasActiveSkillAssets?: boolean;
  selectedRouteTools?: string[];
}

export interface InstructionRouteResult {
  mode: AgentInstructionMode;
  includeReferenceVideo: boolean;
  videoAnalysisOnly: boolean;
  includeSkillAssets: boolean;
}

// 1. Informational queries (never treated as workspace execution unless paired with an explicit creation command).
const informationalQuestionPattern = /(?:是什么|怎么去|怎么走|怎么用|为什么|有什么区别|有何区别|对比|怎么样|什么意思|如何理解|有哪些|介绍一下|解释一下|是什么意思|\b(?:what is|how does|how to get to|difference between|compare)\b)/i;

// 2. General text-only advisory / ideation across domains (prompts, scripts, outlines, copy, ideas, plans).
const textAdvisoryPattern = /(?:(?:给(?:我|出)?|写|推荐|提供|列(?:出)?|整理|构思|出|生成)[^，。\n]{0,20}(?:几[个条组份种]|一些|多[个条组]|\d+\s*[个条组份])?[^，。\n]{0,20}(?:思路|点子|方案|脚本|文案|大纲|标题|prompt|提示词|咒语|模板|建议|计划|选题|方向)|(?:prompt|提示词|脚本|文案|思路|点子)(?:列表|清单|建议|模板|参考|示例)|\b(?:give|write|suggest|list|draft)\b[^.!?\n]{0,40}\b(?:ideas?|prompts?|scripts?|outlines?|copy|plans?)\b)/i;

// 3. Direct media/code rendering commands that override text-advisory classification.
const directMediaExecutionPattern = /(?:(?:直接|立即|马上|顺便|同时|并且|并|再|帮我|请)(?:帮我)?(?:生成|画|出|渲染|制作)(?:出来|一张|几张|图片|图|视频|短片|成片|网页)|(?:根据|按|用)[^，。\n]{0,16}(?:prompt|提示词|咒语|脚本)[^，。\n]{0,16}(?:生成|画|制作|渲染)|(?:生成|画|渲染)出来|\b(?:generate|render)\s+(?:the\s+)?(?:images?|pictures?|videos?)\b)/i;

// 4. Orthogonal execution triggers: verb + artifact, unambiguous creative verbs/tools, or raw generation specs.
const workspaceExecutionPattern = /(?:(?:生成|制作|做|创作|创建|设计|绘制|渲染|输出|产[生出]|来一?[张幅个只条段]|给.{0,6}一?[张幅个只条段]|画一?[张幅个只条]).{0,24}(?:图片|图像|壁纸|贴纸|表情包|立绘|图标|照片|海报|插画|头像|封面|配图|(?:[一两三四五六七八九十几\d]+[张幅])图|视频|短片|动画|动效|特效|动态展示|分镜|故事板|音频|配音|音乐|网页|应用|小游戏|原型|看板|仪表盘|可视化|html)|写一?[个份套段]?.{0,20}(?:网页|应用|小游戏|原型|组件|脚本|代码|动效|动态展示|模拟器|沙盘|仪表盘|看板|html)|出图|作图|制图|绘图|画画|文生图|图生图|生图|生视频|画图|修图|P图|换脸|换背景|参考图|参考视频|原片|逐镜拆解|逐帧核对|剪辑|分镜|故事板|复刻|二创|仿拍|抽帧|质检|实验台|导入.{0,12}(?:技能|仓库|github)|口播|数字人|首尾帧|Code\s*Lab|RunMatrix|Orca|\b(?:generate_image|generate_video|generate_minimax_video|generate_first_last_frame_video|generate_grid_video|publish_coding_preview|analyze_reference|save_video_production|ffmpeg|remotion|storyboard|animatic|remix|recreate|replicate|minimax|omni|veo|h3|orca|bakeoff)\b|\b(?:film still|anime (?:illustration|street scene|interior scene|background art|key visual|landscape)|cel[- ]shaded|9:16 vertical|16:9 widescreen|10-second take|game screenshot)\b)/i;

// 5. Explicit reference-video / audio-post workflow triggers (state-driven add-on).
const explicitVideoRemixPattern = /(?:复刻|二创|仿拍|原片|参考视频|逐镜|逐帧|场景表|剪辑|分镜|故事板|首尾帧|口播|数字人|配音|配乐|音效|转场|抽帧|\b(?:ffmpeg|remotion|storyboard|animatic|remix|recreate|replicate|analyze_reference|save_reference_analysis|save_video_production|compose_video|generate_grid_video|ffmpeg_skill)\b)/i;

const VIDEO_REMIX_TOOLS = new Set([
  'generate_grid_video',
  'build_video_storyboard',
  'build_animatic_preview',
  'compose_video',
  'ffmpeg_skill',
  'programmatic',
]);

export function hasCreativeOrWorkspaceIntent(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  if (/https?:\/\/\S+/i.test(trimmed)) return true;
  if (textAdvisoryPattern.test(trimmed) && !directMediaExecutionPattern.test(trimmed)) {
    return false;
  }
  if (informationalQuestionPattern.test(trimmed) && !directMediaExecutionPattern.test(trimmed) && !explicitVideoRemixPattern.test(trimmed)) {
    return false;
  }
  return workspaceExecutionPattern.test(trimmed);
}

export function isEverydayQaRequest(
  prompt: string,
  context: {
    official?: boolean;
    hasReferenceWorkflow?: boolean;
    hasReferenceVideo?: boolean;
    hasAttachments?: boolean;
    hasCreativeArtifacts?: boolean;
    hasPriorCreativeTurn?: boolean;
  },
): boolean {
  if (process.env.SOP_AGENT_QA_FAST_PATH === 'false') return false;
  if (context.official || context.hasReferenceWorkflow || context.hasReferenceVideo || context.hasAttachments || context.hasCreativeArtifacts || context.hasPriorCreativeTurn) {
    return false;
  }
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  if (/https?:\/\/\S+/i.test(trimmed)) return false;
  return !hasCreativeOrWorkspaceIntent(trimmed);
}

export const analysisOnlyRequest = /(?:只(?:做|要)?|仅(?:做|需)?)(?:分析|拆解|场景表)|analysis only/i;

export function explicitVideoExecution(request: string) {
  return !/(?:不要|别|无需|先不|不用|禁止)[^，。\n]{0,12}(?:生成|出片|合成|渲染)|(?:do not|don't) (?:generate|render)/i.test(request) &&
    /(?:直接|立即|开始|请|帮我)(?:用[^，。\n]{1,35})?\s*(?:生成|出片|合成|渲染)|\b(?:generate|render)\b/i.test(request);
}

export function referenceVideoWorkflowFor(prompt: string): ReferenceVideoWorkflow | undefined {
  const request = prompt.trim().replace(/^(?:(?:请(?:帮我|你)?|帮我|麻烦你?|我(?:想|要|需要)|先|把(?:这[个条段支部]|当前|参考)?视频|please\b)\s*)+/i, '');
  if (/用\s*(?:ffmpeg|代码|脚本)|\b(?:using|with) (?:ffmpeg|python)\b/i.test(request)) return;
  const analysis = /^(?:重新)?(?:分析|拆解|逐镜拆解|逐帧核对|analy[sz]e\b|break down\b)/i.test(request) &&
    /视频|原片|镜头|分镜|逐帧|\b(?:video|clip|shots?)\b/i.test(request);
  const remake = /^(?:复刻|二创|仿拍|remix\b|recreate\b|replicate\b|(?:编辑|修改)(?:这个|这段|当前|参考)?视频)/i.test(request);
  if (!analysis && !remake) return;
  if (analysisOnlyRequest.test(request)) return 'analysis';
  if (explicitVideoExecution(request) || /(?:是什么|什么意思|用什么模型|按什么策略)[？?]?$/.test(request)) return;
  return remake ? 'plan' : 'analysis';
}

export function resolveInstructionRoute(ctx: InstructionRouteContext): InstructionRouteResult {
  if (ctx.official) {
    return { mode: 'creative', includeReferenceVideo: true, videoAnalysisOnly: false, includeSkillAssets: true };
  }

  const hasAttachments = !!(ctx.hasImageAttachments || ctx.hasVideoAttachments || ctx.hasAudioAttachments);
  const hasCreativeArtifacts = !!(ctx.hasVideoArtifacts || ctx.hasImageArtifacts || ctx.hasExperimentNodes);
  const hasPriorCreativeTurn = !!(ctx.hasPriorCreativeTurn ?? (ctx.hasPriorAction || (ctx.priorUserTexts || []).some(hasCreativeOrWorkspaceIntent)));

  if (!ctx.hasResolvedAction && isEverydayQaRequest(ctx.prompt, {
    official: ctx.official,
    hasReferenceWorkflow: !!ctx.referenceWorkMode,
    hasReferenceVideo: ctx.hasReferenceVideo,
    hasAttachments,
    hasCreativeArtifacts,
    hasPriorCreativeTurn,
  })) {
    return { mode: 'qa', includeReferenceVideo: false, videoAnalysisOnly: false, includeSkillAssets: false };
  }

  const combinedTexts = [ctx.prompt, ...(ctx.priorUserTexts || [])];
  const combinedJoined = combinedTexts.join('\n');
  const routeTools = ctx.selectedRouteTools || [];

  const includeReferenceVideo = !!(
    ctx.hasReferenceVideo
    || ctx.hasVideoAttachments
    || ctx.hasAudioAttachments
    || ctx.hasVideoArtifacts
    || ctx.referenceWorkMode
    || explicitVideoRemixPattern.test(combinedJoined)
    || routeTools.some(tool => VIDEO_REMIX_TOOLS.has(tool))
  );

  const hasPriorVideoProductionIntent = (ctx.priorUserTexts || []).some(
    text => /复刻|二创|仿拍|生成视频|生视频|故事板|分镜|remix\b|recreate\b|replicate\b/i.test(text),
  );

  const videoAnalysisOnly = !!(
    includeReferenceVideo
    && (ctx.referenceWorkMode === 'analysis' || analysisOnlyRequest.test(ctx.prompt))
    && !ctx.hasVideoArtifacts
    && !explicitVideoExecution(ctx.prompt)
    && !hasPriorVideoProductionIntent
  );

  return {
    mode: 'workspace',
    includeReferenceVideo,
    videoAnalysisOnly,
    includeSkillAssets: !!ctx.hasActiveSkillAssets,
  };
}
