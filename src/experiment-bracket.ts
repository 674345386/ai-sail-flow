import type { Project } from '../shared/domain';
import { activeExperimentMethod, experimentStatusLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { activeExperimentProposal, routeReadinessLabels, type ExperimentProposal } from '../shared/experiment-planning';
import type { WorkbenchSource } from './ExperimentPlans';

export type BracketStage = 'prompt' | 'proposal' | 'execution' | 'output';

export type BracketPalette = {
  bg: string;
  ink: string;
  muted: string;
  ring: string;
  pillBg: string;
};

export type BracketAvatar = {
  url?: string;
  title?: string;
  mediaType?: 'image' | 'video' | 'text';
};

export type BracketNodeData = {
  stage: BracketStage;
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
  { bg: '#B5A6A6', ink: '#171414', muted: 'rgba(23,20,20,0.68)', ring: 'rgba(255,255,255,0.75)', pillBg: 'rgba(23,20,20,0.1)' }, // Warm Taupe
  { bg: '#B5D3FF', ink: '#111C2E', muted: 'rgba(17,28,46,0.7)', ring: 'rgba(255,255,255,0.8)', pillBg: 'rgba(17,28,46,0.1)' }, // Soft Ice Blue
];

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
    if (seen.has(id)) continue;
    seen.add(id);
    const source = sources.find(item => item.id === id);
    const node = nodes.find(item => item.id === id || item.sourceId === id);
    const url = source?.url || node?.url;
    const mediaType = source?.mediaType || node?.mediaType;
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
  branchPalette: BracketPalette,
  tbdPalette: BracketPalette,
  graph: ExperimentGraph,
  sources: WorkbenchSource[],
  planAdoptedArtifactId?: string,
): TreeItem {
  const method = activeExperimentMethod(step);
  const runs = (graph.runs || []).filter(run => run.stepId === step.id);
  const artifacts = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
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
          outModel || (isTbd ? 'TBD' : experimentStatusLabels[artifact.status]),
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
            kicker: isAdopted ? 'FINAL · ADOPTED' : `OUTPUT · V${artifact.revision || idx + 1}`,
            title: shortText(artifact.title, 28) || '阶段产物',
            subtitle: subtitleParts.join(' · ') || 'TBD',
            palette: isTbd ? tbdPalette : branchPalette,
            avatars: hasMedia ? [{ url: artifact.url, title: artifact.title, mediaType: artifact.mediaType }] : [],
            placeholderCircles: hasMedia ? 0 : 2,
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
          kicker: 'OUTPUT',
          title: stepRunning ? '正在生成产物…' : 'TBD',
          subtitle: stepRunning ? `${modelLabel} · 执行中` : '执行后显示真实结果',
          palette: stepRunning ? branchPalette : tbdPalette,
          avatars: [],
          placeholderCircles: 2,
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
      kicker: `STEP ${String(stepIndex + 1).padStart(2, '0')}`,
      title: shortText(step.title, 28) || `步骤 ${stepIndex + 1}`,
      subtitle: `${shortText(modelLabel, 22)} · ${runSummary}`,
      palette: stepCompleted || stepRunning ? branchPalette : tbdPalette,
      avatars: stepAvatars,
      placeholderCircles: stepAvatars.length ? 0 : 2,
      tbd: !stepCompleted && !stepRunning && !stepFailed,
      running: stepRunning,
      failed: stepFailed,
      canonicalNodeId: step.id,
      stepId: step.id,
    },
  };
}

export function buildBracketCanvas(graph: ExperimentGraph, project: Project, sources: WorkbenchSource[]) {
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
        ? routeSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, adoptedArtifactId))
        : route.steps.map((rStep, sIdx) => ({
            id: `bracket:route-step:${route.id}:${sIdx}`,
            col: 2,
            edgeDashed: true,
            data: {
              stage: 'execution' as const,
              kicker: `STEP ${String(sIdx + 1).padStart(2, '0')}`,
              title: shortText(rStep.title, 28),
              subtitle: `${shortText(rStep.model || rStep.tool, 20)} · TBD`,
              palette: tbdPalette,
              avatars: resolveAvatars(rStep.referenceIds, sources, graph.nodes),
              placeholderCircles: rStep.referenceIds.length ? 0 : 2,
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
                kicker: 'OUTPUT',
                title: 'TBD',
                subtitle: '选定路线后执行',
                palette: tbdPalette,
                avatars: [],
                placeholderCircles: 2,
                tbd: true,
                proposalId: proposal.id,
                routeId: route.id,
              },
            }],
          }));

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
      const stepItems = planSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined));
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
    const stepItems = planSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources, plan.adopted ? plan.selectedArtifactId : undefined));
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
    const stepItems = orphanSteps.map((step, sIdx) => buildStepTree(step, sIdx, branchPalette, tbdPalette, graph, sources));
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
