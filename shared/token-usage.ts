export interface TokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteInputTokens?: number;
  outputTokens: number;
  reasoningOutputTokens?: number;
  totalTokens: number;
  modelContextWindow?: number;
  model?: string;
  estimatedCostUsd?: number;
  source?: 'notification' | 'rollout';
}

export interface TokenUsageSummary {
  turns: number;
  totalInputTokens: number;
  totalCachedInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  cacheHitRate: number | null;
  estimatedCostUsd: number;
}

interface ModelPricing {
  /** USD per 1M uncached input tokens */
  input: number;
  /** USD per 1M cached input tokens */
  cachedInput: number;
  /** USD per 1M output tokens */
  output: number;
}

export function resolveModelPricing(model?: string): ModelPricing {
  const id = (model ?? '').trim().toLowerCase();
  if (id.includes('deepseek')) {
    return { input: 0.28, cachedInput: 0.028, output: 0.42 };
  }
  if (id.includes('gemini-4') || id.includes('gemini-3') || id.includes('gemini-2.5-pro')) {
    return { input: 3.0, cachedInput: 0.3, output: 15.0 };
  }
  if (id.includes('gemini') && id.includes('flash')) {
    return { input: 0.3, cachedInput: 0.03, output: 2.5 };
  }
  if (id.includes('gpt-5')) {
    return { input: 2.5, cachedInput: 0.25, output: 10.0 };
  }
  if (id.includes('gpt-4.1') || id.includes('gpt-4o')) {
    return { input: 2.0, cachedInput: 0.5, output: 8.0 };
  }
  if (id.includes('claude') && id.includes('opus')) {
    return { input: 15.0, cachedInput: 1.5, output: 75.0 };
  }
  if (id.includes('claude')) {
    return { input: 3.0, cachedInput: 0.3, output: 15.0 };
  }
  return { input: 3.0, cachedInput: 0.3, output: 15.0 };
}

export function estimateTokenCostUsd(
  usage: Pick<TokenUsage, 'inputTokens' | 'cachedInputTokens' | 'outputTokens' | 'model'>,
  modelFallback?: string,
): number {
  const inputTokens = Math.max(0, Math.round(usage.inputTokens || 0));
  const cachedInputTokens = Math.min(inputTokens, Math.max(0, Math.round(usage.cachedInputTokens || 0)));
  const uncachedInputTokens = Math.max(0, inputTokens - cachedInputTokens);
  const outputTokens = Math.max(0, Math.round(usage.outputTokens || 0));
  const pricing = resolveModelPricing(usage.model || modelFallback);
  const cost =
    (uncachedInputTokens * pricing.input +
      cachedInputTokens * pricing.cachedInput +
      outputTokens * pricing.output) /
    1_000_000;
  return Number.isFinite(cost) ? Number(cost.toFixed(6)) : 0;
}

export function computeCacheHitRate(inputTokens: number, cachedInputTokens: number): number | null {
  if (!Number.isFinite(inputTokens) || inputTokens <= 0) return null;
  const cached = Math.min(inputTokens, Math.max(0, cachedInputTokens || 0));
  return Math.round((cached / inputTokens) * 1000) / 10;
}

export function summarizeTokenUsage(usages: Array<TokenUsage | undefined | null>): TokenUsageSummary {
  let turns = 0;
  let totalInputTokens = 0;
  let totalCachedInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;
  let estimatedCostUsd = 0;

  for (const usage of usages) {
    if (!usage) continue;
    const input = Math.max(0, Math.round(usage.inputTokens || 0));
    const cached = Math.min(input, Math.max(0, Math.round(usage.cachedInputTokens || 0)));
    const output = Math.max(0, Math.round(usage.outputTokens || 0));
    if (input === 0 && output === 0) continue;
    turns += 1;
    totalInputTokens += input;
    totalCachedInputTokens += cached;
    totalOutputTokens += output;
    totalTokens += Math.max(input + output, Math.round(usage.totalTokens || 0));
    estimatedCostUsd +=
      typeof usage.estimatedCostUsd === 'number' && Number.isFinite(usage.estimatedCostUsd)
        ? usage.estimatedCostUsd
        : estimateTokenCostUsd(usage);
  }

  return {
    turns,
    totalInputTokens,
    totalCachedInputTokens,
    totalOutputTokens,
    totalTokens,
    cacheHitRate: computeCacheHitRate(totalInputTokens, totalCachedInputTokens),
    estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
  };
}

export function formatCompactTokens(tokens: number): string {
  const value = Math.max(0, Math.round(tokens || 0));
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${m >= 10 || Number.isInteger(m) ? m.toFixed(m >= 10 ? 1 : 0) : m.toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (value >= 1_000) {
    const k = value / 1_000;
    return `${k >= 100 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(value);
}

export function formatCacheHitRate(rate: number | null | undefined): string {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return '—';
  if (rate === 0) return '0%';
  if (rate >= 99.95) return '100%';
  return `${rate.toFixed(rate >= 10 ? 0 : 1).replace(/\.0$/, '')}%`;
}

export function formatUsd(usd: number | undefined | null): string {
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd <= 0) return '$0.00';
  if (usd < 0.001) return `$${usd.toFixed(5)}`;
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatTokenUsageTooltip(usage: TokenUsage): string {
  const hitRate = computeCacheHitRate(usage.inputTokens, usage.cachedInputTokens);
  const cost =
    typeof usage.estimatedCostUsd === 'number' && Number.isFinite(usage.estimatedCostUsd)
      ? usage.estimatedCostUsd
      : estimateTokenCostUsd(usage);
  const lines = [
    `Input: ${usage.inputTokens.toLocaleString()} tokens`,
    `Cached: ${usage.cachedInputTokens.toLocaleString()} (${formatCacheHitRate(hitRate)})`,
    `Output: ${usage.outputTokens.toLocaleString()} tokens`,
    `预估费用 (原价): ${formatUsd(cost)}`,
  ];
  if (usage.model) lines.push(`模型: ${usage.model}`);
  if (usage.modelContextWindow && usage.modelContextWindow > 0) {
    const pct = Math.round((usage.inputTokens / usage.modelContextWindow) * 100);
    lines.push(`上下文水位: ${formatCompactTokens(usage.inputTokens)} / ${formatCompactTokens(usage.modelContextWindow)} (${pct}%)`);
  }
  return lines.join('\n');
}
