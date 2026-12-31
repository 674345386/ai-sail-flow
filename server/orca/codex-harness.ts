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
  resolveAgentModelChoice,
  restrictedAgentFeatures,
} from '../agent-provider';
import { PLATFORM_TOOL_SERVER_NAME } from '../../shared/agent-tools';
import type { AgentHarnessAdapter, OrcaHarnessTurnRequest, OrcaHarnessTurnResult } from './harness';

type Wire = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, any>; error?: { message?: string } };

/**
 * Prepares a dedicated CODEX_HOME per parallel Orca run so concurrent
 * `codex app-server` child processes never contend on shared SQLite locks
 * (`state_5.sqlite`, `logs_2.sqlite`, `thread-writer-locks`) with each other
 * or with the primary creative-agent process.
 */
function prepareIsolatedCodexHome(runDir: string, sharedCodexHome: string): string {
  const isolatedHome = path.join(runDir, '.codex-home');
  fs.mkdirSync(isolatedHome, { recursive: true, mode: 0o700 });
  for (const fileName of ['auth.json', 'config.toml']) {
    const src = path.join(sharedCodexHome, fileName);
    const dest = path.join(isolatedHome, fileName);
    try {
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
        fs.chmodSync(dest, 0o600);
      }
    } catch { /* Optional config file */ }
  }
  return isolatedHome;
}

/**
 * Primary Orca Harness Adapter backed by `codex app-server --stdio`.
 * Each isolated coding run gets its own thread scoped to `request.cwd`
 * (`agent-workspace/<creativeId>/runs/<runId>`), its own isolated `.codex-home`
 * (zero SQLite lock contention), and optionally mounts the shared `platform_tools`
 * MCP server so parallel engines share platform capabilities.
 */
export const codexHarnessAdapter: AgentHarnessAdapter = {
  descriptor: {
    id: 'codex',
    label: 'Codex App Server',
    available: creativeAgentEnabled,
    primary: true,
    supportsParallelRuns: true,
    description: '一期主力执行引擎：基于 codex app-server --stdio，支持多 Provider 模型目录、共享 platform_tools MCP 与隔离工作区执行。',
  },

  async runIsolatedTurn(request: OrcaHarnessTurnRequest): Promise<OrcaHarnessTurnResult> {
    const startedAt = Date.now();
    const choice = resolveAgentModelChoice(request.model, request.effort);
    const provider = agentProviderForModel(choice.model);
    const sharedCodexHome = agentCodexHome(dataDir);
    const cmd = process.env.SOP_AGENT_CODEX_BIN || 'codex';
    const extraBins = ['/opt/homebrew/bin', '/usr/local/bin'].filter(dir => fs.existsSync(dir));
    const currentPath = process.env.PATH || '';
    const mergedPath = [...new Set([...extraBins, ...currentPath.split(path.delimiter).filter(Boolean)])].join(path.delimiter);

    fs.mkdirSync(request.cwd, { recursive: true, mode: 0o700 });
    const isolatedCodexHome = prepareIsolatedCodexHome(request.cwd, sharedCodexHome);
    const env = { ...process.env, PATH: mergedPath, CODEX_HOME: isolatedCodexHome };

    const effort = choice.effort || provider.effort;
    const proc = spawn(cmd, ['app-server', '--stdio', ...agentProviderArgs(provider, choice.model, effort)], {
      cwd: request.cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let nextId = 1;
    let disposed = false;
    let finalText = '';
    const stderrLines: string[] = [];
    const pending = new Map<number, { resolve: (value: Record<string, any>) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      for (const [id, call] of pending) {
        clearTimeout(call.timer);
        call.reject(new Error('RunMatrix Codex run terminated.'));
        pending.delete(id);
      }
      if (proc.pid && process.platform !== 'win32') {
        try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* exited */ }
      } else {
        proc.kill('SIGKILL');
      }
      try {
        fs.rmSync(isolatedCodexHome, { recursive: true, force: true });
      } catch { /* ignore cleanup error */ }
    };

    const sendRequest = (method: string, params: Record<string, unknown>, timeoutMs = 120_000): Promise<Record<string, any>> => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`RunMatrix Codex ${method} 超时`));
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
        } else if (msg.method) {
          // Reject unexpected server-initiated RPC requests immediately so the child never hangs.
          try {
            proc.stdin.write(`${JSON.stringify({ id: msg.id, error: { code: -32601, message: '此操作不可用' } })}\n`);
          } catch { /* ignore */ }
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

    proc.stderr.on('data', chunk => {
      const text = String(chunk).trim();
      if (!text) return;
      stderrLines.push(text.slice(0, 300));
      if (stderrLines.length > 6) stderrLines.shift();
    });

    proc.on('error', err => resolveTurn({ status: 'failed', error: err.message }));
    proc.on('exit', () => {
      const tail = stderrLines.length ? `（${stderrLines[stderrLines.length - 1]}）` : '';
      resolveTurn({ status: 'failed', error: `Codex 子进程提前退出${tail}` });
    });

    const effectiveTimeout = Math.max(30_000, request.timeoutMs || 180_000);
    const hardTimeout = setTimeout(() => {
      const tail = stderrLines.length ? ` · ${stderrLines[stderrLines.length - 1]}` : '';
      resolveTurn({ status: 'failed', error: `RunMatrix 执行超时（${Math.round(effectiveTimeout / 1000)} 秒）${tail}` });
    }, effectiveTimeout);

    const shouldMountMcp = request.mountMcp !== false && Boolean(request.mcpServer);
    const mcpServersConfig = shouldMountMcp && request.mcpServer
      ? {
          [request.mcpServer.serverName]: {
            command: request.mcpServer.command,
            args: request.mcpServer.args,
            env: request.mcpServer.env,
            default_tools_approval_mode: request.mcpServer.default_tools_approval_mode,
            startup_timeout_sec: request.mcpServer.startup_timeout_sec,
            tool_timeout_sec: request.mcpServer.tool_timeout_sec,
            required: request.mcpServer.required,
          },
        }
      : {};

    try {
      await sendRequest('initialize', { clientInfo: { name: PLATFORM_TOOL_SERVER_NAME, title: 'RunMatrix Codex Harness', version: '0.1.0' } }, 90_000);
      proc.stdin.write(`${JSON.stringify({ method: 'initialized', params: {} })}\n`);
      const startedThread = await sendRequest('thread/start', {
        model: choice.model,
        cwd: request.cwd,
        sandbox: agentSandbox,
        approvalPolicy: agentApprovalPolicy,
        serviceName: PLATFORM_TOOL_SERVER_NAME,
        developerInstructions: request.systemInstructions || '',
        config: {
          mcp_servers: mcpServersConfig,
          features: restrictedAgentFeatures(provider),
        },
      }, 90_000);
      const threadId = startedThread.thread?.id;
      if (!threadId) throw new Error('无法创建 RunMatrix Codex 隔离会话。');

      const startedTurn = await sendRequest('turn/start', {
        threadId,
        input: [{ type: 'text', text: request.prompt }],
        cwd: request.cwd,
        approvalPolicy: agentApprovalPolicy,
        sandboxPolicy: agentSandboxPolicy,
        model: choice.model,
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
        mcpMounted: shouldMountMcp,
      };
    } catch (error) {
      return {
        status: 'failed',
        text: finalText.trim(),
        error: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startedAt,
        mcpMounted: shouldMountMcp,
      };
    } finally {
      clearTimeout(hardTimeout);
      cleanup();
    }
  },
};
