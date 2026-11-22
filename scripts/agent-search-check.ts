import assert from 'node:assert/strict';

Object.assign(process.env, {
  SOP_REQUIRE_AUTH: 'true',
  SOP_AGENT_PROVIDER: 'deepseek',
  SOP_AGENT_BASE_URL: 'https://api.deepseek.com/',
  SOP_AGENT_API_KEY_ENV: 'SOP_AGENT_SEARCH_CHECK_KEY',
  SOP_AGENT_SEARCH_CHECK_KEY: 'test-only',
});
delete process.env.SOP_AGENT_WEB_SEARCH_ENABLED;

const { agentProviderArgs, agentSandboxPolicy } = await import('../server/agent-provider');
const settings = agentProviderArgs();
assert(settings.includes('web_search="live"'));
assert(settings.includes('features.standalone_web_search=true'));
assert(settings.includes('model_providers.sop_deepseek.supports_standalone_web_search=true'));
assert(settings.includes('features.shell_tool=false'));
assert.deepEqual(agentSandboxPolicy, { type: 'readOnly', networkAccess: false });

process.env.SOP_AGENT_WEB_SEARCH_ENABLED = 'false';
const disabledSettings = agentProviderArgs();
assert(disabledSettings.includes('web_search="disabled"'));
assert(disabledSettings.includes('features.standalone_web_search=false'));
console.log('Agent search check passed: platform search defaults, operator toggle and hosted sandbox.');
