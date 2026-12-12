import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectRoot } from '../runtime-root';
import { agentMcpApprovalMode } from '../agent-provider';
import { PLATFORM_TOOL_SERVER_NAME } from '../../shared/agent-tools';

const projectRoot = resolveProjectRoot(import.meta.url);

export interface OrcaPlatformMcpConfig {
  serverName: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  default_tools_approval_mode: string;
  startup_timeout_sec: number;
  tool_timeout_sec: number;
  required: boolean;
}

export function resolveMcpLaunchArgs(): string[] {
  const compiled = path.join(projectRoot, 'server', '.dist', 'creative-agent-mcp.mjs');
  if (fs.existsSync(compiled)) {
    if (process.env.NODE_ENV === 'production') return [compiled];
    try {
      const compiledMtime = fs.statSync(compiled).mtimeMs;
      const sourceMtime = Math.max(
        fs.statSync(path.join(projectRoot, 'server', 'creative-agent-mcp.ts')).mtimeMs,
        fs.statSync(path.join(projectRoot, 'server', 'creative-agent-tools.ts')).mtimeMs,
      );
      if (compiledMtime >= sourceMtime) return [compiled];
    } catch {
      return [compiled];
    }
  }
  return ['--import', import.meta.resolve('tsx'), path.join(projectRoot, 'server', 'creative-agent-mcp.ts')];
}

/**
 * Builds the shared `platform_tools` MCP server configuration so Codex app-server
 * and any future peer Harness adapter (Claude SDK, Antigravity SDK, DeepSeek)
 * share the exact same platform toolset and scoped project capability token.
 */
export function buildPlatformMcpConfig(projectId: string, internalToken: string): OrcaPlatformMcpConfig {
  return {
    serverName: PLATFORM_TOOL_SERVER_NAME,
    command: process.execPath,
    args: resolveMcpLaunchArgs(),
    env: {
      SOP_AGENT_PROJECT_ID: projectId,
      SOP_AGENT_INTERNAL_TOKEN: internalToken,
      SOP_AGENT_INTERNAL_URL: `http://127.0.0.1:${process.env.SOP_PORT || '4317'}`,
    },
    default_tools_approval_mode: agentMcpApprovalMode,
    startup_timeout_sec: 45,
    tool_timeout_sec: 650,
    required: false,
  };
}
