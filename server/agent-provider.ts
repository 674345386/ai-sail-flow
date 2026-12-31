import { DEFAULT_AGENT_EFFORT, DEFAULT_AGENT_MODEL } from '../shared/agent-models';
import { accountWorkspacesEnabled, workspaceDirectory } from './workspace-storage';
import path from 'node:path';
import fs from 'node:fs';
import { ensureSystemSkills } from './system-skills';
import { resolveProjectRoot } from './runtime-root';

export type AgentProviderConfig = {
  id: string;
  custom: boolean;
  key: string;
  model: string;
  effort: string;
  baseUrl?: string;
  apiKeyEnv: string;
  catalog?: string;
};

export type CatalogModelEntry = {
  model: string;
  displayName?: string;
  provider: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
};

// Codex owns the conversation, streaming and tools. Providers only supply
// connection settings and, when needed, a model catalog for Codex.
const preferredId = process.env.SOP_AGENT_PROVIDER?.trim() || 'deepseek';
if (!/^[a-zA-Z][\w-]{0,63}$/.test(preferredId)) throw new Error('SOP_AGENT_PROVIDER 格式无效。');
// Token Plan has its own URL, key and catalog. Keep the existing SOP_AGENT_*
// settings attached to the original DeepSeek provider when both are enabled.
const id = preferredId === 'token-plan' ? 'deepseek' : preferredId;
const custom = id !== 'codex';
const deepSeekBaseUrl = 'https://api.deepseek.com';
const defaultGeminiBaseUrl = 'https://maiai.ai/v1';
const projectRoot = resolveProjectRoot(import.meta.url);
const deepSeekCatalog = path.join(projectRoot, 'server', 'providers', 'deepseek-models.json');
const geminiCatalog = path.join(projectRoot, 'server', 'providers', 'gemini-models.json');

function normalizeBaseUrl(value?: string) {
  return value?.trim().replace(/\/+$/, '') || undefined;
}

const baseUrl = normalizeBaseUrl(process.env.SOP_AGENT_BASE_URL)
  || (id === 'deepseek' ? deepSeekBaseUrl : id === 'gemini' ? normalizeBaseUrl(process.env.SOP_GEMINI_BASE_URL) || defaultGeminiBaseUrl : undefined);

const configuredProvider: AgentProviderConfig = {
  id,
  custom,
  key: custom ? `${id}@${baseUrl || ''}` : id,
  model: process.env.SOP_AGENT_MODEL?.trim() || (id === 'deepseek' ? DEFAULT_AGENT_MODEL : id === 'gemini' ? 'gemini-4-hydrogen' : 'gpt-6.1-terra'),
  effort: process.env.SOP_AGENT_EFFORT?.trim() || (id === 'gemini' ? 'medium' : DEFAULT_AGENT_EFFORT),
  baseUrl,
  apiKeyEnv: process.env.SOP_AGENT_API_KEY_ENV?.trim() || (id === 'deepseek' ? 'DEEPSEEK_API_KEY' : id === 'gemini' ? 'GEMINI_API_KEY' : 'SOP_AGENT_API_KEY'),
  catalog: process.env.SOP_AGENT_MODEL_CATALOG?.trim() || (id === 'deepseek' ? deepSeekCatalog : id === 'gemini' ? geminiCatalog : undefined),
};

const tokenPlanBaseUrl = normalizeBaseUrl(process.env.SOP_TOKEN_PLAN_BASE_URL)
  || 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1';
const tokenPlanFlashModel = 'deepseek-v4.1-flash-1214';
const tokenPlanProvider: AgentProviderConfig = {
  id: 'token-plan',
  custom: true,
  key: `token-plan@${tokenPlanBaseUrl}`,
  model: process.env.SOP_TOKEN_PLAN_MODEL?.trim() || tokenPlanFlashModel,
  effort: process.env.SOP_AGENT_EFFORT?.trim() || DEFAULT_AGENT_EFFORT,
  baseUrl: tokenPlanBaseUrl,
  apiKeyEnv: 'SOP_TOKEN_PLAN_API_KEY',
  catalog: path.join(projectRoot, 'server', 'providers', 'token-plan-models.json'),
};

export const agentProvider = preferredId === 'token-plan' ? tokenPlanProvider : configuredProvider;
const secondaryProvider = preferredId === 'token-plan' ? configuredProvider
  : preferredId === 'deepseek' ? tokenPlanProvider : undefined;

// Old sessions and open tabs may still send the previous ID for the single
// Flash menu choice. Resolve it before looking up a provider or starting a thread.
export function resolveAgentModelChoice(model: string, effort?: string) {
  if (agentProvider.id === 'token-plan' && model === 'deepseek-flash') {
    return { model: tokenPlanFlashModel, effort: effort === 'low' ? DEFAULT_AGENT_EFFORT : effort };
  }
  return { model, effort };
}

function buildGeminiProvider(): AgentProviderConfig | undefined {
  const apiKeyEnv = process.env.SOP_GEMINI_API_KEY_ENV?.trim() || 'GEMINI_API_KEY';
  if (!process.env[apiKeyEnv]?.trim()) return undefined;
  const geminiBaseUrl = normalizeBaseUrl(process.env.SOP_GEMINI_BASE_URL) || defaultGeminiBaseUrl;
  return {
    id: 'gemini',
    custom: true,
    key: `gemini@${geminiBaseUrl}`,
    model: process.env.SOP_GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
    effort: process.env.SOP_GEMINI_EFFORT?.trim() || 'medium',
    baseUrl: geminiBaseUrl,
    apiKeyEnv,
    catalog: process.env.SOP_GEMINI_MODEL_CATALOG?.trim() || geminiCatalog,
  };
}

export function availableAgentProviders(): AgentProviderConfig[] {
  const providers: AgentProviderConfig[] = [agentProvider];
  if (secondaryProvider && process.env[secondaryProvider.apiKeyEnv]?.trim()) providers.push(secondaryProvider);
  if (agentProvider.id !== 'gemini') {
    const gemini = buildGeminiProvider();
    if (gemini) providers.push(gemini);
  }
  return providers;
}

export function agentProviderForKey(key?: string): AgentProviderConfig | undefined {
  if (!key) return undefined;
  return availableAgentProviders().find(provider => provider.key === key || provider.id === key);
}

export function agentProviderForModel(model?: string): AgentProviderConfig {
  const trimmed = model?.trim();
  if (!trimmed) return agentProvider;
  const providers = availableAgentProviders();
  // A saved session can outlive its API key. Resolve its original channel even
  // when hidden from the picker, so a missing key can't cause cross-routing.
  if (secondaryProvider && !providers.includes(secondaryProvider)) providers.push(secondaryProvider);
  for (const provider of providers) {
    if (catalogModelsForProvider(provider).some(entry => entry.model === trimmed)) return provider;
  }
  if (/^gemini[-_]/i.test(trimmed)) {
    const gemini = providers.find(provider => provider.id === 'gemini');
    if (gemini) return gemini;
  }
  return agentProvider;
}

const catalogCache = new Map<string, CatalogModelEntry[]>();
export function catalogModelsForProvider(provider: AgentProviderConfig): CatalogModelEntry[] {
  if (!provider.catalog) return [];
  const cacheKey = `${provider.id}:${provider.catalog}`;
  const cached = catalogCache.get(cacheKey);
  if (cached) return cached;
  try {
    const raw = JSON.parse(fs.readFileSync(provider.catalog, 'utf8')) as {
      models?: {
        slug?: string;
        display_name?: string;
        supported_reasoning_levels?: { effort?: string; description?: string }[];
      }[];
    };
    const entries: CatalogModelEntry[] = (raw.models || [])
      .filter((item): item is { slug: string; display_name?: string; supported_reasoning_levels?: { effort?: string; description?: string }[] } => typeof item.slug === 'string' && !!item.slug.trim())
      .map(item => ({
        model: item.slug,
        displayName: item.display_name || item.slug,
        provider: provider.id,
        supportedReasoningEfforts: (item.supported_reasoning_levels || [])
          .filter((level): level is { effort: string; description?: string } => typeof level.effort === 'string' && !!level.effort.trim())
          .map(level => ({ reasoningEffort: level.effort, description: level.description })),
      }));
    catalogCache.set(cacheKey, entries);
    return entries;
  } catch {
    return [];
  }
}

const codeWorkspaceEnabled = process.env.SOP_AGENT_PROGRAMMATIC_ENABLED !== 'false';
export const agentSandbox = codeWorkspaceEnabled ? 'danger-full-access' : 'read-only';
export const agentSandboxPolicy = codeWorkspaceEnabled ? { type: 'dangerFullAccess' } : { type: 'readOnly', networkAccess: false };
// The embedded agents have no approval UI. Their first-party MCP servers enforce workspace access.
export const agentApprovalPolicy = 'never';
export const agentMcpApprovalMode = 'approve';
export const creativeAgentEnabled = process.env.SOP_AGENT_ENABLED !== 'false';

export function agentCodexHome(dataDirectory: string) {
  const serviceHome = process.env.SOP_AGENT_CODEX_HOME || path.join(dataDirectory, 'agent-codex');
  const directory = accountWorkspacesEnabled && custom ? workspaceDirectory('agent-codex') : serviceHome;
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  ensureSystemSkills(directory);
  return directory;
}

export function providerStandaloneWebSearchEnabled(provider: AgentProviderConfig = agentProvider): boolean {
  return provider.id === 'deepseek'
    && provider.baseUrl === deepSeekBaseUrl
    && process.env.SOP_AGENT_WEB_SEARCH_ENABLED?.trim() !== 'false';
}

const DISABLED_REMOTE_FEATURES = [
  'apps',
  'plugins',
  'remote_plugin',
  'plugin_discovery_prefetch',
  'tool_suggest',
] as const;

export function restrictedAgentFeatures(provider: AgentProviderConfig = agentProvider) {
  return {
    shell_tool: false,
    unified_exec: false,
    code_mode: false,
    apply_patch_freeform: false,
    skip_host_skill_discovery: true,
    apps: false,
    plugins: false,
    remote_plugin: false,
    plugin_discovery_prefetch: false,
    tool_suggest: false,
    ...(providerStandaloneWebSearchEnabled(provider) ? { standalone_web_search: true } : {}),
  };
}

export function agentProviderArgs(provider: AgentProviderConfig = agentProvider, model = provider.model, effort = provider.effort): string[] {
  const config: Record<string, string | boolean> = { model, model_reasoning_effort: effort };
  for (const feature of DISABLED_REMOTE_FEATURES) config[`features.${feature}`] = false;
  if (provider.custom) {
    if (!provider.baseUrl) throw new Error(`自定义 Agent provider (${provider.id}) 需要配置 baseUrl。`);
    if (!process.env[provider.apiKeyEnv]?.trim()) throw new Error(`请在服务端配置 ${provider.apiKeyEnv}。`);
    // Prefix avoids collisions with Codex's reserved built-in provider IDs.
    const providerId = `sop_${provider.id}`;
    Object.assign(config, {
      model_provider: providerId,
      [`model_providers.${providerId}.name`]: provider.id,
      [`model_providers.${providerId}.base_url`]: provider.baseUrl,
      [`model_providers.${providerId}.env_key`]: provider.apiKeyEnv,
      [`model_providers.${providerId}.wire_api`]: 'responses',
      [`model_providers.${providerId}.requires_openai_auth`]: false,
      [`model_providers.${providerId}.supports_websockets`]: false,
    });
    if (provider.id === 'deepseek' && provider.baseUrl === deepSeekBaseUrl) {
      const searchEnabled = providerStandaloneWebSearchEnabled(provider);
      config.web_search = searchEnabled ? 'live' : 'disabled';
      config['features.standalone_web_search'] = searchEnabled;
      config[`model_providers.${providerId}.supports_standalone_web_search`] = true;
    }
  }
  if (provider.catalog) config.model_catalog_json = provider.catalog;
  // Passed directly to spawn, never through a shell; credentials stay in env.
  if (!codeWorkspaceEnabled) {
    for (const feature of ['shell_tool', 'unified_exec', 'code_mode', 'apply_patch_freeform', 'skill_mcp_dependency_install']) config[`features.${feature}`] = false;
    config['features.skip_host_skill_discovery'] = true;
  }
  return Object.entries(config).flatMap(([key, value]) => ['-c', `${key}=${JSON.stringify(value)}`]);
}
