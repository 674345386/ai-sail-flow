import type { OrcaBudgetSnapshot } from '../../shared/orca';

const MAX_GLOBAL_CONCURRENCY = Math.max(1, Number(process.env.ORCA_MAX_GLOBAL_CONCURRENCY || 6));
const MAX_PROJECT_CONCURRENCY = Math.max(1, Number(process.env.ORCA_MAX_PROJECT_CONCURRENCY || 3));
const DEFAULT_PROJECT_BUDGET_CAP_USD = Math.max(0.1, Number(process.env.ORCA_DEFAULT_BUDGET_CAP_USD || 5.0));

interface Waiter {
  projectId: string;
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

let activeGlobalRuns = 0;
const activeByProject = new Map<string, number>();
const spentByProject = new Map<string, number>();
const waiters: Waiter[] = [];

function canAcquire(projectId: string): boolean {
  const projectActive = activeByProject.get(projectId) || 0;
  return activeGlobalRuns < MAX_GLOBAL_CONCURRENCY && projectActive < MAX_PROJECT_CONCURRENCY;
}

function makeReleaser(projectId: string): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeGlobalRuns = Math.max(0, activeGlobalRuns - 1);
    const nextProject = Math.max(0, (activeByProject.get(projectId) || 1) - 1);
    if (nextProject === 0) activeByProject.delete(projectId);
    else activeByProject.set(projectId, nextProject);
    drainWaiters();
  };
}

function drainWaiters() {
  for (let i = 0; i < waiters.length; ) {
    const waiter = waiters[i];
    if (canAcquire(waiter.projectId)) {
      waiters.splice(i, 1);
      clearTimeout(waiter.timer);
      activeGlobalRuns++;
      activeByProject.set(waiter.projectId, (activeByProject.get(waiter.projectId) || 0) + 1);
      waiter.resolve(makeReleaser(waiter.projectId));
    } else {
      i++;
    }
  }
}

/**
 * Acquires a bounded execution slot from Orca's global + per-project concurrency semaphore.
 */
export function acquireOrcaSlot(projectId: string, queueTimeoutMs = 120_000): Promise<() => void> {
  if (canAcquire(projectId)) {
    activeGlobalRuns++;
    activeByProject.set(projectId, (activeByProject.get(projectId) || 0) + 1);
    return Promise.resolve(makeReleaser(projectId));
  }
  return new Promise((resolve, reject) => {
    const waiter: Waiter = {
      projectId,
      resolve,
      reject,
      timer: setTimeout(() => {
        const idx = waiters.indexOf(waiter);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error(`RunMatrix 并发队列等待超时（项目并发上限 ${MAX_PROJECT_CONCURRENCY}，全局上限 ${MAX_GLOBAL_CONCURRENCY}）。`));
      }, queueTimeoutMs),
    };
    waiters.push(waiter);
  });
}

/**
 * Deterministic token & USD cost estimation per model tier so Orca can enforce
 * budget caps across multi-model bake-offs and multi-role pipelines.
 */
export function estimateOrcaTurnCostUsd(model: string, inputChars: number, outputChars: number): number {
  const id = model.toLowerCase();
  const inTokens = Math.max(1, Math.ceil(inputChars / 3.2));
  const outTokens = Math.max(1, Math.ceil(outputChars / 3.2));
  let inPerMillion = 1.5;
  let outPerMillion = 6.0;
  if (id.includes('opus')) { inPerMillion = 15; outPerMillion = 75; }
  else if (id.includes('gpt-5') || id.includes('o3') || id.includes('sonnet') || id.includes('pro')) { inPerMillion = 3; outPerMillion = 15; }
  else if (id.includes('flash') || id.includes('mini') || id.includes('haiku') || id.includes('deepseek')) { inPerMillion = 0.35; outPerMillion = 1.4; }
  const usd = (inTokens * inPerMillion + outTokens * outPerMillion) / 1_000_000;
  return Math.round(usd * 10000) / 10000;
}

export function recordOrcaCost(projectId: string, costUsd: number): number {
  const next = Math.round(((spentByProject.get(projectId) || 0) + Math.max(0, costUsd)) * 10000) / 10000;
  spentByProject.set(projectId, next);
  return next;
}

export function assertOrcaBudgetAvailable(projectId: string, budgetCapUsd?: number): void {
  const cap = budgetCapUsd && budgetCapUsd > 0 ? budgetCapUsd : DEFAULT_PROJECT_BUDGET_CAP_USD;
  const spent = spentByProject.get(projectId) || 0;
  if (spent >= cap) {
    throw new Error(`已达到当前项目 RunMatrix 预算上限（$${spent.toFixed(4)} / $${cap.toFixed(2)}），请提高预算上限后再启动新实验。`);
  }
}

export function getOrcaBudgetSnapshot(projectId: string, budgetCapUsd?: number): OrcaBudgetSnapshot {
  const cap = budgetCapUsd && budgetCapUsd > 0 ? budgetCapUsd : DEFAULT_PROJECT_BUDGET_CAP_USD;
  return {
    activeGlobalRuns,
    maxGlobalConcurrent: MAX_GLOBAL_CONCURRENCY,
    activeProjectRuns: activeByProject.get(projectId) || 0,
    maxProjectConcurrent: MAX_PROJECT_CONCURRENCY,
    queuedRuns: waiters.filter(w => w.projectId === projectId).length,
    totalEstimatedCostUsd: spentByProject.get(projectId) || 0,
    budgetCapUsd: cap,
  };
}

export function resetOrcaBudgetForTest(projectId: string) {
  spentByProject.delete(projectId);
}
