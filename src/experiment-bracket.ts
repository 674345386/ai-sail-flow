import type { Project } from '../shared/domain';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { activeExperimentProposal, routeReadinessLabels, type ExperimentProposal } from '../shared/experiment-planning';
import type { WorkbenchSource } from './ExperimentPlans';

export type BracketStage = 'prompt' | 'proposal' | 'execution' | 'output';

export type BracketExecState = 'completed' | 'running' | 'pending' | 'awaiting-output' | 'failed';

export type BracketCraftKind = 'keyframe' | 'video' | 'programmatic' | 'compose' | 'general';

export type BracketPalette = {
  bg: string;
  ink: string;
  muted: string;
  ring: string;
  pillBg: string;
  accent?: string;
  border?: string;
};

export type BracketAvatar = {
  url?: string;
  title?: string;
  mediaType?: 'image' | 'video' | 'text';
};

export type BracketPreviewMedia = {
  kind: 'image' | 'video';
  url: string;
  title: string;
};

export type BracketNodeData = {
  stage: BracketStage;
  execState?: BracketExecState;
  craft?: BracketCraftKind;
  craftLabel?: string;
  kicker: string;
  title: string;
  fullTitle?: string;
  subtitle: string;
  detailText?: string;
  modelLabel?: string;
  statusLabel?: string;
  palette: BracketPalette;
  avatars: BracketAvatar[];
  placeholderCircles?: number;
  tbd?: boolean;
  adopted?: boolean;
  recommended?: boolean;
  running?: boolean;
  failed?: boolean;
  qcScore?: number;
  qcStatus?: 'pass' | 'warn' | 'fail';
  canonicalNodeId?: string;
  previewUrl?: string;
  previewMediaType?: 'image' | 'video' | 'text';
  proposalId?: string;
  routeId?: string;
  stepId?: string;
  // Multi-round mind-map tree metadata
  roundIndex?: number;
  roundCount?: number;
  isCurrentRound?: boolean;
  roundBadge?: string;
  isBridgeParent?: boolean;
  hasParent?: boolean;
  hasChildren?: boolean;
  onSelect?: () => void;
  onPreview?: () => void;
  onPreviewMedia?: (media: BracketPreviewMedia) => void;
};

export type BracketLayoutNode = {
  id: string;
  position: { x: number; y: number };
  width: number;
  data: BracketNodeData;
};

export type BracketLayoutEdge = {
  id: string;
  source: string;
  target: string;
  animated?: boolean;
  dashed?: boolean;
  active?: boolean;
  accent?: string;
  edgeKind?: 'intra' | 'cross-round';
  edgeLabel?: string;
};

export type BracketRoundZone = {
  id: string;
  roundIndex: number;
  roundCount: number;
  isCurrentRound: boolean;
  title: string;
  progressText: string;
  hasRunning: boolean;
  allCompleted: boolean;
  position: { x: number; y: number };
  width: number;
  height: number;
  nodeIds: string[];
};

export type BracketCanvasResult = {
  nodes: BracketLayoutNode[];
  edges: BracketLayoutEdge[];
  zones: BracketRoundZone[];
  roundCount: number;
  activeRoundIndex: number;
};

// Active round prompt palette (vivid royal blue)
const PROMPT_PALETTE: BracketPalette = {
  bg: '#2B77F5',
  ink: '#FFFFFF',
  muted: 'rgba(255,255,255,0.84)',
  ring: 'rgba(255,255,255,0.92)',
  pillBg: 'rgba(255,255,255,0.2)',
  accent: '#2B77F5',
};

// Previous/historical round prompt palette (cool archival slate so current round pops)
const PREV_PROMPT_PALETTE: BracketPalette = {
  bg: '#475569',
  ink: '#FFFFFF',
  muted: 'rgba(255,255,255,0.78)',
  ring: 'rgba(255,255,255,0.85)',
  pillBg: 'rgba(255,255,255,0.16)',
  accent: '#64748B',
};

const BRANCH_PALETTES: BracketPalette[] = [
  { bg: '#B98C45', ink: '#14120E', muted: 'rgba(20,18,14,0.72)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(20,18,14,0.12)', accent: '#B98C45' }, // Warm Amber Gold
  { bg: '#D64500', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.82)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.18)', accent: '#D64500' }, // Burnt Vermilion
  { bg: '#FF9696', ink: '#1B1112', muted: 'rgba(27,17,18,0.72)', ring: 'rgba(255,255,255,0.92)', pillBg: 'rgba(27,17,18,0.1)', accent: '#E11D48' }, // Coral Rose
  { bg: '#175942', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)', accent: '#175942' }, // Forest Emerald
  { bg: '#12204A', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)', accent: '#3B82F6' }, // Deep Navy
  { bg: '#6C4CE6', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)', accent: '#6C4CE6' }, // Electric Iris
];

const PREV_BRANCH_PALETTE: BracketPalette = {
  bg: '#1F5E4B',
  ink: '#FFFFFF',
  muted: 'rgba(255,255,255,0.8)',
  ring: 'rgba(255,255,255,0.86)',
  pillBg: 'rgba(255,255,255,0.16)',
  accent: '#1F5E4B',
};

const TBD_PALETTES: BracketPalette[] = [
  { bg: '#F4F1EE', ink: '#292524', muted: '#78716C', ring: '#E7E5E4', pillBg: 'rgba(41,37,36,0.08)', accent: '#A8A29E', border: '#D6D3D1' },
  { bg: '#EFF6FF', ink: '#1E3A5F', muted: '#64748B', ring: '#DBEAFE', pillBg: 'rgba(30,58,95,0.08)', accent: '#60A5FA', border: '#BFDBFE' },
];

export type CraftStyle = {
  kind: BracketCraftKind;
  label: string;
  solid: BracketPalette;
  pending: BracketPalette;
  outputPending: BracketPalette;
};

export const CRAFT_STYLES: Record<BracketCraftKind, CraftStyle> = {
  keyframe: {
    kind: 'keyframe',
    label: '关键帧生成',
    solid: { bg: '#0D9488', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.2)', accent: '#0D9488' },
    pending: { bg: '#FFFFFF', ink: '#133330', muted: '#4B6B68', ring: '#99F6E4', pillBg: '#CCFBF1', accent: '#0D9488', border: '#99F6E4' },
    outputPending: { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#E6FFFA', accent: '#0D9488', border: '#CBD5E1' },
  },
  video: {
    kind: 'video',
    label: '视频片段',
    solid: { bg: '#D64500', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.2)', accent: '#D64500' },
    pending: { bg: '#FFFFFF', ink: '#3B180A', muted: '#7A5446', ring: '#FED7AA', pillBg: '#FFEDD5', accent: '#D64500', border: '#FED7AA' },
    outputPending: { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#FFF7ED', accent: '#D64500', border: '#CBD5E1' },
  },
  programmatic: {
    kind: 'programmatic',
    label: '程序化渲染',
    solid: { bg: '#7C3AED', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.2)', accent: '#7C3AED' },
    pending: { bg: '#FFFFFF', ink: '#1E1B4B', muted: '#5B5675', ring: '#DDD6FE', pillBg: '#EDE9FE', accent: '#7C3AED', border: '#DDD6FE' },
    outputPending: { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#F5F3FF', accent: '#7C3AED', border: '#CBD5E1' },
  },
  compose: {
    kind: 'compose',
    label: '视频合并',
    solid: { bg: '#15803D', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.2)', accent: '#15803D' },
    pending: { bg: '#FFFFFF', ink: '#143322', muted: '#476554', ring: '#BBF7D0', pillBg: '#DCFCE7', accent: '#15803D', border: '#BBF7D0' },
    outputPending: { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#F0FDF4', accent: '#15803D', border: '#CBD5E1' },
  },
  general: {
    kind: 'general',
    label: '执行步骤',
    solid: { bg: '#334155', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.82)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.18)', accent: '#475569' },
    pending: { bg: '#FFFFFF', ink: '#1E293B', muted: '#64748B', ring: '#E2E8F0', pillBg: '#F1F5F9', accent: '#64748B', border: '#CBD5E1' },
    outputPending: { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#F1F5F9', accent: '#64748B', border: '#CBD5E1' },
  },
};

const VIDEO_TOOL_RE = /^(generate_video|generate_grid_video|generate_first_last_frame_video|generate_minimax_video|compose_video|ffmpeg_skill|build_animatic_preview|build_video_storyboard)$/i;
const VIDEO_MODEL_RE = /(video|h3-video|omni_|veo|kling|seedance|remotion)/i;
const VIDEO_KEYFRAME_TITLE_RE = /(关键帧|首帧|尾帧|抽帧|分镜|故事板|九宫格)/i;
const VIDEO_CONTEXT_TEXT_RE = /(?:生成视频|图生视频|文生视频|视频片段|视频模型|视频生成|剪辑合成|剪辑成片|最终成片|产品成片|口播成片|分镜成片|程序化视频|animatic|ffmpeg)/i;
const VIDEO_STEP_TEXT_RE = /(?:生成视频|图生视频|文生视频|首尾帧视频|分镜视频|视频片段|视频模型|视频生成|快剪|换人物|人物替换|\bi2v\b|\bt2v\b|\br2v\b)/i;
const PLANNING_STEP_TEXT_RE = /(?:场景拆分|镜头提示词|提示词分析|脚本|大纲|构思|拆解|规划|约束)/i;

export function graphHasVideoContext(graph: ExperimentGraph, project?: Project): boolean {
  if (project) {
    if (project.assets.some(asset => asset.kind === 'video')) return true;
    if ((project.generatedVideos?.length || 0) > 0) return true;
    if ((project.composedVideos?.length || 0) > 0) return true;
    if ((project.storyboardGrids?.length || 0) > 0 || (project.productionStoryboards?.length || 0) > 0) return true;
  }
  for (const node of graph.nodes) {
    if (node.mediaType === 'video') return true;
    if (node.kind === 'step') {
      const method = activeExperimentMethod(node);
      const tool = typeof method?.parameters?.tool === 'string' ? method.parameters.tool : '';
      const text = `${node.title || ''} ${node.method || ''} ${method?.title || ''}`;
      if (VIDEO_TOOL_RE.test(tool) || VIDEO_MODEL_RE.test(method?.model || '') || VIDEO_CONTEXT_TEXT_RE.test(text)) return true;
    } else if (node.kind === 'artifact') {
      if (VIDEO_CONTEXT_TEXT_RE.test(`${node.title || ''} ${node.method || ''}`)) return true;
    }
  }
  const proposal = activeExperimentProposal(graph);
  if (proposal) {
    for (const route of proposal.routes) {
      if (!proposal.selectedRouteIds.includes(route.id)) continue;
      if (route.steps.some(step => VIDEO_TOOL_RE.test(step.tool) || VIDEO_MODEL_RE.test(step.model) || VIDEO_CONTEXT_TEXT_RE.test(step.title))) return true;
    }
  }
  return false;
}

export function craftFilterLabel(kind: BracketCraftKind, hasVideoContext: boolean): string {
  switch (kind) {
    case 'keyframe': return hasVideoContext ? '关键帧' : '图片生成';
    case 'video': return '视频片段';
    case 'programmatic': return '程序化';
    case 'compose': return '合并/音轨';
    default: return '规划/其他';
  }
}

export function classifyStepCraft(input: { tool?: string; model?: string; mediaType?: string; title?: string; method?: string; hasVideoContext?: boolean }): { style: CraftStyle; label: string } {
  const tool = (input.tool || '').toLowerCase();
  const model = (input.model || '').toLowerCase();
  const title = `${input.title || ''} ${input.method || ''}`;
  if (tool === 'programmatic' || tool === 'build_animatic_preview' || /程序化|代码|canvas|remotion|html|animatic|预演|动效渲染/i.test(title) || /programmatic|remotion/i.test(model)) {
    return { style: CRAFT_STYLES.programmatic, label: '程序化渲染' };
  }
  if (tool === 'compose_video' || tool === 'ffmpeg_skill' || /拼接|合并|成片|音轨|音乐|配音|bgm|混音|剪辑|ffmpeg/i.test(title)) {
    const isAudio = /音轨|音乐|配音|bgm|混音|音频/i.test(title);
    return { style: CRAFT_STYLES.compose, label: isAudio ? '音轨后期' : '视频合并' };
  }
  if (tool === 'generate_video' || tool === 'generate_grid_video' || tool === 'generate_first_last_frame_video' || tool === 'generate_minimax_video' || input.mediaType === 'video' || VIDEO_STEP_TEXT_RE.test(title) || /video|h3|omni|veo|kling|seedance/i.test(model)) {
    return { style: CRAFT_STYLES.video, label: '视频片段' };
  }
  if (tool === 'generate_image' || tool === 'build_video_storyboard' || input.mediaType === 'image' || /关键帧|故事板|九宫格|九张|首帧|尾帧|生图|图片|海报|抽帧|重绘|漫画/i.test(title) || /image|gpt-image|flux|midjourney/i.test(model)) {
    if (/故事板|九宫格/i.test(title)) return { style: CRAFT_STYLES.keyframe, label: '故事板/关键帧' };
    const isKeyframeContext = !!input.hasVideoContext && VIDEO_KEYFRAME_TITLE_RE.test(title);
    return { style: CRAFT_STYLES.keyframe, label: isKeyframeContext ? '关键帧生成' : '图片生成' };
  }
  if (PLANNING_STEP_TEXT_RE.test(title)) {
    return { style: CRAFT_STYLES.general, label: '规划/脚本' };
  }
  return { style: CRAFT_STYLES.general, label: '执行步骤' };
}

const CARD_WIDTH = 264;
const CARD_HEIGHT = 112;
const COL_GAP = 84;
const CROSS_ROUND_COL_GAP = 136;
const ROW_GAP = 20;
const BRANCH_GAP = 30;
const ROUND_GAP = 64;

type RoundMeta = {
  roundIndex: number;
  roundCount: number;
  isCurrentRound: boolean;
  roundBadge?: string;
};

type TreeItem = {
  id: string;
  data: BracketNodeData;
  edgeAnimated?: boolean;
  edgeDashed?: boolean;
  edgeActive?: boolean;
  edgeAccent?: string;
  edgeKind?: 'intra' | 'cross-round';
  edgeLabel?: string;
  children: TreeItem[];
};

function shortText(text: string | undefined, max: number) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function resolveAvatars(ids: string[], sources: WorkbenchSource[], nodes: ExperimentNode[]): BracketAvatar[] {
  const seen = new Set<string>();
  const list: BracketAvatar[] = [];
  for (const id of ids) {
    const source = sources.find(item => item.id === id);
    const node = nodes.find(item => item.id === id || item.sourceId === id);
    const url = source?.url || node?.url;
    const mediaType = source?.mediaType || node?.mediaType;
    const key = url || node?.sourceId || id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (url && (mediaType === 'image' || mediaType === 'video')) {
      list.push({ url, title: source?.title || node?.title, mediaType });
    }
    if (list.length >= 3) break;
  }
  return list;
}

function mergeAvatars(primary: BracketAvatar[], secondary: BracketAvatar[], limit = 3): BracketAvatar[] {
  const seen = new Set<string>();
  const out: BracketAvatar[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function makeRoundBadge(roundIndex: number, roundCount: number, isCurrentRound: boolean): string | undefined {
  if (roundCount <= 1) return undefined;
  if (isCurrentRound) return `#${roundIndex} 本轮提案`;
  if (roundIndex === roundCount - 1) return `#${roundIndex} 上一轮`;
  return `#${roundIndex} 历史轮次`;
}

function buildStepTree(
  step: ExperimentNode,
  stepIndex: number,
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
  planAdoptedArtifactId: string | undefined,
  hasVideoContext: boolean,
  roundMeta: RoundMeta,
  artifactRegistry: Map<string, TreeItem>,
): TreeItem {
  const method = activeExperimentMethod(step);
  const runs = (graph.runs || []).filter(run => run.stepId === step.id);
  const artifacts = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
  const craft = classifyStepCraft({
    tool: typeof method?.parameters?.tool === 'string' ? method.parameters.tool : undefined,
    model: method?.model,
    mediaType: step.mediaType || artifacts[0]?.mediaType,
    title: step.title,
    method: method?.title || step.method,
    hasVideoContext,
  });
  const inputAvatars = resolveAvatars(
    [...(method?.referenceIds || []), ...step.inputs],
    sources,
    graph.nodes,
  );
  const artifactAvatars: BracketAvatar[] = artifacts
    .filter(art => !!art.url && (art.mediaType === 'image' || art.mediaType === 'video'))
    .map(art => ({ url: art.url, title: art.title, mediaType: art.mediaType }));
  const stepAvatars = mergeAvatars(artifactAvatars, inputAvatars, 3);
  const stepRunning = step.status === 'running' || runs.some(run => run.status === 'running');
  const stepCompleted = step.status === 'completed' || artifacts.some(art => art.status === 'completed' && (art.url || art.content.trim()));
  const stepFailed = !stepRunning && step.status === 'failed';
  const modelLabel = method?.model || step.method || '待定模型';
  const runSummary = runs.length ? `${runs.length} 次执行` : experimentStatusLabels[step.status];
  const stepDetail = shortText(method?.prompt || step.prompt || step.description, 220);

  const outputItems: TreeItem[] = artifacts.length
    ? artifacts.map((artifact, idx) => {
        const hasMedia = !!artifact.url && (artifact.mediaType === 'image' || artifact.mediaType === 'video');
        const hasResult = hasMedia || !!artifact.content.trim();
        const isRunning = artifact.status === 'running' || (stepRunning && !hasResult);
        const isAdopted = planAdoptedArtifactId === artifact.id;
        const isTbd = !hasResult && !isRunning && artifact.status === 'planned';
        const run = artifact.runId ? graph.runs?.find(r => r.id === artifact.runId) : undefined;
        const outModel = run?.method.model || method?.model || '';
        const qc = artifact.qualityCheck;
        const subtitleParts = [
          outModel || (isTbd ? '待产出' : experimentStatusLabels[artifact.status]),
          qc ? `质检 ${Math.round(qc.score)}` : '',
          isAdopted ? '已采用' : '',
        ].filter(Boolean);
        const item: TreeItem = {
          id: `bracket:artifact:${artifact.id}`,
          edgeAnimated: isRunning,
          edgeDashed: isTbd,
          edgeActive: !isTbd,
          edgeAccent: craft.style.solid.bg,
          edgeKind: 'intra',
          children: [],
          data: {
            stage: 'output',
            craft: craft.style.kind,
            craftLabel: craft.label,
            kicker: isAdopted ? 'FINAL · ADOPTED' : `OUTPUT · V${idx + 1}`,
            title: shortText(artifact.title, 28) || '阶段产物',
            fullTitle: artifact.title || '阶段产物',
            subtitle: subtitleParts.join(' · ') || '待产出',
            detailText: shortText(qc?.summary || run?.method.prompt || artifact.description || artifact.content, 200),
            modelLabel: outModel || modelLabel,
            statusLabel: isRunning ? '生成中' : experimentStatusLabels[artifact.status],
            palette: isTbd ? craft.style.outputPending : craft.style.solid,
            avatars: hasMedia ? [{ url: artifact.url, title: artifact.title, mediaType: artifact.mediaType }] : [],
            placeholderCircles: hasMedia ? 0 : 1,
            tbd: isTbd,
            adopted: isAdopted,
            running: isRunning,
            failed: artifact.status === 'failed',
            qcScore: qc?.score,
            qcStatus: qc?.status,
            canonicalNodeId: artifact.id,
            stepId: step.id,
            previewUrl: hasMedia ? artifact.url : undefined,
            previewMediaType: artifact.mediaType,
            roundIndex: roundMeta.roundIndex,
            roundCount: roundMeta.roundCount,
            isCurrentRound: roundMeta.isCurrentRound,
          },
        };
        artifactRegistry.set(artifact.id, item);
        if (artifact.sourceId) artifactRegistry.set(artifact.sourceId, item);
        return item;
      })
    : [{
        id: `bracket:artifact-tbd:${step.id}`,
        edgeAnimated: stepRunning,
        edgeDashed: !stepRunning,
        edgeActive: stepRunning,
        edgeAccent: craft.style.solid.bg,
        edgeKind: 'intra',
        children: [],
        data: {
          stage: 'output',
          craft: craft.style.kind,
          craftLabel: craft.label,
          kicker: 'OUTPUT',
          title: stepRunning ? '正在生成产物…' : '待产出',
          fullTitle: stepRunning ? `正在生成「${step.title}」…` : '待产出',
          subtitle: stepRunning ? `${modelLabel} · 执行中` : '执行后显示真实结果',
          detailText: stepDetail,
          modelLabel,
          statusLabel: stepRunning ? '生成中' : '待产出',
          palette: stepRunning ? craft.style.solid : craft.style.outputPending,
          avatars: [],
          placeholderCircles: 1,
          tbd: !stepRunning,
          running: stepRunning,
          canonicalNodeId: step.id,
          stepId: step.id,
          roundIndex: roundMeta.roundIndex,
          roundCount: roundMeta.roundCount,
          isCurrentRound: roundMeta.isCurrentRound,
        },
      }];

  return {
    id: `bracket:step:${step.id}`,
    edgeAnimated: stepRunning,
    edgeDashed: !stepCompleted && !stepRunning,
    edgeActive: stepCompleted || stepRunning,
    edgeAccent: craft.style.solid.bg,
    edgeKind: 'intra',
    children: outputItems,
    data: {
      stage: 'execution',
      craft: craft.style.kind,
      craftLabel: craft.label,
      kicker: `STEP ${String(stepIndex + 1).padStart(2, '0')}`,
      title: shortText(step.title, 28) || `步骤 ${stepIndex + 1}`,
      fullTitle: step.title || `步骤 ${stepIndex + 1}`,
      subtitle: `${shortText(modelLabel, 22)} · ${runSummary}`,
      detailText: stepDetail,
      modelLabel,
      statusLabel: stepRunning ? '执行中' : experimentStatusLabels[step.status],
      palette: stepCompleted || stepRunning ? craft.style.solid : craft.style.pending,
      avatars: stepAvatars,
      placeholderCircles: stepAvatars.length ? 0 : 1,
      tbd: !stepCompleted && !stepRunning && !stepFailed,
      running: stepRunning,
      failed: stepFailed,
      canonicalNodeId: step.id,
      stepId: step.id,
      previewUrl: stepAvatars[0]?.url,
      previewMediaType: stepAvatars[0]?.mediaType,
      roundIndex: roundMeta.roundIndex,
      roundCount: roundMeta.roundCount,
      isCurrentRound: roundMeta.isCurrentRound,
    },
  };
}

function collectProposalReferenceIds(
  proposal: ExperimentProposal,
  graph: ExperimentGraph,
): string[] {
  const counts = new Map<string, number>();
  const bump = (id?: string) => {
    if (!id) return;
    counts.set(id, (counts.get(id) || 0) + 1);
  };

  for (const route of proposal.routes) {
    for (const rStep of route.steps) {
      for (const refId of rStep.referenceIds) bump(refId);
    }
  }

  const propPlans = (graph.plans || []).filter(p => p.proposalId === proposal.id);
  const propPlanIds = new Set(propPlans.map(p => p.id));
  for (const node of graph.nodes) {
    if (node.kind !== 'step' || !node.planId || !propPlanIds.has(node.planId)) continue;
    for (const inputId of node.inputs) bump(inputId);
    for (const method of node.methods || []) {
      for (const refId of method.referenceIds) bump(refId);
      for (const inputId of method.inputs) bump(inputId);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

function buildProposalSubtree(
  proposal: ExperimentProposal,
  roundMeta: RoundMeta,
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
  allSteps: ExperimentNode[],
  claimedStepIds: Set<string>,
  hasVideoContext: boolean,
  artifactRegistry: Map<string, TreeItem>,
  initialImages: WorkbenchSource[],
): TreeItem {
  const plans = graph.plans || [];
  const routeBranches: TreeItem[] = [];

  const matchedRoutes = proposal.routes.map((route, idx) => {
    const isSelected = proposal.selectedRouteIds.includes(route.id);
    const matchedPlans = plans.filter(plan => plan.proposalId === proposal.id && plan.routeId === route.id);
    const planIds = new Set(matchedPlans.map(plan => plan.id));
    const routeSteps = allSteps.filter(step => step.planId && planIds.has(step.planId));
    return { route, idx, isSelected, matchedPlans, routeSteps };
  });

  // For historical rounds, keep selected/executed routes so the mind-map highlights the actual causal lineage;
  // for the current round, display all candidate routes so the user can compare and choose.
  const hasExecutedInRound = matchedRoutes.some(item => item.isSelected || item.routeSteps.length > 0);
  const visibleRoutes = !roundMeta.isCurrentRound && hasExecutedInRound
    ? matchedRoutes.filter(item => item.isSelected || item.routeSteps.length > 0)
    : matchedRoutes;

  visibleRoutes.forEach(({ route, idx, isSelected, matchedPlans, routeSteps }) => {
    const branchPalette = roundMeta.isCurrentRound
      ? BRANCH_PALETTES[idx % BRANCH_PALETTES.length]
      : PREV_BRANCH_PALETTE;
    const tbdPalette = TBD_PALETTES[idx % TBD_PALETTES.length];
    const adoptedArtifactId = matchedPlans.find(plan => plan.adopted)?.selectedArtifactId;
    const isAdopted = matchedPlans.some(plan => plan.adopted);
    routeSteps.forEach(step => claimedStepIds.add(step.id));

    const stepItems: TreeItem[] = routeSteps.length
      ? routeSteps.map((step, sIdx) =>
          buildStepTree(step, sIdx, graph, sources, adoptedArtifactId, hasVideoContext, roundMeta, artifactRegistry),
        )
      : route.steps.map((rStep, sIdx) => {
          const craft = classifyStepCraft({ tool: rStep.tool, model: rStep.model, title: rStep.title, hasVideoContext });
          const refAvatars = resolveAvatars(rStep.referenceIds, sources, graph.nodes);
          return {
            id: `bracket:route-step:${proposal.id}:${route.id}:${sIdx}`,
            edgeDashed: true,
            edgeActive: false,
            edgeAccent: craft.style.solid.bg,
            edgeKind: 'intra' as const,
            data: {
              stage: 'execution' as const,
              craft: craft.style.kind,
              craftLabel: craft.label,
              kicker: `STEP ${String(sIdx + 1).padStart(2, '0')}`,
              title: shortText(rStep.title, 28),
              fullTitle: rStep.title,
              subtitle: `${shortText(rStep.model || rStep.tool, 20)} · 待执行`,
              detailText: shortText(rStep.prompt || rStep.description, 200),
              modelLabel: rStep.model || rStep.tool,
              statusLabel: '待执行',
              palette: craft.style.pending,
              avatars: refAvatars,
              placeholderCircles: refAvatars.length ? 0 : 1,
              tbd: true,
              proposalId: proposal.id,
              routeId: route.id,
              previewUrl: refAvatars[0]?.url,
              previewMediaType: refAvatars[0]?.mediaType,
              roundIndex: roundMeta.roundIndex,
              roundCount: roundMeta.roundCount,
              isCurrentRound: roundMeta.isCurrentRound,
            },
            children: [{
              id: `bracket:route-out:${proposal.id}:${route.id}:${sIdx}`,
              edgeDashed: true,
              edgeActive: false,
              edgeAccent: craft.style.solid.bg,
              edgeKind: 'intra' as const,
              children: [],
              data: {
                stage: 'output' as const,
                craft: craft.style.kind,
                craftLabel: craft.label,
                kicker: 'OUTPUT',
                title: '待产出',
                fullTitle: '待产出',
                subtitle: '选定路线后执行',
                statusLabel: '待产出',
                palette: craft.style.outputPending,
                avatars: [],
                placeholderCircles: 1,
                tbd: true,
                proposalId: proposal.id,
                routeId: route.id,
                roundIndex: roundMeta.roundIndex,
                roundCount: roundMeta.roundCount,
                isCurrentRound: roundMeta.isCurrentRound,
              },
            }],
          };
        });

    const routeOutputAvatars = stepItems
      .flatMap(stepItem => stepItem.children.flatMap(out => out.data.avatars))
      .slice(0, 3);
    const hasRunning = stepItems.some(item => item.data.running);
    const routeLetter = String.fromCharCode(65 + idx);
    const roundPrefix = roundMeta.roundCount > 1 ? `#${roundMeta.roundIndex} ` : '';

    routeBranches.push({
      id: `bracket:route:${proposal.id}:${route.id}`,
      edgeAnimated: hasRunning,
      edgeDashed: !isSelected,
      edgeActive: isSelected,
      edgeAccent: branchPalette.accent || branchPalette.bg,
      edgeKind: 'intra',
      children: stepItems,
      data: {
        stage: 'proposal',
        kicker: `${roundPrefix}ROUTE ${routeLetter}${isAdopted ? ' · 已采用' : route.recommended ? ' · 推荐' : ''}`,
        title: shortText(route.title, 28),
        fullTitle: route.title,
        subtitle: isSelected
          ? `已选定 · ${routeSteps.length || route.steps.length} 步`
          : `TBD · ${routeReadinessLabels[route.readiness]}`,
        detailText: shortText(route.description || route.expectedOutcome, 200),
        statusLabel: isSelected ? (hasRunning ? '执行中' : isAdopted ? '已采用' : '已选定') : routeReadinessLabels[route.readiness],
        palette: isSelected ? branchPalette : tbdPalette,
        avatars: routeOutputAvatars,
        placeholderCircles: routeOutputAvatars.length ? 0 : 2,
        tbd: !isSelected,
        adopted: isAdopted,
        recommended: route.recommended,
        running: hasRunning,
        proposalId: proposal.id,
        routeId: route.id,
        previewUrl: routeOutputAvatars[0]?.url,
        previewMediaType: routeOutputAvatars[0]?.mediaType,
        roundIndex: roundMeta.roundIndex,
        roundCount: roundMeta.roundCount,
        isCurrentRound: roundMeta.isCurrentRound,
      },
    });
  });

  // Collect reference avatars specifically referenced by this proposal, falling back to initial images for round 1
  const propRefIds = collectProposalReferenceIds(proposal, graph);
  const propRefAvatars = resolveAvatars(propRefIds, sources, graph.nodes);
  const promptAvatars = propRefAvatars.length
    ? propRefAvatars
    : roundMeta.roundIndex === 1
      ? initialImages.map(item => ({ url: item.url, title: item.title, mediaType: item.mediaType }))
      : [];

  const rawPromptTitle = proposal.brief.goal || proposal.brief.originalPrompt || graph.title || '创作提案';
  const hiddenCount = proposal.routes.length - visibleRoutes.length;
  const promptSub = !roundMeta.isCurrentRound && hiddenCount > 0
    ? `已选 ${proposal.selectedRouteIds.length}/${proposal.routes.length} 条路线`
    : `${proposal.routes.length} 条提案 · ${proposal.selectedRouteIds.length} 已选`;

  return {
    id: `bracket:prompt:${proposal.id}`,
    children: routeBranches,
    data: {
      stage: 'prompt',
      kicker: roundMeta.roundCount > 1 ? `ROUND #${roundMeta.roundIndex}` : 'USER PROMPT',
      title: shortText(rawPromptTitle, 30) || '创作提案',
      fullTitle: rawPromptTitle,
      subtitle: promptSub,
      detailText: shortText(proposal.brief.originalPrompt || proposal.brief.goal, 220),
      statusLabel: roundMeta.isCurrentRound ? '本轮提案' : '历史轮次',
      palette: roundMeta.isCurrentRound ? PROMPT_PALETTE : PREV_PROMPT_PALETTE,
      avatars: promptAvatars,
      placeholderCircles: promptAvatars.length ? 0 : 2,
      proposalId: proposal.id,
      previewUrl: promptAvatars[0]?.url,
      previewMediaType: promptAvatars[0]?.mediaType,
      roundIndex: roundMeta.roundIndex,
      roundCount: roundMeta.roundCount,
      isCurrentRound: roundMeta.isCurrentRound,
      roundBadge: roundMeta.roundBadge,
    },
  };
}

export function buildBracketCanvas(graph: ExperimentGraph, project: Project, sources: WorkbenchSource[]): BracketCanvasResult {
  const hasVideoContext = graphHasVideoContext(graph, project);
  const proposals: ExperimentProposal[] = graph.proposals || [];
  const activeProposal = activeExperimentProposal(graph) || proposals.at(-1);
  const plans = graph.plans || [];
  const allSteps = graph.nodes.filter(node => node.kind === 'step');
  const briefAsset = graph.nodes.find(node => node.kind === 'asset' && node.mediaType === 'text');
  const initialImages = sources.filter(item => item.mediaType === 'image' && item.url).slice(0, 3);

  const roots: TreeItem[] = [];
  const claimedStepIds = new Set<string>();
  const artifactRegistry = new Map<string, TreeItem>();

  const roundCount = proposals.length || (plans.length > 0 || allSteps.length > 0 ? 1 : 0);
  let activeRoundIndex = roundCount;

  if (proposals.length > 0) {
    proposals.forEach((proposal, pIdx) => {
      const roundIndex = pIdx + 1;
      const isCurrentRound = activeProposal ? proposal.id === activeProposal.id : roundIndex === proposals.length;
      if (isCurrentRound) activeRoundIndex = roundIndex;

      const roundMeta: RoundMeta = {
        roundIndex,
        roundCount: proposals.length,
        isCurrentRound,
        roundBadge: makeRoundBadge(roundIndex, proposals.length, isCurrentRound),
      };

      // Resolve causal parent artifact from earlier rounds BEFORE registering this round's artifacts
      let parentArtifact: TreeItem | undefined;
      if (pIdx > 0) {
        const refIds = collectProposalReferenceIds(proposal, graph);
        for (const refId of refIds) {
          const matched = artifactRegistry.get(refId);
          if (matched) {
            parentArtifact = matched;
            break;
          }
        }
      }

      const subtree = buildProposalSubtree(
        proposal,
        roundMeta,
        graph,
        sources,
        allSteps,
        claimedStepIds,
        hasVideoContext,
        artifactRegistry,
        initialImages,
      );

      if (parentArtifact) {
        parentArtifact.data.isBridgeParent = true;
        subtree.edgeKind = 'cross-round';
        subtree.edgeLabel = `延续至 #${roundIndex}`;
        subtree.edgeActive = true;
        subtree.edgeDashed = false;
        subtree.edgeAccent = isCurrentRound ? '#2B77F5' : '#64748B';
        parentArtifact.children.push(subtree);
      } else {
        roots.push(subtree);
      }
    });

    // Catch any historical plans not linked to any proposal in graph.proposals
    const unlinkedPlans = plans.filter(plan => {
      if (plan.proposalId && proposals.some(p => p.id === plan.proposalId)) return false;
      return allSteps.some(step => step.planId === plan.id && !claimedStepIds.has(step.id));
    });
    if (unlinkedPlans.length > 0) {
      const fallbackRoundMeta: RoundMeta = {
        roundIndex: 1,
        roundCount: Math.max(roundCount, 2),
        isCurrentRound: false,
        roundBadge: '历史方案',
      };
      unlinkedPlans.forEach((plan, idx) => {
        const planSteps = allSteps.filter(step => step.planId === plan.id && !claimedStepIds.has(step.id));
        planSteps.forEach(step => claimedStepIds.add(step.id));
        const stepItems = planSteps.map((step, sIdx) =>
          buildStepTree(step, sIdx, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined, hasVideoContext, fallbackRoundMeta, artifactRegistry),
        );
        const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
        const hasRunning = stepItems.some(s => s.data.running);
        roots.push({
          id: `bracket:hist-plan:${plan.id}`,
          children: stepItems,
          data: {
            stage: 'proposal',
            kicker: plan.adopted ? 'PREV · ADOPTED' : `PREV PLAN ${idx + 1}`,
            title: shortText(plan.title, 28),
            fullTitle: plan.title,
            subtitle: `${planSteps.length} 个步骤${plan.adopted ? ' · 已采用' : ''}`,
            detailText: shortText(plan.goal, 200),
            statusLabel: plan.adopted ? '已采用' : '历史方案',
            palette: PREV_BRANCH_PALETTE,
            avatars,
            placeholderCircles: avatars.length ? 0 : 2,
            adopted: plan.adopted,
            running: hasRunning,
            proposalId: plan.proposalId,
            routeId: plan.routeId,
            previewUrl: avatars[0]?.url,
            previewMediaType: avatars[0]?.mediaType,
            roundIndex: 1,
            roundCount: Math.max(roundCount, 2),
            isCurrentRound: false,
            roundBadge: '历史方案',
          },
        });
      });
    }
  } else if (plans.length > 0 || allSteps.length > 0) {
    // Legacy graph with plans/steps but no proposals
    const singleRoundMeta: RoundMeta = {
      roundIndex: 1,
      roundCount: 1,
      isCurrentRound: true,
    };
    const routeBranches: TreeItem[] = [];

    plans.forEach((plan, idx) => {
      const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
      const planSteps = allSteps.filter(step => step.planId === plan.id);
      planSteps.forEach(step => claimedStepIds.add(step.id));
      const stepItems = planSteps.map((step, sIdx) =>
        buildStepTree(step, sIdx, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined, hasVideoContext, singleRoundMeta, artifactRegistry),
      );
      const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
      const hasRunning = stepItems.some(s => s.data.running);

      routeBranches.push({
        id: `bracket:plan:${plan.id}`,
        edgeAnimated: hasRunning,
        edgeActive: true,
        edgeAccent: branchPalette.accent || branchPalette.bg,
        edgeKind: 'intra',
        children: stepItems,
        data: {
          stage: 'proposal',
          kicker: plan.adopted ? 'PLAN · ADOPTED' : `PLAN ${String.fromCharCode(65 + idx)}`,
          title: shortText(plan.title, 28),
          fullTitle: plan.title,
          subtitle: `${planSteps.length} 个步骤${plan.adopted ? ' · 已采用' : ''}`,
          detailText: shortText(plan.goal, 200),
          statusLabel: plan.adopted ? '已采用' : hasRunning ? '执行中' : '进行中',
          palette: branchPalette,
          avatars,
          placeholderCircles: avatars.length ? 0 : 2,
          adopted: plan.adopted,
          running: hasRunning,
          previewUrl: avatars[0]?.url,
          previewMediaType: avatars[0]?.mediaType,
          roundIndex: 1,
          roundCount: 1,
          isCurrentRound: true,
        },
      });
    });

    const orphanSteps = allSteps.filter(step => !claimedStepIds.has(step.id));
    if (orphanSteps.length > 0) {
      const idx = routeBranches.length;
      const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
      const stepItems = orphanSteps.map((step, sIdx) =>
        buildStepTree(step, sIdx, graph, sources, undefined, hasVideoContext, singleRoundMeta, artifactRegistry),
      );
      const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
      routeBranches.push({
        id: 'bracket:plan:direct',
        edgeActive: true,
        edgeAccent: branchPalette.accent || branchPalette.bg,
        edgeKind: 'intra',
        children: stepItems,
        data: {
          stage: 'proposal',
          kicker: 'DIRECT EXECUTION',
          title: '直接执行分支',
          fullTitle: '直接执行分支',
          subtitle: `${orphanSteps.length} 个步骤`,
          statusLabel: '直接执行',
          palette: branchPalette,
          avatars,
          placeholderCircles: avatars.length ? 0 : 2,
          previewUrl: avatars[0]?.url,
          previewMediaType: avatars[0]?.mediaType,
          roundIndex: 1,
          roundCount: 1,
          isCurrentRound: true,
        },
      });
    }

    const rawPromptTitle = briefAsset?.description || graph.title || project.title || '创作实验台';
    const promptAvatars = initialImages.map(item => ({ url: item.url, title: item.title, mediaType: item.mediaType }));
    roots.push({
      id: 'bracket:prompt',
      children: routeBranches,
      data: {
        stage: 'prompt',
        kicker: 'USER PROMPT',
        title: shortText(rawPromptTitle, 30) || '创作实验台',
        fullTitle: rawPromptTitle,
        subtitle: plans.length ? `${plans.length} 个方案 · ${allSteps.length} 个步骤` : `${allSteps.length} 个执行步骤`,
        detailText: shortText(briefAsset?.description, 220),
        statusLabel: '创作起点',
        palette: PROMPT_PALETTE,
        avatars: promptAvatars,
        placeholderCircles: promptAvatars.length ? 0 : 2,
        previewUrl: promptAvatars[0]?.url,
        previewMediaType: promptAvatars[0]?.mediaType,
        roundIndex: 1,
        roundCount: 1,
        isCurrentRound: true,
      },
    });
  }

  // Catch any remaining orphan steps in proposal graphs
  const remainingOrphans = allSteps.filter(step => !claimedStepIds.has(step.id));
  if (remainingOrphans.length > 0 && roots.length > 0) {
    const orphanMeta: RoundMeta = { roundIndex: activeRoundIndex, roundCount, isCurrentRound: true };
    const branchPalette = BRANCH_PALETTES[0];
    const stepItems = remainingOrphans.map((step, sIdx) =>
      buildStepTree(step, sIdx, graph, sources, undefined, hasVideoContext, orphanMeta, artifactRegistry),
    );
    const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
    roots.push({
      id: 'bracket:plan:direct',
      children: stepItems,
      data: {
        stage: 'proposal',
        kicker: 'DIRECT EXECUTION',
        title: '直接执行分支',
        fullTitle: '直接执行分支',
        subtitle: `${remainingOrphans.length} 个步骤`,
        statusLabel: '直接执行',
        palette: branchPalette,
        avatars,
        placeholderCircles: avatars.length ? 0 : 2,
        previewUrl: avatars[0]?.url,
        previewMediaType: avatars[0]?.mediaType,
        roundIndex: activeRoundIndex,
        roundCount,
        isCurrentRound: true,
      },
    });
  }

  if (roots.length === 0) {
    return { nodes: [], edges: [], zones: [], roundCount: 0, activeRoundIndex: 0 };
  }

  const STATUS_PALETTES: Record<BracketExecState, BracketPalette> = {
    completed: { bg: '#059669', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.86)', ring: 'rgba(255,255,255,0.92)', pillBg: 'rgba(255,255,255,0.2)', accent: '#059669' },
    running: { bg: '#2563EB', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.88)', ring: 'rgba(255,255,255,0.95)', pillBg: 'rgba(255,255,255,0.22)', accent: '#2563EB' },
    pending: { bg: '#FFFFFF', ink: '#1C1917', muted: '#78716C', ring: '#FDE68A', pillBg: '#FEF3C7', accent: '#D97706', border: '#FCD34D' },
    'awaiting-output': { bg: '#F8FAFC', ink: '#475569', muted: '#94A3B8', ring: '#E2E8F0', pillBg: '#F1F5F9', accent: '#94A3B8', border: '#CBD5E1' },
    failed: { bg: '#DC2626', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.86)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.2)', accent: '#DC2626' },
  };

  const resolveExecState = (item: TreeItem): BracketExecState => {
    if (item.data.failed) return 'failed';
    if (item.data.running) return 'running';
    if (item.data.stage === 'output') {
      return item.data.tbd ? 'awaiting-output' : 'completed';
    }
    if (item.data.stage === 'execution') {
      return item.data.tbd ? 'pending' : 'completed';
    }
    if (item.data.stage === 'proposal') {
      if (item.data.tbd) return 'pending';
      if (item.data.adopted) return 'completed';
      const sameRoundChildren = item.children.filter(c => c.edgeKind !== 'cross-round');
      if (sameRoundChildren.some(c => c.data.running)) return 'running';
      if (sameRoundChildren.length > 0 && sameRoundChildren.every(c => !c.data.tbd && !c.data.failed)) return 'completed';
      return 'pending';
    }
    return item.data.isCurrentRound === false ? 'completed' : 'running';
  };

  // Bottom-up symmetric N-ary mind-map tree layout (arbitrary depth, collision-free)
  const nodes: BracketLayoutNode[] = [];
  const edges: BracketLayoutEdge[] = [];

  const childGap = (item: TreeItem) => (item.data.stage === 'prompt' ? BRANCH_GAP : ROW_GAP);

  const measure = (item: TreeItem): number => {
    if (!item.children.length) return CARD_HEIGHT;
    const gap = childGap(item);
    return item.children.reduce((sum, child, i) => sum + measure(child) + (i > 0 ? gap : 0), 0);
  };

  const place = (item: TreeItem, x: number, topY: number, parentId?: string) => {
    const subtreeH = measure(item);
    const y = topY + (subtreeH - CARD_HEIGHT) / 2;
    const execState = resolveExecState(item);
    const palette = item.data.stage === 'prompt'
      ? item.data.palette
      : STATUS_PALETTES[execState];

    const nodeData: BracketNodeData = {
      ...item.data,
      execState,
      palette,
      hasParent: !!parentId,
      hasChildren: item.children.length > 0,
    };

    nodes.push({ id: item.id, position: { x, y }, width: CARD_WIDTH, data: nodeData });

    if (parentId) {
      const edgeAccent = item.edgeKind === 'cross-round'
        ? item.edgeAccent
        : execState === 'running'
          ? '#2563EB'
          : execState === 'completed'
            ? '#059669'
            : execState === 'failed'
              ? '#DC2626'
              : '#94A3B8';
      edges.push({
        id: `${parentId}->${item.id}`,
        source: parentId,
        target: item.id,
        animated: item.edgeAnimated || execState === 'running',
        dashed: item.edgeDashed || execState === 'pending' || execState === 'awaiting-output',
        active: item.edgeActive || execState === 'completed' || execState === 'running',
        accent: edgeAccent,
        edgeKind: item.edgeKind || 'intra',
        edgeLabel: item.edgeLabel,
      });
    }

    const gap = childGap(item);
    let cursorY = topY;
    for (const child of item.children) {
      const childH = measure(child);
      const nextX = x + CARD_WIDTH + (child.edgeKind === 'cross-round' ? CROSS_ROUND_COL_GAP : COL_GAP);
      place(child, nextX, cursorY, item.id);
      cursorY += childH + gap;
    }
  };

  let rootCursorY = 64;
  for (const root of roots) {
    const rootH = measure(root);
    place(root, 0, rootCursorY);
    rootCursorY += rootH + ROUND_GAP;
  }

  const roundGroups = new Map<number, BracketLayoutNode[]>();
  for (const node of nodes) {
    const rIdx = node.data.roundIndex || 1;
    const list = roundGroups.get(rIdx) || [];
    list.push(node);
    roundGroups.set(rIdx, list);
  }
  const zones: BracketRoundZone[] = [...roundGroups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rIdx, groupNodes]) => {
      const minX = Math.min(...groupNodes.map(n => n.position.x));
      const minY = Math.min(...groupNodes.map(n => n.position.y));
      const maxX = Math.max(...groupNodes.map(n => n.position.x + n.width));
      const maxY = Math.max(...groupNodes.map(n => n.position.y + CARD_HEIGHT));
      const isCurrent = groupNodes.some(n => n.data.isCurrentRound);
      const hasRunning = groupNodes.some(n => n.data.stage !== 'prompt' && n.data.execState === 'running');
      const outputNodes = groupNodes.filter(n => n.data.stage === 'output');
      const doneOutputs = outputNodes.filter(n => n.data.execState === 'completed').length;
      const allCompleted = outputNodes.length > 0 && doneOutputs === outputNodes.length;
      const hasSelectedProposal = groupNodes.some(n => n.data.stage === 'proposal' && !n.data.tbd);
      const progressText = hasRunning
        ? '运行中'
        : allCompleted
          ? `已完成 ${doneOutputs} 项产出`
          : doneOutputs > 0
            ? `已完成 ${doneOutputs}/${outputNodes.length}`
            : !hasSelectedProposal && groupNodes.some(n => n.data.stage === 'proposal')
              ? '待选择路线'
              : '待执行';
      const roundTag = roundCount <= 1
        ? '当前轮次'
        : isCurrent
          ? `第 ${rIdx} 轮 · 当前轮`
          : rIdx === roundCount - 1
            ? `第 ${rIdx} 轮 · 上一轮`
            : `第 ${rIdx} 轮 · 历史轮次`;
      const padX = 24;
      const padTop = 48;
      const padBottom = 24;
      return {
        id: `bracket:zone:${rIdx}`,
        roundIndex: rIdx,
        roundCount,
        isCurrentRound: isCurrent,
        title: roundTag,
        progressText,
        hasRunning,
        allCompleted,
        position: { x: minX - padX, y: minY - padTop },
        width: (maxX - minX) + padX * 2,
        height: (maxY - minY) + padTop + padBottom,
        nodeIds: groupNodes.map(n => n.id),
      };
    });

  return { nodes, edges, zones, roundCount, activeRoundIndex };
}
