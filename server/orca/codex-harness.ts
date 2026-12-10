import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { dataDir } from '../store';
import {
  agentApprovalPolicy,
  agentCodexHome,
  agentProviderArgs,
  agentProviderForModel,
  agentSandbox,
  agentSandboxPolicy,
  creativeAgentEnabled,
  restrictedAgentFeatures,
} from '../agent-provider';
import { PLATFORM_TOOL_SERVER_NAME } from '../../shared/agent-tools';
import type { AgentHarnessAdapter, OrcaHarnessTurnRequest, OrcaHarnessTurnResult } from './harness';

type Wire = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, any>; error?: { message?: string } };

/**
 * Primary Orca Harness Adapter backed by `codex app-server --stdio`.
 * Each isolated coding run gets its own thread scoped to `request.cwd`
 * (`agent-workspace/<creativeId>/runs/<runId>`) so parallel model runs never collide.
 */
export const codexHarnessAdapter: AgentHarnessAdapter = {
  descriptor: {
    id: 'codex',
    label: 'Codex App Server',
    available: creativeAgentEnabled,
    primary: true,
    supportsParallelRuns: true,
    description: '一期主力执行引擎：基于 codex app-server --stdio，支持多 Provider 模型目录、流式工具与隔离工作区执行。',
  },

  async runIsolatedTurn(request: OrcaHarnessTurnRequest): Promise<OrcaHarnessTurnResult> {
    const startedAt = Date.now();
    const provider = agentProviderForModel(request.model);
    const codexHome = agentCodexHome(dataDir);
    const cmd = process.env.SOP_AGENT_CODEX_BIN || 'codex';
    const extraBins = ['/opt/homebrew/bin', '/usr/local/bin'].filter(dir => fs.existsSync(dir));
    const currentPath = process.env.PATH || '';
    const mergedPath = [...new Set([...extraBins, ...currentPath.split(path.delimiter).filter(Boolean)])].join(path.delimiter);
    const env = { ...process.env, PATH: mergedPath, CODEX_HOME: codexHome };

    fs.mkdirSync(codexHome, { recursive: true, mode: 0o700 });
    fs.mkdirSync(request.cwd, { recursive: true, mode: 0o700 });

    const effort = request.effort || provider.effort;
    const proc = spawn(cmd, ['app-server', '--stdio', ...agentProviderArgs(provider, request.model, effort)], {
      cwd: request.cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let nextId = 1;
    let disposed = false;
    let finalText = '';
    const pending = new Map<number, { resolve: (value: Record<string, any>) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      for (const [id, call] of pending) {
        clearTimeout(call.timer);
        call.reject(new Error('Orca Codex run terminated.'));
        pending.delete(id);
      }
      if (proc.pid && process.platform !== 'win32') {
        try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* exited */ }
      } else {
        proc.kill('SIGKILL');
      }
    };

    const sendRequest = (method: string, params: Record<string, unknown>, timeoutMs = 120_000): Promise<Record<string, any>> => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Orca Codex ${method} 超时`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        proc.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
      });
    };

    let resolveTurn!: (result: { status: 'completed' | 'failed' | 'interrupted'; error?: string }) => void;
    const turnDone = new Promise<{ status: 'completed' | 'failed' | 'interrupted'; error?: string }>(resolve => {
      resolveTurn = resolve;
    });

    const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity });
    lines.on('line', line => {
      let msg: Wire;
      try { msg = JSON.parse(line) as Wire; } catch { return; }
      if (typeof msg.id === 'number') {
        const call = pending.get(msg.id);
        if (call) {
          clearTimeout(call.timer);
          pending.delete(msg.id);
          if (msg.error) call.reject(new Error(msg.error.message || 'Codex 请求失败'));
          else call.resolve(msg.result || {});
        }
        return;
      }
      const params = msg.params || {};
      if (msg.method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
        finalText += params.delta;
        request.onEvent?.({ type: 'item.delta', itemId: String(params.itemId || 'msg'), delta: params.delta });
      } else if (msg.method === 'item/completed') {
        const item = params.item as { type?: string; text?: string; content?: ({ type?: string; text?: string } | string)[] } | undefined;
        if (item?.type === 'agentMessage') {
          const text = item.text
            || item.content?.filter((p): p is { type?: string; text?: string } => typeof p !== 'string' && p.type === 'text').map(p => p.text || '').join('')
            || '';
          if (text) finalText = text;
        }
      } else if (msg.method === 'turn/completed') {
        const turn = params.turn as { status?: string; error?: { message?: string } } | undefined;
        const status = turn?.status === 'completed' ? 'completed' : turn?.status === 'interrupted' ? 'interrupted' : 'failed';
        resolveTurn({ status, error: turn?.error?.message });
      }
    });

    proc.on('error', err => resolveTurn({ status: 'failed', error: err.message }));
    proc.on('exit', () => resolveTurn({ status: 'failed', error: 'Codex 子进程提前退出' }));

    const hardTimeout = setTimeout(() => {
      resolveTurn({ status: 'failed', error: 'Orca 并行编码超时（180 秒）。' });
    }, 180_000);

    try {
      await sendRequest('initialize', { clientInfo: { name: PLATFORM_TOOL_SERVER_NAME, title: 'Orca Codex Harness', version: '0.1.0' } }, 90_000);
      proc.stdin.write(`${JSON.stringify({ method: 'initialized', params: {} })}\n`);
      const startedThread = await sendRequest('thread/start', {
        model: request.model,
        cwd: request.cwd,
        sandbox: agentSandbox,
        approvalPolicy: agentApprovalPolicy,
        serviceName: PLATFORM_TOOL_SERVER_NAME,
        developerInstructions: request.systemInstructions || '',
        config: { mcp_servers: {}, features: restrictedAgentFeatures(provider) },
      }, 90_000);
      const threadId = startedThread.thread?.id;
      if (!threadId) throw new Error('无法创建 Orca Codex 隔离会话。');

      const startedTurn = await sendRequest('turn/start', {
        threadId,
        input: [{ type: 'text', text: request.prompt }],
        cwd: request.cwd,
        approvalPolicy: agentApprovalPolicy,
        sandboxPolicy: agentSandboxPolicy,
        model: request.model,
        ...(effort ? { effort } : {}),
      }, 60_000);
      if (startedTurn.turn?.id) {
        request.onEvent?.({ type: 'turn.started', turnId: startedTurn.turn.id });
      }

      const outcome = await turnDone;
      return {
        status: outcome.status,
        text: finalText.trim(),
        error: outcome.error,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        status: 'failed',
        text: finalText.trim(),
        error: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startedAt,
      };
    } finally {
      clearTimeout(hardTimeout);
      cleanup();
    }
  },
};
