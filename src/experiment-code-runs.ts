import { activeExperimentMethod, type ExperimentGraph } from '../shared/experiment';
import type { OrcaCodingArtifact } from '../shared/orca';

export function codePreviewHtml(run: OrcaCodingArtifact) {
  return run.html?.trim() || run.files.find(file => file.path === run.entryPath && /\.html?$/i.test(file.path))?.content.trim()
    || run.files.find(file => /\.html?$/i.test(file.path))?.content.trim() || '';
}

/** Canvas thumbnails are inert. Full interactive previews stay in Code Lab. */
export function codeThumbnail(html: string) {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  const body = markup.split(/<body\b[^>]*>/i)[1];
  if (!body || !body.replace(/<[^>]+>/g, '').trim()) return;
  const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${markup}`;
}

/** Before Code Lab wrote experiment runs, publishing only attached a check to the step.
 * Recover the exact linked result for display without modifying the saved graph or its revision. */
export function withCodingResults(graph: ExperimentGraph, codingRuns: OrcaCodingArtifact[] = []): ExperimentGraph {
  if (!codingRuns.length) return graph;
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const runs = [...(graph.runs || [])];
  const recordedSteps = new Set(runs.map(run => run.stepId));
  const latest = new Map(codingRuns.filter(run => run.stepId).map(run => [run.stepId, run]));

  for (const step of graph.nodes) {
    if (step.kind !== 'step' || step.status !== 'planned' || step.runId || step.revision !== 1 || recordedSteps.has(step.id)) continue;
    const code = latest.get(step.id);
    const method = activeExperimentMethod(step);
    if (!code || !method || (code.planId && code.planId !== step.planId) || runs.some(run => run.id === code.runId)) continue;
    const outputs = graph.nodes.filter(node => node.kind === 'artifact' && node.inputs.includes(step.id));
    const output = outputs[0];
    if (outputs.length !== 1 || output.inputs.length !== 1 || output.runId || output.sourceId || output.url || output.content.trim()
      || output.status !== 'planned' || output.revision !== 1 || output.mediaType === 'image' || output.mediaType === 'video') continue;
    const status = code.status === 'completed' && code.judge?.status === 'fail' ? 'failed' : code.status;
    if (status === 'completed' && !codePreviewHtml(code) && !code.files.some(file => file.content.trim())) continue;
    const error = status === 'failed' ? code.error || code.judge?.summary : undefined;
    const qualityCheck = code.judge && {
      status: code.judge.status, score: code.judge.score, summary: code.judge.summary, checkedAt: code.judge.checkedAt,
      issues: code.judge.checks.filter(check => check.status !== 'pass').map(check => check.summary), suggestion: '', frameUrls: [],
    };
    const link = { status, runId: code.runId, error, qualityCheck };
    nodes.set(step.id, { ...step, ...link });
    nodes.set(output.id, { ...output, ...link, mediaType: 'text', content: status === 'completed' ? code.approach || code.title : '' });
    const plan = graph.plans?.find(item => item.id === step.planId);
    runs.push({
      id: code.runId, stepId: step.id, planId: step.planId || '', proposalId: plan?.proposalId, routeId: plan?.routeId,
      method, inputRevisions: step.inputRevisions, artifactIds: [output.id], status, error, startedAt: code.createdAt,
      finishedAt: status === 'running' ? undefined : code.judge?.checkedAt || code.updatedAt,
      harness: code.harness, workspaceRelPath: code.workspaceRelPath,
    });
  }
  return runs.length === (graph.runs?.length || 0) ? graph : { ...graph, nodes: [...nodes.values()], runs };
}
