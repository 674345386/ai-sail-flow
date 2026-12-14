import fs from 'node:fs';
import path from 'node:path';
import { estimateTokenCostUsd, type TokenUsage } from '../shared/token-usage';

const threadRolloutPathCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 200;
const TAIL_READ_BYTES = 65_536;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNonNegativeInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value);
}

function extractUsageObject(
  raw: Record<string, unknown>,
  contextWindow?: number,
  model?: string,
  source: 'notification' | 'rollout' = 'notification',
): TokenUsage | null {
  const inputTokens =
    asNonNegativeInt(raw.input_tokens) ??
    asNonNegativeInt(raw.inputTokens) ??
    asNonNegativeInt(raw.prompt_tokens) ??
    asNonNegativeInt(raw.promptTokens);
  const outputTokens =
    asNonNegativeInt(raw.output_tokens) ??
    asNonNegativeInt(raw.outputTokens) ??
    asNonNegativeInt(raw.completion_tokens) ??
    asNonNegativeInt(raw.completionTokens);

  if (inputTokens === undefined && outputTokens === undefined) return null;

  const safeInput = inputTokens ?? 0;
  const safeOutput = outputTokens ?? 0;
  const cachedInputTokens = Math.min(
    safeInput,
    asNonNegativeInt(raw.cached_input_tokens) ??
      asNonNegativeInt(raw.cachedInputTokens) ??
      asNonNegativeInt(raw.cache_read_input_tokens) ??
      asNonNegativeInt(raw.cacheReadInputTokens) ??
      0,
  );
  const cacheWriteInputTokens =
    asNonNegativeInt(raw.cache_write_input_tokens) ??
    asNonNegativeInt(raw.cacheWriteInputTokens);
  const reasoningOutputTokens =
    asNonNegativeInt(raw.reasoning_output_tokens) ??
    asNonNegativeInt(raw.reasoningOutputTokens);
  const totalTokens =
    asNonNegativeInt(raw.total_tokens) ??
    asNonNegativeInt(raw.totalTokens) ??
    safeInput + safeOutput;

  if (safeInput === 0 && safeOutput === 0 && totalTokens === 0) return null;

  const usage: TokenUsage = {
    inputTokens: safeInput,
    cachedInputTokens,
    ...(cacheWriteInputTokens !== undefined ? { cacheWriteInputTokens } : {}),
    outputTokens: safeOutput,
    ...(reasoningOutputTokens !== undefined ? { reasoningOutputTokens } : {}),
    totalTokens,
    ...(contextWindow && contextWindow > 0 ? { modelContextWindow: contextWindow } : {}),
    ...(model ? { model } : {}),
    source,
  };
  usage.estimatedCostUsd = estimateTokenCostUsd(usage, model);
  return usage;
}

/**
 * Parse live Codex JSON-RPC notifications that carry per-turn token usage.
 * Runs in O(1) memory with zero disk I/O.
 */
export function parseCodexTokenUsageNotification(
  method: string,
  params: unknown,
  model?: string,
): TokenUsage | null {
  const lower = method.toLowerCase();
  if (!lower.includes('token')) return null;

  const p = asRecord(params);
  if (!p) return null;

  const info = asRecord(p.info) ?? asRecord(asRecord(p.msg)?.info) ?? asRecord(asRecord(p.payload)?.info);
  const tokenUsage = asRecord(p.tokenUsage) ?? asRecord(p.token_usage);

  const contextWindow =
    asNonNegativeInt(info?.model_context_window) ??
    asNonNegativeInt(info?.modelContextWindow) ??
    asNonNegativeInt(tokenUsage?.modelContextWindow) ??
    asNonNegativeInt(tokenUsage?.model_context_window) ??
    asNonNegativeInt(p.modelContextWindow) ??
    asNonNegativeInt(p.model_context_window);

  const candidate =
    asRecord(tokenUsage?.last) ??
    asRecord(tokenUsage?.last_token_usage) ??
    asRecord(info?.last_token_usage) ??
    asRecord(info?.lastTokenUsage) ??
    asRecord(p.last_token_usage) ??
    asRecord(p.lastTokenUsage) ??
    asRecord(p.usage) ??
    asRecord(tokenUsage?.total) ??
    asRecord(info?.total_token_usage);

  if (!candidate) return null;
  return extractUsageObject(candidate, contextWindow, model, 'notification');
}

function cacheThreadRolloutPath(threadId: string, filePath: string): void {
  if (threadRolloutPathCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = threadRolloutPathCache.keys().next().value;
    if (firstKey) threadRolloutPathCache.delete(firstKey);
  }
  threadRolloutPathCache.set(threadId, filePath);
}

function findThreadRolloutFile(codexHome: string, threadId: string): string | null {
  const cached = threadRolloutPathCache.get(threadId);
  if (cached && fs.existsSync(cached)) return cached;

  const sessionsRoot = path.join(codexHome, 'sessions');
  if (!fs.existsSync(sessionsRoot)) return null;

  // Fast path: check today's YYYY/MM/DD folder first.
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayDir = path.join(sessionsRoot, yyyy, mm, dd);
  const checkedDirs = new Set<string>();

  const searchDir = (dir: string): string | null => {
    if (checkedDirs.has(dir) || !fs.existsSync(dir)) return null;
    checkedDirs.add(dir);
    try {
      const entries = fs.readdirSync(dir);
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const name = entries[i];
        if (name.endsWith('.jsonl') && name.includes(threadId)) {
          const full = path.join(dir, name);
          cacheThreadRolloutPath(threadId, full);
          return full;
        }
      }
    } catch {
      return null;
    }
    return null;
  };

  const fromToday = searchDir(todayDir);
  if (fromToday) return fromToday;

  // Bounded fallback: check up to 6 most recent day folders in reverse chronological order.
  try {
    const years = fs.readdirSync(sessionsRoot).filter((d) => /^\d{4}$/.test(d)).sort().reverse();
    let inspectedDays = 0;
    for (const y of years) {
      const yDir = path.join(sessionsRoot, y);
      const months = fs.readdirSync(yDir).filter((d) => /^\d{2}$/.test(d)).sort().reverse();
      for (const m of months) {
        const mDir = path.join(yDir, m);
        const days = fs.readdirSync(mDir).filter((d) => /^\d{2}$/.test(d)).sort().reverse();
        for (const d of days) {
          const match = searchDir(path.join(mDir, d));
          if (match) return match;
          inspectedDays += 1;
          if (inspectedDays >= 6) return null;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function readTailText(filePath: string, maxBytes = TAIL_READ_BYTES): string {
  const stat = fs.statSync(filePath);
  if (stat.size <= 0) return '';
  const bytesToRead = Math.min(stat.size, maxBytes);
  const start = Math.max(0, stat.size - bytesToRead);
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(bytesToRead);
    const bytesRead = fs.readSync(fd, buffer, 0, bytesToRead, start);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Tail-read fallback executed once at turn completion only if no live notification
 * delivered token usage. Reads at most 64KB from the end of the thread rollout JSONL.
 */
export function readLatestThreadTokenUsage(
  codexHome: string,
  threadId: string,
  model?: string,
): TokenUsage | undefined {
  if (!threadId) return undefined;
  try {
    const filePath = findThreadRolloutFile(codexHome, threadId);
    if (!filePath) return undefined;
    const tail = readTailText(filePath);
    if (!tail) return undefined;
    const lines = tail.split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i].trim();
      if (!line || !line.includes('"token_count"')) continue;
      try {
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const payload = asRecord(parsed.payload);
        if (!payload || payload.type !== 'token_count') continue;
        const info = asRecord(payload.info);
        if (!info) continue;
        const lastUsage = asRecord(info.last_token_usage);
        if (!lastUsage) continue;
        const contextWindow = asNonNegativeInt(info.model_context_window);
        const usage = extractUsageObject(lastUsage, contextWindow, model, 'rollout');
        if (usage) return usage;
      } catch {
        // Ignore truncated first line when tail starts mid-line.
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}
