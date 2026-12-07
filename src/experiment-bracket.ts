import type { Project } from '../shared/domain';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { activeExperimentProposal, routeReadinessLabels, type ExperimentProposal } from '../shared/experiment-planning';
import type { WorkbenchSource } from './ExperimentPlans';

export type BracketStage = 'prompt' | 'proposal' | 'execution' | 'output';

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

export type BracketNodeData = {
  stage: BracketStage;
  craft?: BracketCraftKind;
  craftLabel?: string;
  kicker: string;
  title: string;
  subtitle: string;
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
  onSelect?: () => void;
  onPreview?: () => void;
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
};

// Google Labs bracket editorial palette (matching screenshot aesthetic with WCAG-safe contrast)
const PROMPT_PALETTE: BracketPalette = {
  bg: '#2B77F5',
  ink: '#FFFFFF',
  muted: 'rgba(255,255,255,0.82)',
  ring: 'rgba(255,255,255,0.9)',
  pillBg: 'rgba(255,255,255,0.18)',
};

const BRANCH_PALETTES: BracketPalette[] = [
  { bg: '#B98C45', ink: '#14120E', muted: 'rgba(20,18,14,0.72)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(20,18,14,0.12)' }, // Warm Amber Gold
  { bg: '#D64500', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.82)', ring: 'rgba(255,255,255,0.9)', pillBg: 'rgba(255,255,255,0.18)' }, // Burnt Vermilion
  { bg: '#FF9696', ink: '#1B1112', muted: 'rgba(27,17,18,0.72)', ring: 'rgba(255,255,255,0.92)', pillBg: 'rgba(27,17,18,0.1)' }, // Coral Rose
  { bg: '#175942', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)' }, // Forest Emerald
  { bg: '#12204A', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)' }, // Deep Navy
  { bg: '#6C4CE6', ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)', ring: 'rgba(255,255,255,0.88)', pillBg: 'rgba(255,255,255,0.16)' }, // Electric Iris
];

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
      if (VIDEO_TOOL_RE.test(tool) || VIDEO_MODEL_RE.test(method?.model || '')) return true;
    }
  }
  const proposal = activeExperimentProposal(graph);
  if (proposal) {
    for (const route of proposal.routes) {
      if (!proposal.selectedRouteIds.includes(route.id)) continue;
      if (route.steps.some(step => VIDEO_TOOL_RE.test(step.tool) || VIDEO_MODEL_RE.test(step.model))) return true;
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
    default: return '其他步骤';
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
  if (tool === 'generate_image' || tool === 'build_video_storyboard' || input.mediaType === 'image' || /关键帧|故事板|九宫格|九张|首帧|尾帧|生图|图片|海报|抽帧|重绘|漫画/i.test(title) || /image|gpt-image|flux|midjourney/i.test(model)) {
    if (/故事板|九宫格/i.test(title)) return { style: CRAFT_STYLES.keyframe, label: '故事板/关键帧' };
    const isKeyframeContext = !!input.hasVideoContext && VIDEO_KEYFRAME_TITLE_RE.test(title);
    return { style: CRAFT_STYLES.keyframe, label: isKeyframeContext ? '关键帧生成' : '图片生成' };
  }
  if (tool === 'generate_video' || tool === 'generate_grid_video' || tool === 'generate_first_last_frame_video' || tool === 'generate_minimax_video' || input.mediaType === 'video' || /视频|快剪|片段|镜头|i2v|t2v|h3|omni/i.test(title) || /video|h3|omni|veo|kling|seedance/i.test(model)) {
    return { style: CRAFT_STYLES.video, label: '视频片段' };
  }
  return { style: CRAFT_STYLES.general, label: '执行步骤' };
}

const CARD_WIDTH = 248;
const CARD_HEIGHT = 104;
const COL_GAP = 84;
const ROW_GAP = 18;
const BRANCH_GAP = 28;

type TreeItem = {
  id: string;
  col: number;
  data: BracketNodeData;
  edgeAnimated?: boolean;
  edgeDashed?: boolean;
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

function buildStepTree(
  step: ExperimentNode,
  stepIndex: number,
  _branchPalette: BracketPalette,
  _tbdPalette: BracketPalette,
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
  planAdoptedArtifactId?: string,
  hasVideoContext = false,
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
  const stepAvatars = resolveAvatars(
    [...(method?.referenceIds || []), ...step.inputs],
    sources,
    graph.nodes,
  );
  const stepRunning = step.status === 'running' || runs.some(run => run.status === 'running');
  const stepCompleted = step.status === 'completed' || artifacts.some(art => art.status === 'completed' && (art.url || art.content.trim()));
  const stepFailed = !stepRunning && step.status === 'failed';
  const modelLabel = method?.model || step.method || '待定模型';
  const runSummary = runs.length ? `${runs.length} 次执行` : experimentStatusLabels[step.status];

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
        return {
          id: `bracket:artifact:${artifact.id}`,
          col: 3,
          edgeAnimated: isRunning,
          edgeDashed: isTbd,
          children: [],
          data: {
            stage: 'output',
            craft: craft.style.kind,
            craftLabel: craft.label,
            kicker: isAdopted ? 'FINAL · ADOPTED' : `OUTPUT · V${idx + 1}`,
            title: shortText(artifact.title, 28) || '阶段产物',
            subtitle: subtitleParts.join(' · ') || '待产出',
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
          },
        };
      })
    : [{
        id: `bracket:artifact-tbd:${step.id}`,
        col: 3,
        edgeAnimated: stepRunning,
        edgeDashed: !stepRunning,
        children: [],
        data: {
          stage: 'output',
          craft: craft.style.kind,
          craftLabel: craft.label,
          kicker: 'OUTPUT',
          title: stepRunning ? '正在生成产物…' : '待产出',
          subtitle: stepRunning ? `${modelLabel} · 执行中` : '执行后显示真实结果',
          palette: stepRunning ? craft.style.solid : craft.style.outputPending,
          avatars: [],
          placeholderCircles: 1,
          tbd: !stepRunning,
          running: stepRunning,
          canonicalNodeId: step.id,
          stepId: step.id,
        },
      }];

  return {
    id: `bracket:step:${step.id}`,
    col: 2,
    edgeAnimated: stepRunning,
    edgeDashed: !stepCompleted && !stepRunning,
    children: outputItems,
    data: {
      stage: 'execution',
      craft: craft.style.kind,
      craftLabel: craft.label,
      kicker: `STEP ${String(stepIndex + 1).padStart(2, '0')}`,
      title: shortText(step.title, 28) || `步骤 ${stepIndex + 1}`,
      subtitle: `${shortText(modelLabel, 22)} · ${runSummary}`,
      palette: stepCompleted || stepRunning ? craft.style.solid : craft.style.pending,
      avatars: stepAvatars,
      placeholderCircles: stepAvatars.length ? 0 : 1,
      tbd: !stepCompleted && !stepRunning && !stepFailed,
      running: stepRunning,
      failed: stepFailed,
      canonicalNodeId: step.id,
      stepId: step.id,
    },
  };
}

export function buildBracketCanvas(graph: ExperimentGraph, project: Project, sources: WorkbenchSource[]) {
  const hasVideoContext = graphHasVideoContext(graph, project);
  const proposal: ExperimentProposal | undefined = activeExperimentProposal(graph) || graph.proposals?.at(-1);
  const plans = graph.plans || [];
  const allSteps = graph.nodes.filter(node => node.kind === 'step');
  const briefAsset = graph.nodes.find(node => node.kind === 'asset' && node.mediaType === 'text');
  const initialImages = sources.filter(item => item.mediaType === 'image' && item.url).slice(0, 3);

  const promptTitle = shortText(
    proposal?.brief.goal || proposal?.brief.originalPrompt || briefAsset?.description || graph.title || project.title,
    30,
  ) || '创作实验台';
  const promptSub = proposal
    ? `${proposal.routes.length} 条提案 · ${proposal.selectedRouteIds.length} 已选`
    : plans.length
      ? `${plans.length} 个方案 · ${allSteps.length} 个步骤`
      : `${allSteps.length} 个执行步骤`;

  const routeBranches: TreeItem[] = [];
  const claimedStepIds = new Set<string>();

  if (proposal && proposal.routes.length > 0) {
    proposal.routes.forEach((route, idx) => {
      const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
      const tbdPalette = TBD_PALETTES[idx % TBD_PALETTES.length];
      const isSelected = proposal.selectedRouteIds.includes(route.id);
      const matchedPlans = plans.filter(plan => plan.proposalId === proposal.id && plan.routeId === route.id);
      const planIds = new Set(matchedPlans.map(plan => plan.id));
      const adoptedArtifactId = matchedPlans.find(plan => plan.adopted)?.selectedArtifactId;
      const routeSteps = allSteps.filter(step => step.planId && planIds.has(step.planId));
      routeSteps.forEach(step => claimedStepIds.add(step.id));

      const stepItems: TreeItem[] = routeSteps.length
        ? routeSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, adoptedArtifactId, hasVideoContext))
        : route.steps.map((rStep, sIdx) => {
            const craft = classifyStepCraft({ tool: rStep.tool, model: rStep.model, title: rStep.title, hasVideoContext });
            return {
              id: `bracket:route-step:${route.id}:${sIdx}`,
              col: 2,
              edgeDashed: true,
              data: {
                stage: 'execution' as const,
                craft: craft.style.kind,
                craftLabel: craft.label,
                kicker: `STEP ${String(sIdx + 1).padStart(2, '0')}`,
                title: shortText(rStep.title, 28),
                subtitle: `${shortText(rStep.model || rStep.tool, 20)} · 待执行`,
                palette: craft.style.pending,
                avatars: resolveAvatars(rStep.referenceIds, sources, graph.nodes),
                placeholderCircles: rStep.referenceIds.length ? 0 : 1,
                tbd: true,
                proposalId: proposal.id,
                routeId: route.id,
              },
              children: [{
                id: `bracket:route-out:${route.id}:${sIdx}`,
                col: 3,
                edgeDashed: true,
                children: [],
                data: {
                  stage: 'output' as const,
                  craft: craft.style.kind,
                  craftLabel: craft.label,
                  kicker: 'OUTPUT',
                  title: '待产出',
                  subtitle: '选定路线后执行',
                  palette: craft.style.outputPending,
                  avatars: [],
                  placeholderCircles: 1,
                  tbd: true,
                  proposalId: proposal.id,
                  routeId: route.id,
                },
              }],
            };
          });

      const routeOutputAvatars = stepItems
        .flatMap(stepItem => stepItem.children.flatMap(out => out.data.avatars))
        .slice(0, 3);
      const hasRunning = stepItems.some(item => item.data.running);

      routeBranches.push({
        id: `bracket:route:${route.id}`,
        col: 1,
        edgeAnimated: hasRunning,
        edgeDashed: !isSelected,
        children: stepItems,
        data: {
          stage: 'proposal',
          kicker: `ROUTE ${String.fromCharCode(65 + idx)}${route.recommended ? ' · 推荐' : ''}`,
          title: shortText(route.title, 28),
          subtitle: isSelected
            ? `已选定 · ${routeSteps.length || route.steps.length} 步`
            : `TBD · ${routeReadinessLabels[route.readiness]}`,
          palette: isSelected ? branchPalette : tbdPalette,
          avatars: routeOutputAvatars,
          placeholderCircles: routeOutputAvatars.length ? 0 : 2,
          tbd: !isSelected,
          recommended: route.recommended,
          running: hasRunning,
          proposalId: proposal.id,
          routeId: route.id,
        },
      });
    });
  } else if (plans.length > 0) {
    plans.forEach((plan, idx) => {
      const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
      const tbdPalette = TBD_PALETTES[idx % TBD_PALETTES.length];
      const planSteps = allSteps.filter(step => step.planId === plan.id);
      planSteps.forEach(step => claimedStepIds.add(step.id));
      const stepItems = planSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined, hasVideoContext));
      const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
      const hasRunning = stepItems.some(s => s.data.running);

      routeBranches.push({
        id: `bracket:plan:${plan.id}`,
        col: 1,
        edgeAnimated: hasRunning,
        children: stepItems,
        data: {
          stage: 'proposal',
          kicker: plan.adopted ? 'PLAN · ADOPTED' : `PLAN ${String.fromCharCode(65 + idx)}`,
          title: shortText(plan.title, 28),
          subtitle: `${planSteps.length} 个步骤${plan.adopted ? ' · 已采用' : ''}`,
          palette: branchPalette,
          avatars,
          placeholderCircles: avatars.length ? 0 : 2,
          adopted: plan.adopted,
          running: hasRunning,
        },
      });
    });
  }

  // Preserve historical plans from earlier proposals under their own plan titles instead of dumping them into orphans
  const historicalPlans = plans.filter(plan => {
    if (proposal && plan.proposalId === proposal.id) return false;
    return allSteps.some(step => step.planId === plan.id && !claimedStepIds.has(step.id));
  });
  historicalPlans.forEach(plan => {
    const idx = routeBranches.length;
    const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
    const tbdPalette = TBD_PALETTES[idx % TBD_PALETTES.length];
    const planSteps = allSteps.filter(step => step.planId === plan.id && !claimedStepIds.has(step.id));
    planSteps.forEach(step => claimedStepIds.add(step.id));
    const stepItems = planSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined, hasVideoContext));
    const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
    const hasRunning = stepItems.some(s => s.data.running);
    routeBranches.push({
      id: `bracket:hist-plan:${plan.id}`,
      col: 1,
      edgeAnimated: hasRunning,
      children: stepItems,
      data: {
        stage: 'proposal',
        kicker: plan.adopted ? 'PREV · ADOPTED' : 'PREV PLAN',
        title: shortText(plan.title, 28),
        subtitle: `${planSteps.length} 个步骤${plan.adopted ? ' · 已采用' : ''}`,
        palette: branchPalette,
        avatars,
        placeholderCircles: avatars.length ? 0 : 2,
        adopted: plan.adopted,
        running: hasRunning,
        proposalId: plan.proposalId,
        routeId: plan.routeId,
      },
    });
  });

  // Catch any standalone steps not yet linked to a proposal/plan
  const orphanSteps = allSteps.filter(step => !claimedStepIds.has(step.id));
  if (orphanSteps.length > 0) {
    const idx = routeBranches.length;
    const branchPalette = BRANCH_PALETTES[idx % BRANCH_PALETTES.length];
    const tbdPalette = TBD_PALETTES[idx % TBD_PALETTES.length];
    const stepItems = orphanSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, undefined, hasVideoContext));
    const avatars = stepItems.flatMap(s => s.children.flatMap(o => o.data.avatars)).slice(0, 3);
    routeBranches.push({
      id: 'bracket:plan:direct',
      col: 1,
      children: stepItems,
      data: {
        stage: 'proposal',
        kicker: 'DIRECT EXECUTION',
        title: '直接执行分支',
        subtitle: `${orphanSteps.length} 个步骤`,
        palette: branchPalette,
        avatars,
        placeholderCircles: avatars.length ? 0 : 2,
      },
    });
  }

  if (!proposal && routeBranches.length === 0) {
    return { nodes: [], edges: [] };
  }

  const root: TreeItem = {
    id: 'bracket:prompt',
    col: 0,
    children: routeBranches,
    data: {
      stage: 'prompt',
      kicker: 'USER PROMPT',
      title: promptTitle,
      subtitle: promptSub,
      palette: PROMPT_PALETTE,
      avatars: initialImages.map(item => ({ url: item.url, title: item.title, mediaType: item.mediaType })),
      placeholderCircles: initialImages.length ? 0 : 2,
      proposalId: proposal?.id,
    },
  };

  // Bottom-up symmetric bracket layout
  const nodes: BracketLayoutNode[] = [];
  const edges: BracketLayoutEdge[] = [];

  const measure = (item: TreeItem): number => {
    if (!item.children.length) return CARD_HEIGHT;
    const gap = item.col === 0 ? BRANCH_GAP : ROW_GAP;
    return item.children.reduce((sum, child, i) => sum + measure(child) + (i > 0 ? gap : 0), 0);
  };

  const place = (item: TreeItem, topY: number, parentId?: string) => {
    const subtreeH = measure(item);
    const x = item.col * (CARD_WIDTH + COL_GAP);
    const y = topY + (subtreeH - CARD_HEIGHT) / 2;

    nodes.push({ id: item.id, position: { x, y }, width: CARD_WIDTH, data: item.data });
    if (parentId) {
      edges.push({
        id: `${parentId}->${item.id}`,
        source: parentId,
        target: item.id,
        animated: item.edgeAnimated,
        dashed: item.edgeDashed,
      });
    }

    const gap = item.col === 0 ? BRANCH_GAP : ROW_GAP;
    let cursorY = topY;
    for (const child of item.children) {
      const childH = measure(child);
      place(child, cursorY, item.id);
      cursorY += childH + gap;
    }
  };

  place(root, 64);

  return { nodes, edges };
}
