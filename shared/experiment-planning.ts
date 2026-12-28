import { z } from 'zod';
import type { ExperimentGraph, ExperimentMethod, ExperimentNode, ExperimentPlan } from './experiment';

const id = z.string().regex(/^[\w-]{1,100}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
export const experimentLevels = [
  { level: 0, name: '轻度', title: '快速探索', description: '在成熟工具链内对比 2–3 个关键变量，自动选定推荐路线直接执行。', candidateLimit: 3, maxRoutes: 1 },
  { level: 1, name: '标准', title: '对比探索', description: '从不同思路、模型与素材提出差异化路线，由你选择后平行对照。', candidateLimit: 8, maxRoutes: 4 },
  { level: 3, name: '深度', title: '前沿研究', description: '立标尺、跨范式调研与低成本探针先行，产出后可按需质检、归因并沉淀配方。', candidateLimit: 12, maxRoutes: 6 },
] as const;
// Keep persisted research ID 3; the retired experiment ID 2 aliases exploration.
export function experimentLevel(level: number) {
  return experimentLevels.find(preset => preset.level === (level === 2 ? 1 : level)) || experimentLevels[1];
}
export const experimentPolicySchema = z.object({
  enabled: z.boolean().default(true),
  level: z.number().int().min(0).max(3),
  decision: z.enum(['auto', 'choose']),
  maxRoutes: z.number().int().min(1).max(6),
});
export type ExperimentPolicy = z.infer<typeof experimentPolicySchema>;
export function defaultExperimentPolicy(level = 1, enabled = true): ExperimentPolicy {
  const preset = experimentLevel(level);
  return { enabled, level: preset.level, decision: preset.level === 0 ? 'auto' : 'choose', maxRoutes: preset.maxRoutes };
}
export function normalizeExperimentPolicy(policy?: Partial<ExperimentPolicy>): ExperimentPolicy {
  if (!policy) return defaultExperimentPolicy();
  const preset = experimentLevel(policy.level ?? 1);
  return {
    enabled: policy.enabled ?? true,
    level: preset.level,
    decision: policy.decision ?? (preset.level === 0 ? 'auto' : 'choose'),
    maxRoutes: policy.maxRoutes ?? preset.maxRoutes,
  };
}
export const routeReadinessLabels = { ready: '可开始', 'needs-input': '待补素材', 'needs-setup': '待准备环境', unverified: '待核实', unavailable: '暂不可用' } as const;
export const BUILTIN_ROUTE_TOOLS = [
  'generate_image',
  'generate_video',
  'generate_minimax_video',
  'generate_first_last_frame_video',
  'generate_grid_video',
  'build_video_storyboard',
  'build_animatic_preview',
  'inspect_artifact_quality',
  'compose_video',
  'ffmpeg_skill',
  'publish_coding_preview',
  'programmatic',
  'agent',
  'manual',
] as const;
/** Open tool identifier: accepts built-in atomic tools plus dynamic MCP/plugin IDs (e.g. mcp:comfy/wan, plugin:remotion). */
export const routeToolSchema = z.string().trim().regex(/^[a-z][a-z0-9_.:/-]{1,80}$/i, '工具标识需为字母开头的有效名称');
export const routeStepSchema = z.object({
  title: text(120), description: z.string().max(2000).default(''), prompt: z.string().max(16000).default(''),
  tool: routeToolSchema, model: z.string().max(120).default(''), referenceIds: z.array(id).max(20).default([]),
  parameters: z.record(z.string().max(120), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()])).default({}),
});
const VALID_SOURCE_KINDS = new Set(['agent', 'builtin-skill', 'space-skill', 'platform-skill', 'github-skill', 'repository', 'documentation']);
export function normalizeProposeRoutesInput(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.op !== 'propose-routes') return raw;
  const briefRaw = (raw.brief && typeof raw.brief === 'object' ? { ...(raw.brief as Record<string, unknown>) } : {}) as Record<string, unknown>;
  if (!briefRaw.goal && typeof raw.goal === 'string' && raw.goal.trim()) {
    briefRaw.goal = raw.goal.trim();
  }
  const familiesRaw = Array.isArray(raw.families)
    ? raw.families.map(item => {
        if (!item || typeof item !== 'object') return item;
        const f = { ...(item as Record<string, unknown>) };
        if (!f.title && typeof f.name === 'string' && f.name.trim()) f.title = f.name.trim();
        return f;
      })
    : raw.families;
  const routesRaw = Array.isArray(raw.routes)
    ? raw.routes.map(item => {
        if (!item || typeof item !== 'object') return item;
        const r = { ...(item as Record<string, unknown>) };
        if (!r.familyId && typeof r.family === 'string' && r.family.trim()) r.familyId = r.family.trim();
        if (Array.isArray(r.sources)) {
          r.sources = r.sources.map(src => {
            if (!src || typeof src !== 'object') return src;
            const s = { ...(src as Record<string, unknown>) };
            const rawKind = typeof s.kind === 'string' ? s.kind.trim().toLowerCase() : '';
            if (!VALID_SOURCE_KINDS.has(rawKind)) {
              if (/doc|mdn|spec|guide/i.test(rawKind)) s.kind = 'documentation';
              else if (/repo|github/i.test(rawKind)) s.kind = 'repository';
              else s.kind = 'agent';
            }
            if (!s.title && typeof s.name === 'string' && s.name.trim()) s.title = s.name.trim();
            return s;
          });
        }
        return r;
      })
    : raw.routes;
  return { ...raw, brief: briefRaw, families: familiesRaw, routes: routesRaw };
}
export const experimentRouteSchema = z.object({
  id, familyId: id, title: text(120), description: text(2000), expectedOutcome: text(2000), tradeoff: z.string().max(2000).default(''),
  recommended: z.boolean().default(false), readiness: z.enum(['ready', 'needs-input', 'needs-setup', 'unverified', 'unavailable']),
  readinessReason: text(2000), requirements: z.array(text(500)).max(20).default([]),
  costNote: z.string().max(500).default(''),
  sources: z.array(z.object({ kind: z.enum(['agent', 'builtin-skill', 'space-skill', 'platform-skill', 'github-skill', 'repository', 'documentation']), title: text(160), url: z.string().url().startsWith('https://').max(2000).optional(), referenceId: id.optional() })).max(12).default([]),
  steps: z.array(routeStepSchema).min(1).max(8),
});
export type ExperimentRoute = z.infer<typeof experimentRouteSchema>;
export const experimentBriefSchema = z.object({
  originalPrompt: text(12000), goal: text(2000), assumptions: z.array(text(500)).max(12).default([]), constraints: z.array(text(500)).max(12).default([]),
});
const proposeRoutes = z.object({
  op: z.literal('propose-routes'), brief: experimentBriefSchema,
  families: z.array(z.object({ id, title: text(120), description: z.string().max(1000).default('') })).min(1).max(8),
  routes: z.array(experimentRouteSchema).min(1).max(12),
});
const selectRoutes = z.object({ op: z.literal('select-routes'), proposalId: id, routeIds: z.array(id).min(1).max(6) });
const switchProposal = z.object({ op: z.literal('switch-proposal'), proposalId: id });
export const experimentPlanningOperations = [
  z.object({ op: z.literal('policy'), policy: experimentPolicySchema }), proposeRoutes, selectRoutes, switchProposal,
] as const;
export type PlanningOperation = z.infer<typeof experimentPlanningOperations[number]>;
export type ExperimentProposal = Omit<z.infer<typeof proposeRoutes>, 'op'> & {
  id: string; createdAt: string; policy: ExperimentPolicy; selectedRouteIds: string[];
};
export class ExperimentPlanningError extends Error { status = 400; }
export function activeExperimentProposal(graph: ExperimentGraph) {
  return graph.proposals?.find(proposal => proposal.id === graph.activeProposalId);
}

function selectProposalRoutes(graph: ExperimentGraph, proposal: ExperimentProposal, routeIds: string[], uid: () => string): ExperimentGraph {
  if (new Set(routeIds).size !== routeIds.length) throw new ExperimentPlanningError('路线不能重复选择。');
  if (routeIds.length > proposal.policy.maxRoutes) throw new ExperimentPlanningError(`本次最多选择 ${proposal.policy.maxRoutes} 条路线。`);
  const routes = routeIds.map(routeId => {
    const route = proposal.routes.find(item => item.id === routeId);
    if (!route || route.readiness !== 'ready') throw new ExperimentPlanningError('请先补齐所选路线的素材、环境或能力条件。');
    return route;
  });
  if (graph.runs?.some(run => run.status === 'running')) throw new ExperimentPlanningError('有步骤正在执行，请结束后再调整路线。');
  const nodes = [...graph.nodes], plans = [...(graph.plans || [])];
  let offset = nodes.length ? Math.max(...nodes.map(node => node.position.y)) + 300 : 0;
  for (const route of routes) {
    if (plans.some(plan => plan.proposalId === proposal.id && plan.routeId === route.id)) continue;
    const planId = uid();
    const plan: ExperimentPlan = { id: planId, title: route.title, goal: proposal.brief.goal, goalId: proposal.id, proposalId: proposal.id, routeId: route.id };
    plans.push(plan);
    let previousOutput: string | undefined;
    for (const [index, step] of route.steps.entries()) {
      // Independent text-to-image keyframe steps (0 explicit references) must not silently inherit the previous sibling keyframe's output as an upstream image node.
      const isIndependentImageStep = step.tool === 'generate_image' && step.referenceIds.length === 0;
      const inputs: string[] = previousOutput && !isIndependentImageStep ? [previousOutput] : [];
      for (const sourceId of step.referenceIds) {
        let asset = nodes.find(node => node.kind === 'asset' && node.sourceId === sourceId && node.status === 'completed');
        if (!asset) {
          asset = { id: uid(), kind: 'asset', title: '参考素材', description: '', prompt: '', content: '', method: '', sourceId, status: 'completed', inputs: [], revision: 1, inputRevisions: {}, position: { x: -326, y: offset } };
          nodes.push(asset);
        }
        if (!inputs.includes(asset.id)) inputs.push(asset.id);
      }
      if ((index === 0 || isIndependentImageStep) && inputs.length === 0) {
        const briefSourceId = `proposal-brief:${proposal.id}`;
        let briefAsset = nodes.find(node => node.kind === 'asset' && node.sourceId === briefSourceId && node.status === 'completed');
        if (!briefAsset) {
          briefAsset = { id: uid(), kind: 'asset', title: '创作意图', description: proposal.brief.goal, prompt: '', content: proposal.brief.originalPrompt, method: '', mediaType: 'text', sourceId: briefSourceId, status: 'completed', inputs: [], revision: 1, inputRevisions: {}, position: { x: -326, y: offset } };
          nodes.push(briefAsset);
        }
        inputs.push(briefAsset.id);
      }
      const stepId = uid(), outputId = uid(), methodId = uid();
      const method: ExperimentMethod = { id: methodId, title: step.model || step.title, description: step.description, prompt: step.prompt, inputs, referenceIds: [...step.referenceIds], model: step.model, parameters: { ...step.parameters } };
      const outputMediaType = step.tool === 'generate_image' || step.tool === 'build_video_storyboard' ? 'image' as const
        : ['generate_video', 'generate_minimax_video', 'generate_first_last_frame_video', 'generate_grid_video', 'build_animatic_preview', 'compose_video', 'ffmpeg_skill'].includes(step.tool) ? 'video' as const : undefined;
      const node: ExperimentNode = { id: stepId, planId, kind: 'step', title: step.title, description: step.description, method: method.title, prompt: step.prompt, content: '', status: 'planned', inputs, methods: [method], activeMethodId: methodId, revision: 1, inputRevisions: {}, position: { x: index * 652, y: offset }, routeStepIndex: index };
      nodes.push(node, { id: outputId, planId, kind: 'artifact', title: `${step.title} · 产物`.slice(0, 120), description: route.expectedOutcome, prompt: '', method: '', content: '', ...(outputMediaType ? { mediaType: outputMediaType } : {}), status: 'planned', inputs: [stepId], revision: 1, inputRevisions: {}, position: { x: index * 652 + 326, y: offset } });
      previousOutput = outputId;
    }
    offset += 300;
  }
  if (nodes.length > 160 || plans.length > 80) throw new ExperimentPlanningError('实验台已达到容量上限，请减少本次路线或步骤数量。');
  return { ...graph, nodes, plans, activeProposalId: proposal.id, proposals: graph.proposals!.map(item => item.id === proposal.id ? { ...item, selectedRouteIds: [...routeIds] } : item) };
}

export function applyExperimentPlanning(graph: ExperimentGraph, operation: PlanningOperation, uid: () => string): ExperimentGraph {
  let updated = graph;
  if (graph.runs?.some(run => run.status === 'running')) throw new ExperimentPlanningError('有步骤正在执行，请结束后再调整实验设置或路线。');
  if (operation.op === 'policy') updated = { ...graph, policy: normalizeExperimentPolicy(operation.policy) };
  if (operation.op === 'propose-routes') {
    const policy = normalizeExperimentPolicy(graph.policy);
    if (operation.routes.length > experimentLevel(policy.level).candidateLimit) throw new ExperimentPlanningError('候选路线超出当前实验深度，请合并相近做法。');
    if (new Set(operation.families.map(family => family.id)).size !== operation.families.length || new Set(operation.routes.map(route => route.id)).size !== operation.routes.length) throw new ExperimentPlanningError('方法类别或路线 ID 重复。');
    if (operation.routes.some(route => !operation.families.some(family => family.id === route.familyId))) throw new ExperimentPlanningError('候选路线缺少对应的方法类别。');
    if ((graph.proposals?.length || 0) >= 40) throw new ExperimentPlanningError('当前创意已保留 40 次路线提案，请新建创意继续。');
    const proposal: ExperimentProposal = { id: uid(), brief: structuredClone(operation.brief), families: structuredClone(operation.families), routes: structuredClone(operation.routes), policy: { ...policy }, selectedRouteIds: [], createdAt: new Date().toISOString() };
    updated = { ...graph, policy, activeProposalId: proposal.id, proposals: [...(graph.proposals || []), proposal] };
    if (policy.decision === 'auto') {
      const route = proposal.routes.find(item => item.recommended && item.readiness === 'ready') || proposal.routes.find(item => item.readiness === 'ready');
      if (route) updated = selectProposalRoutes(updated, proposal, [route.id], uid);
    }
  }
  if (operation.op === 'select-routes') {
    const proposal = graph.proposals?.find(item => item.id === operation.proposalId);
    if (!proposal) throw new ExperimentPlanningError('找不到这份路线提案，请刷新后重试。');
    updated = selectProposalRoutes(graph, proposal, operation.routeIds, uid);
  }
  if (operation.op === 'switch-proposal') {
    const proposal = graph.proposals?.find(item => item.id === operation.proposalId);
    if (!proposal) throw new ExperimentPlanningError('找不到这份历史路线提案，请刷新后重试。');
    updated = { ...graph, activeProposalId: proposal.id };
  }
  return { ...updated, revision: graph.revision + 1, updatedAt: new Date().toISOString() };
}

/** A saved proposal is a decision boundary; a graph step alone does not select a route. */
export function assertExperimentRouteExecution(graph: ExperimentGraph, stepId?: string, tool?: string, requireProposal = false) {
  const policy = normalizeExperimentPolicy(graph.policy);
  if (!policy.enabled) return;
  const activeProposal = activeExperimentProposal(graph);
  if (!activeProposal) {
    if (policy.decision === 'choose') throw new ExperimentPlanningError('当前处于科学探索模式，请先让 Agent 提出路线并在实验台选择后再执行（或关闭科学探索以快速直出）。');
    if (requireProposal) throw new ExperimentPlanningError('请先使用 update_experiment（op: "propose-routes"）提出 2–3 条差异化候选路线（轻度探索会自动选定推荐路线并生成执行步骤），再携带返回的 stepId 执行生成。');
    return;
  }
  const step = graph.nodes.find(node => node.id === stepId && node.kind === 'step');
  const plan = graph.plans?.find(item => item.id === step?.planId);
  // Allow user-authored manual canvas DAG nodes (no proposalId) to execute directly with their wired inputs.
  if (step && (!plan || !plan.proposalId)) return;
  const proposal = (plan?.proposalId ? graph.proposals?.find(item => item.id === plan.proposalId) : undefined) || activeProposal;
  const route = proposal.routes.find(item => item.id === plan?.routeId);
  if (!step || !plan || !route || !proposal.selectedRouteIds.includes(route.id)) throw new ExperimentPlanningError('这一步不在已选定路线中，请先在实验台选择路线。');
  if (route.readiness !== 'ready') throw new ExperimentPlanningError('这条路线的执行条件尚未补齐。');
  if (tool) {
    const expected = step.routeStepIndex === undefined ? undefined : route.steps[step.routeStepIndex]?.tool;
    if (expected ? expected !== tool : !route.steps.some(item => item.tool === tool)) throw new ExperimentPlanningError('执行工具与选定路线不一致，请调整路线后再开始。');
  }
}

export const agentTurnActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('execute-routes'),
    expectedRevision: z.number().int().nonnegative().optional(),
    proposalId: id,
    routeIds: z.array(id).min(1).max(6),
  }),
  z.object({
    type: z.literal('execute-step'),
    expectedRevision: z.number().int().nonnegative().optional(),
    stepId: id,
    retry: z.boolean().optional(),
    regenerate: z.boolean().optional(),
  }),
]);
export type AgentTurnAction = z.infer<typeof agentTurnActionSchema>;

export function resolveExecuteRoutesAction(graph: ExperimentGraph | undefined, proposalId: string, routeIds: string[]) {
  const proposal = graph?.proposals?.find(item => item.id === proposalId);
  if (!proposal) throw new ExperimentPlanningError('找不到对应的路线提案，请刷新实验台后重试。');
  if (routeIds.some(routeId => !proposal.selectedRouteIds.includes(routeId)) || new Set(routeIds).size !== routeIds.length) throw new ExperimentPlanningError('路线选择已变化，请刷新实验台并确认所选路线。');
  const routes = routeIds
    .map(routeId => proposal.routes.find(item => item.id === routeId))
    .filter((route): route is ExperimentRoute => !!route);
  if (!routes.length || routes.length !== routeIds.length) throw new ExperimentPlanningError('所选路线不存在，请重新选择后再执行。');
  const plans = graph?.plans || [];
  const nodes = graph?.nodes || [];
  const routeTitles = routes.map(route => route.title);
  const summary = routes.length === 1 ? routes[0].id : `${routes.length} 条路线`;
  const title = `执行所选路线：${routeTitles.join('、')}`;
  const routeLines = routes.map(route => {
    const plan = plans.find(item => item.proposalId === proposal.id && item.routeId === route.id);
    const stepIds = plan ? nodes.filter(node => node.kind === 'step' && node.planId === plan.id).map(node => node.id) : [];
    return `- ${route.title} (routeId: ${route.id}${plan ? `, planId: ${plan.id}` : ''}${stepIds.length ? `, stepIds: ${stepIds.join(', ')}` : ''})`;
  });
  return {
    action: {
      kind: 'execute-routes' as const,
      title,
      summary,
      proposalId: proposal.id,
      routeIds: routes.map(route => route.id),
    },
    displayText: title,
    modelDelta: `[STATE_EVENT: execute-routes]\nproposalId: ${proposal.id}\ngoal: ${proposal.brief.goal}\nselectedRoutes:\n${routeLines.join('\n')}`,
  };
}

export function resolveExecuteStepAction(graph: ExperimentGraph | undefined, stepId: string, retry = false) {
  const step = graph?.nodes.find(node => node.id === stepId && node.kind === 'step');
  if (!step) throw new ExperimentPlanningError('找不到对应的执行步骤，请刷新实验台后重试。');
  const plan = graph?.plans?.find(item => item.id === step.planId);
  const proposal = plan?.proposalId ? graph?.proposals?.find(item => item.id === plan.proposalId) : (graph ? activeExperimentProposal(graph) : undefined);
  const route = proposal?.routes.find(item => item.id === plan?.routeId);
  const method = step.methods?.find(item => item.id === step.activeMethodId) || step.methods?.[0];
  const title = `${retry ? '仅重试节点' : '仅执行节点'}：${step.title}`;
  const summary = method?.model || step.method || route?.title || step.id;
  const lines = [
    `[STATE_EVENT: execute-step]`,
    `mode: ${retry ? 'retry-single-node' : 'execute-single-node'}`,
    `stepId: ${step.id}`,
    `stepTitle: ${step.title}`,
    ...(plan ? [`planId: ${plan.id}`] : []),
    ...(proposal ? [`proposalId: ${proposal.id}`] : []),
    ...(route ? [`routeId: ${route.id} (${route.title})`] : []),
    ...(method ? [`methodId: ${method.id}`, `model: ${method.model}`] : []),
    ...(typeof method?.parameters?.firstFrameId === 'string' && method.parameters.firstFrameId ? [`firstFrameId: ${method.parameters.firstFrameId}`] : []),
    ...(typeof method?.parameters?.lastFrameId === 'string' && method.parameters.lastFrameId ? [`lastFrameId: ${method.parameters.lastFrameId}`] : []),
    ...(method?.referenceIds.length ? [`referenceIds: ${method.referenceIds.join(', ')}`] : []),
    ...(method?.parameters ? [`parameters: ${JSON.stringify(method.parameters)}`] : []),
    ...(method?.prompt || step.prompt ? [`prompt: ${method?.prompt || step.prompt}`] : []),
    `constraint: Execute ONLY this single stepId using its saved method, wired firstFrameId/lastFrameId/referenceIds, and parameters. Do NOT call propose-routes, do NOT create a new proposal round, and do NOT re-execute sibling routes or already-completed steps.`,
  ];
  return {
    action: {
      kind: 'execute-step' as const,
      title,
      summary,
      proposalId: proposal?.id,
      routeIds: route ? [route.id] : undefined,
      stepId: step.id,
    },
    displayText: title,
    modelDelta: lines.join('\n'),
  };
}

export function experimentRoutePrompt(proposal: ExperimentProposal, plans: ExperimentPlan[]) {
  const selected = proposal.routes.filter(route => proposal.selectedRouteIds.includes(route.id));
  return `请执行我在实验台选定的路线（proposalId：${proposal.id}）。\n原始要求：${proposal.brief.originalPrompt}\n目标：${proposal.brief.goal}\n${selected.map(route => `- ${route.title}（routeId：${route.id}，planId：${plans.find(plan => plan.proposalId === proposal.id && plan.routeId === route.id)?.id || ''}）：${route.expectedOutcome}`).join('\n')}\n先读取 get_creative，使用已创建的方案与保存的方法，按依赖顺序执行所选路线。每次生成传 stepId，保留各自的真实产物；已完成步骤优先复用。不要扩大到未选路线；缺少条件时说明，并保留当前状态。最后比较实际结果，等待我选择采用。`;
}
