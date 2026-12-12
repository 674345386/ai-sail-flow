import { AGENT_HARNESS_LABELS, type AgentHarnessId, type OrcaHarnessDescriptor } from '../../shared/orca';
import type { OrcaPlatformMcpConfig } from './mcp-config';

export type OrcaHarnessEvent =
  | { type: 'turn.started'; turnId: string }
  | { type: 'turn.completed'; turnId: string; status: 'completed' | 'failed' | 'interrupted'; error?: string }
  | { type: 'item.started'; itemId?: string; kind: 'think' | 'tool' | 'command' | 'search' | 'fetch' | 'reply'; label: string; detail?: string }
  | { type: 'item.delta'; itemId: string; delta: string }
  | { type: 'item.reasoningDelta'; itemId: string; delta: string }
  | { type: 'item.completed'; itemId?: string; text?: string };

export interface OrcaHarnessTurnRequest {
  projectId: string;
  runId: string;
  cwd: string;
  model: string;
  effort?: string;
  prompt: string;
  systemInstructions?: string;
  mountMcp?: boolean;
  mcpServer?: OrcaPlatformMcpConfig;
  timeoutMs?: number;
  onEvent?: (event: OrcaHarnessEvent) => void;
}

export interface OrcaHarnessTurnResult {
  status: 'completed' | 'failed' | 'interrupted';
  text: string;
  error?: string;
  durationMs: number;
  mcpMounted?: boolean;
}

export interface AgentHarnessAdapter {
  readonly descriptor: OrcaHarnessDescriptor;
  runIsolatedTurn(request: OrcaHarnessTurnRequest): Promise<OrcaHarnessTurnResult>;
}

const registry = new Map<AgentHarnessId, AgentHarnessAdapter>();

function createPlannedStubAdapter(
  id: Exclude<AgentHarnessId, 'codex'>,
  description: string,
): AgentHarnessAdapter {
  return {
    descriptor: {
      id,
      label: AGENT_HARNESS_LABELS[id],
      available: false,
      primary: false,
      supportsParallelRuns: true,
      description,
    },
    async runIsolatedTurn() {
      throw new Error(`${AGENT_HARNESS_LABELS[id]} 尚未配置接入；请在 server/orca/ 中注册对应的 SDK Adapter。`);
    },
  };
}

// Register horizontal extension slots so UI & Orca control plane recognize them natively.
registry.set(
  'claude-sdk',
  createPlannedStubAdapter('claude-sdk', '横向扩展槽：接入 Anthropic Claude Agent SDK，共享同一套 platform_tools MCP。'),
);
registry.set(
  'antigravity-sdk',
  createPlannedStubAdapter('antigravity-sdk', '横向扩展槽：接入 Antigravity Agent SDK（Python sidecar），共享同一套 platform_tools MCP。'),
);
registry.set(
  'deepseek-harness',
  createPlannedStubAdapter('deepseek-harness', '横向扩展槽：接入独立 DeepSeek 原生 Agent Harness，共享同一套 platform_tools MCP。'),
);

export function registerHarnessAdapter(adapter: AgentHarnessAdapter): void {
  registry.set(adapter.descriptor.id, adapter);
}

export function getHarnessAdapter(id: AgentHarnessId): AgentHarnessAdapter | undefined {
  return registry.get(id);
}

export function listHarnessDescriptors(): OrcaHarnessDescriptor[] {
  const order: AgentHarnessId[] = ['codex', 'claude-sdk', 'antigravity-sdk', 'deepseek-harness'];
  return order
    .map(id => registry.get(id)?.descriptor)
    .filter((item): item is OrcaHarnessDescriptor => Boolean(item));
}
