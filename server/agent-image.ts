import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AgentMessageImage } from '../shared/agent-message';
import type { AgentImage, Project } from '../shared/domain';
import { ExperimentError, type ExperimentGraph } from '../shared/experiment';
import { IMAGE_QUALITIES, IMAGE_RATIO_PATTERN, IMAGE_SIZE_PATTERN, imageRequestSize } from '../shared/image-generation-options';
import { availableImageFile } from './creative-assets';
import { generationConcurrencyConfig } from './generation-concurrency';
import { generateImage, imageAttemptStatus, imageGenerationStatus, type ImageModel, type ImageReference } from './image-generation';
import { getProject, saveProject } from './store';
import { productionImages, productionSceneImage } from './video-production';
import { workspaceUploadPath } from './workspace-storage';

export class ImageSubmissionError extends ExperimentError {
  constructor(public status: number, message: string) { super(message); }
}

const imageInput = z.object({
  prompt: z.string().min(1).max(12000).refine(value => !!value.trim(), '请填写生成提示词。'),
  aspectRatio: z.string().regex(IMAGE_RATIO_PATTERN).optional(),
  size: z.string().regex(IMAGE_SIZE_PATTERN).optional(),
  quality: z.enum(IMAGE_QUALITIES).default('auto'),
  referenceIds: z.array(z.string()).max(4).default([]),
});

export function availableImageSlots(project: Project) {
  const running = project.agentImages?.filter(image => image.status === 'running').length || 0;
  return Math.max(0, generationConcurrencyConfig().projectImageConcurrency - running);
}

export function checkImageCapacity(project: Project, count = 1) {
  if (project.archivedAt) throw new ImageSubmissionError(409, '请先恢复已归档创意。');
  if (!imageGenerationStatus().configured) throw new ImageSubmissionError(503, '请先连接图片生成服务。');
  if (!availableImageSlots(project)) throw new ImageSubmissionError(409, '当前创意的图片并发已满，请等待已有图片完成后继续。');
  if ((project.agentImages?.length || 0) + count > 50) throw new ImageSubmissionError(409, '本次执行将超过当前创意的 50 张图片上限。');
}

export function assertImageStepAvailable(graph: ExperimentGraph, stepId: string) {
  for (const node of graph.nodes) {
    if (node.kind !== 'artifact' || !node.inputs.includes(stepId) || !node.sourceId) continue;
    if (node.status === 'running') throw new ImageSubmissionError(409, '此步骤已有任务在运行，请查看原任务。');
    if (node.status !== 'failed' || node.mediaType !== 'image') continue;
    const attempt = imageAttemptStatus(node.sourceId);
    if (attempt === 'unknown' || attempt === 'submitting' || attempt === 'completed' || (!attempt && node.error?.includes('结果待核对'))) {
      throw new ImageSubmissionError(409, '上次图片请求的结果待核对，请先核对原任务，避免重复扣费。');
    }
  }
}

export function prepareAgentImage(project: Project, body: Record<string, unknown>, extras: AgentMessageImage[], model: ImageModel = imageGenerationStatus().model) {
  const sceneIndex = z.number().int().min(1).max(120).optional().parse(body.sceneIndex);
  const input = imageInput.parse(sceneIndex === undefined ? body : { ...body, ...productionSceneImage(project, sceneIndex) });
  let size: string;
  try { size = imageRequestSize(input.aspectRatio, input.size); }
  catch (error) { throw new ExperimentError(error instanceof Error ? error.message : '图片尺寸参数无效。'); }
  if (new Set(input.referenceIds).size !== input.referenceIds.length) throw new ExperimentError('参考图不能重复。');
  const sources = productionImages(project, extras);
  const references = input.referenceIds.map(id => {
    const asset = sources.find(item => item.id === id);
    const filename = asset?.filename;
    const mime = asset?.mime || (/\.jpe?g$/i.test(filename || '') ? 'image/jpeg' : /\.webp$/i.test(filename || '') ? 'image/webp' : 'image/png');
    if (!availableImageFile(filename) || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      throw new ExperimentError(`参考图 ${id} 已失效或不属于当前创意，尚未提交生成任务。`);
    }
    return { mime: mime as ImageReference['mime'], filename };
  });
  return { options: { ...input, size, model, ...(sceneIndex ? { productionSceneIndex: sceneIndex, productionPlanUpdatedAt: project.videoProductionPlan?.updatedAt } : {}) }, references };
}

export type PreparedAgentImage = ReturnType<typeof prepareAgentImage>;

// Finish graph validation before writing a running image. Persist both records before contacting the provider.
export function submitAgentImage(project: Project, prepared: PreparedAgentImage, bind: (next: Project, image: AgentImage & { model: ImageModel }) => (() => void) | undefined) {
  checkImageCapacity(project);
  const references = prepared.references.map(ref => ({ ...ref, data: fs.readFileSync(workspaceUploadPath(ref.filename)) }));
  const image = { ...prepared.options, id: randomUUID(), status: 'running' as const, createdAt: new Date().toISOString() };
  const next = { ...project, agentImages: [...(project.agentImages || []), image] };
  const persist = bind(next, image);
  const updated = saveProject(next);
  try { persist?.(); }
  catch (error) {
    saveImageResult(project.id, { ...image, status: 'failed', error: '记录执行结果失败，图片请求未提交。' });
    throw error;
  }
  return { updated, image, done: runAgentImage(project.id, image, references) };
}

function saveImageResult(projectId: string, result: AgentImage) {
  const current = getProject(projectId);
  if (current) saveProject({ ...current, agentImages: current.agentImages?.map(item => item.id === result.id ? result : item) });
}

async function runAgentImage(projectId: string, image: AgentImage & { model: ImageModel }, references: ImageReference[]) {
  let finished: AgentImage;
  try {
    const { prompt, model, aspectRatio, size, quality } = image;
    const result = await generateImage({ idempotencyKey: image.id, prompt, model, aspectRatio, size, quality, prefix: 'agent-image', references, projectId, label: 'Agent 图片' });
    finished = { ...image, status: 'completed', filename: result.filename, url: result.url, model: result.model, width: result.width, height: result.height, warning: result.warning };
  } catch (error) {
    const unknown = imageAttemptStatus(image.id) === 'unknown';
    const reason = error instanceof Error ? error.message : '图片生成失败';
    finished = { ...image, status: 'failed', error: unknown && !reason.includes('结果待核对') ? reason + '。结果待核对，请勿重复提交。' : reason };
  }
  saveImageResult(projectId, finished);
  return finished;
}
