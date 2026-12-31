import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TOKEN_PLAN_MODELS } from '../shared/agent-models';

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'sop-flash-check-'));
Object.assign(process.env, {
  SOP_DATA_DIR: dataDir,
  SOP_REQUIRE_AUTH: 'false',
  SOP_AGENT_PROVIDER: 'token-plan',
  SOP_AGENT_MODEL: 'deepseek-flash',
  SOP_AGENT_BASE_URL: 'https://api.deepseek.com/',
  SOP_AGENT_API_KEY_ENV: 'DEEPSEEK_API_KEY',
  DEEPSEEK_API_KEY: 'official-test-only',
  SOP_TOKEN_PLAN_BASE_URL: 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/',
  SOP_TOKEN_PLAN_API_KEY: 'plan-test-only',
  GEMINI_API_KEY: 'gemini-test-only',
});
delete process.env.SOP_TOKEN_PLAN_MODEL;
delete process.env.SOP_AGENT_MODEL_CATALOG;
delete process.env.SOP_AGENT_WEB_SEARCH_ENABLED;

const {
  agentProvider, agentProviderArgs, agentProviderForKey, agentProviderForModel,
  availableAgentProviders, catalogModelsForProvider, providerStandaloneWebSearchEnabled,
} = await import('../server/agent-provider');

assert.equal(agentProvider.model, 'deepseek-v4.1-flash-1214');
assert.equal(agentProvider.key, 'token-plan@https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1');
assert.equal(agentProviderForModel('qwen4-max'), agentProvider);
assert.equal(agentProviderForModel(agentProvider.model), agentProvider);
assert.equal(agentProviderForKey(agentProvider.key), agentProvider);
assert.deepEqual(catalogModelsForProvider(agentProvider).map(m => [
  m.model, m.displayName, m.supportedReasoningEfforts?.map(level => level.reasoningEffort),
]), TOKEN_PLAN_MODELS.map(m => [m.id, m.label, m.efforts]));
assert.equal(providerStandaloneWebSearchEnabled(agentProvider), false);
const args = agentProviderArgs();
assert(args.includes('model_providers.sop_token-plan.env_key="SOP_TOKEN_PLAN_API_KEY"'));
assert(args.includes('model_providers.sop_token-plan.wire_api="responses"'));
assert(!args.some(arg => arg.includes('test-only') || arg.includes('api.deepseek.com')));

const official = agentProviderForModel('deepseek-flash');
assert.equal(official.key, 'deepseek@https://api.deepseek.com');
assert.equal(official.apiKeyEnv, 'DEEPSEEK_API_KEY');
assert.equal(providerStandaloneWebSearchEnabled(official), true);
assert.equal(agentProviderForModel('gemini-4-neon').id, 'gemini');
try {
  const { getAgentState, listAgentModels, setAgentModel } = await import('../server/creative-agent');
  const dir = path.join(dataDir, 'agent-sessions');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'legacy.json');
  const messages = [{ id: 'm1', role: 'user', text: 'Previous turn', createdAt: new Date().toISOString() }];
  await writeFile(file, JSON.stringify({
    provider: official.key, model: 'deepseek-flash', effort: 'low', status: 'failed',
    instructionsVersion: 'old', threadId: 'old-thread', messages,
  }));
  const restored = getAgentState('legacy');
  assert.equal(restored.model, agentProvider.model);
  assert.equal(restored.provider, agentProvider.key);
  assert.equal(restored.effort, 'low');
  assert.equal(restored.instructionsVersion, undefined);
  assert.equal(restored.threadId, 'old-thread');
  assert.deepEqual(restored.messages, messages);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(saved.model, agentProvider.model);
  assert.equal(saved.effort, 'low');
  const models = await listAgentModels();
  assert.deepEqual(models.filter(m => m.model.startsWith('deepseek')).map(m => m.model), [agentProvider.model]);
  assert.deepEqual(models.find(m => m.model === agentProvider.model)?.supportedReasoningEfforts?.map(e => e.reasoningEffort), ['low', 'high', 'max']);
  assert.equal(getAgentState('fresh').effort, 'high');
  assert.equal((await setAgentModel('fresh', agentProvider.model, 'low')).effort, 'low');
  await setAgentModel('legacy', 'qwen4-max', 'low');
  assert.equal(getAgentState('legacy').model, 'qwen4-max');
  const selected = await setAgentModel('legacy', 'deepseek-flash', 'max');
  assert.equal(selected.model, agentProvider.model);
  assert.equal(selected.provider, agentProvider.key);
  assert.equal(selected.effort, 'max');
} finally {
  await rm(dataDir, { recursive: true, force: true });
}
delete process.env.DEEPSEEK_API_KEY;
assert(!availableAgentProviders().includes(official));
assert.throws(() => agentProviderArgs(agentProviderForModel('deepseek-flash')), /DEEPSEEK_API_KEY/);
console.log('Token Plan routing, saved Flash sessions, catalog and credential isolation passed.');
