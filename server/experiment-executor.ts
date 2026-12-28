import { randomUUID } from 'node:crypto';
import type { AgentMessageImage } from '../shared/agent-message';
import type { Project } from '../shared/domain';
import { activeExperimentMethod, applyExperimentOperation, ExperimentError, methodMatchesRun, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import { assertExperimentRouteExecution, type AgentTurnAction } from '../shared/experiment-planning';
import { MAX_IN_PLACE_RETRIES } from '../shared/failure-diagnostics';
import { IMAGE_MODELS } from '../shared/image-generation-options';
import { assertImageStepAvailable, availableImageSlots, checkImageCapacity, ImageSubmissionError, prepareAgentImage, submitAgentImage, type PreparedAgentImage } from './agent-image';
import { bindExperimentSource } from './experiment-workbench';
import { getProject } from './store';

type ImageJob = {
  stepId: string;
  title: string;
  signature: string;
  prepared: PreparedAgentImage;
};

function signature(graph: ExperimentGraph, step: ExperimentNode) {
  return JSON.stringify([step.revision, step.planId, step.status, activeExperimentMethod(step),
    step.inputs.map(id => {
      const input = graph.nodes.find(node => node.id === id);
      return [id, input?.revision, input?.sourceId, input?.status, input?.url];
    })]);
}

function selectedSteps(graph: ExperimentGraph, action: AgentTurnAction) {
  if (action.type === 'execute-step') return graph.nodes.filter(node => node.kind === 'step' && node.id === action.stepId);
  const proposal = graph.proposals?.find(item => item.id === action.proposalId);
  if (!proposal || new Set(action.routeIds).size !== action.routeIds.length || action.routeIds.length > proposal.policy.maxRoutes ||
      action.routeIds.some(id => !proposal.selectedRouteIds.includes(id))) {
    throw new ImageSubmissionError(409, '路线选择已变化，请重新确认要执行的路线。');
  }
  const steps: ExperimentNode[] = [];
  for (const id of action.routeIds) {
    const plans = graph.plans?.filter(plan => plan.proposalId === proposal.id && plan.routeId === id && !plan.basedOn);
    if (plans?.length !== 1) return;
    const matches = graph.nodes.filter(node => node.kind === 'step' && node.planId === plans[0].id);
    if (matches.length !== 1) return;
    steps.push(matches[0]);
  }
  return steps;
}

// Only accept a complete batch of independent image steps. A mixed pipeline stays with the Agent.
export function planImageExecution(project: Project, graph: ExperimentGraph, action: AgentTurnAction, references: AgentMessageImage[]) {
  const steps = selectedSteps(graph, action);
  if (!steps?.length) return;
  const jobs: ImageJob[] = [];
  for (const step of steps) {
    const plan = graph.plans?.find(item => item.id === step.planId);
    const proposal = graph.proposals?.find(item => item.id === plan?.proposalId);
    const route = proposal?.routes.find(item => item.id === plan?.routeId);
    const method = activeExperimentMethod(step);
    if (!method?.prompt.trim() || step.assetReferenceId || method.harness || !plan) return;
    if (plan.proposalId) {
      if (!route || route.steps.length !== 1 || route.steps[0].tool !== 'generate_image' || step.routeStepIndex !== 0) return;
      if (!proposal?.selectedRouteIds.includes(route.id) || route.readiness !== 'ready') throw new ImageSubmissionError(409, '请先选择可执行的图片路线。');
      if (route.steps[0].model && route.steps[0].model !== method.model) return;
    } else if (method.parameters.tool !== 'generate_image' && step.mediaType !== 'image') return;
    const model = IMAGE_MODELS.find(name => name === method.model);
    if (!model || Object.keys(method.parameters).some(key => !['tool', 'size', 'aspectRatio', 'quality'].includes(key)) ||
        (method.parameters.tool !== undefined && method.parameters.tool !== 'generate_image')) return;
    assertExperimentRouteExecution(graph, step.id, 'generate_image');
    const inputs = method.inputs.map(id => graph.nodes.find(node => node.id === id));
    if (inputs.some(node => !node || node.status !== 'completed')) throw new ExperimentError('参考素材未就绪，请先补齐上游输入。尚未提交生成任务。');
    if (inputs.some(node => node?.kind !== 'asset' && node?.kind !== 'artifact')) return;
    const sourceIds = inputs.map(node => node!.sourceId).filter(id => !id?.startsWith('proposal-brief:'));
    if (sourceIds.length !== method.referenceIds.length || method.referenceIds.some(id => !sourceIds.includes(id))) {
      throw new ImageSubmissionError(409, '画布输入与已确认的参考图不一致，请核对后再执行。');
    }
    assertImageStepAvailable(graph, step.id);
    if (graph.runs?.some(run => run.stepId === step.id && run.status === 'running')) throw new ImageSubmissionError(409, '此步骤已有任务正在执行，请查看原任务。');
    const history = [...(graph.runs || [])].reverse().filter(run => run.stepId === step.id);
    const previous = history.find(run => methodMatchesRun(step, run, graph.nodes));
    if (previous?.status === 'completed' && !(action.type === 'execute-step' && action.regenerate && action.expectedRevision === graph.revision)) continue;
    if (previous?.status === 'failed') {
      if (!(action.type === 'execute-step' && action.retry)) throw new ImageSubmissionError(409, '该步骤上次执行失败，请在失败节点上明确重试。');
      const recent = history.slice(0, MAX_IN_PLACE_RETRIES + 1);
      if (recent.length > MAX_IN_PLACE_RETRIES && recent.every(run => run.status === 'failed' && methodMatchesRun(step, run, graph.nodes))) {
        throw new ImageSubmissionError(409, '已达单节点重试上限，请调整方法或参数后再试。');
      }
    }
    const prepared = prepareAgentImage(project, { ...method.parameters, prompt: method.prompt, referenceIds: method.referenceIds }, references, model);
    jobs.push({ stepId: step.id, title: plan.title || step.title, signature: signature(graph, step), prepared });
  }
  if (!jobs.length) throw new ImageSubmissionError(409, '所选图片已生成，请查看现有产物。');
  checkImageCapacity(project, jobs.length);
  return jobs;
}

type ExecutionHooks = {
  signal: AbortSignal;
  read: () => { graph: ExperimentGraph; references: AgentMessageImage[] };
  commit: (graph: ExperimentGraph, job: ImageJob, imageId: string) => void;
  settled: (job: ImageJob, imageId: string | undefined, error?: string) => void;
};

export async function executeImageJobs(project: Project, jobs: ImageJob[], hooks: ExecutionHooks) {
  const failures: string[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length && !hooks.signal.aborted) {
      const job = jobs[cursor++];
      let imageId: string | undefined;
      let error: string | undefined;
      try {
        const current = getProject(project.id);
        const { graph, references } = hooks.read();
        const step = graph.nodes.find(node => node.id === job.stepId);
        if (!current || !step || signature(graph, step) !== job.signature) throw new ExperimentError('步骤或输入已变更，未提交本次请求。');
        assertImageStepAvailable(graph, step.id);
        assertExperimentRouteExecution(graph, step.id, 'generate_image');
        // Recheck membership for jobs that were waiting for an available slot.
        const prepared = prepareAgentImage(current, job.prepared.options, references, job.prepared.options.model);
        if (JSON.stringify(prepared.references) !== JSON.stringify(job.prepared.references)) throw new ExperimentError('参考图已变更，未提交本次请求。');
        const request = submitAgentImage(current, prepared, (next, image) => {
          const started = applyExperimentOperation(graph, { op: 'start-run', stepId: step.id }, randomUUID);
          const bound = bindExperimentSource(started, next, { stepId: step.id, runId: started.runs!.at(-1)!.id, sourceId: image.id }, references);
          return () => hooks.commit(bound, job, image.id);
        });
        imageId = request.image.id;
        const result = await request.done;
        if (result.status !== 'completed') error = result.error || '图片生成失败';
      } catch (reason) {
        error = reason instanceof ExperimentError ? reason.message : '图片执行异常，请核对原任务后再操作。';
      }
      if (error) failures.push(`${job.title}：${error}`);
      hooks.settled(job, imageId, error);
    }
  }
  const slots = Math.min(2, availableImageSlots(project), jobs.length);
  await Promise.all(Array.from({ length: slots }, worker));
  return failures;
}
