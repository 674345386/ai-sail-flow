import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInviteGate } from '../server/invite-gate';
import { readIntelligentUIConfig } from '../server/intelligent-ui-config';
import { agentInstructionsFor } from '../server/creative-agent-instructions';
import { a2uiManual } from '../server/prompts/a2ui';
import { a2uiActionText, readA2uiMessages } from '../shared/a2ui';
import { createA2uiProcessor, isA2uiAction } from '../shared/a2ui-processor';
import { parseAgentAnswer } from '../shared/agent-answer';
import { isAgentPresentation, INTELLIGENT_UI_SCHEMES, turnUIEngine } from '../shared/agent-presentation';
import { demoProject } from '../shared/demo';
import { collectAgentArtifacts } from '../src/intelligent-ui/AgentArtifacts';
import { AgentConversationText } from '../src/intelligent-ui/AgentConversationText';

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'sop-a2ui-'));
const app = express();
app.use(express.json());
createInviteGate({ dataDir, env: { SOP_INVITE_ADMIN_TOKEN: 'test-admin', SOP_INVITE_REQUIRED: 'true' } }).registerRoutes(app);
const server = app.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  const config = (body?: object, admin = true) => fetch(`http://127.0.0.1:${address.port}/api/invite/admin/config`, {
    method: body ? 'PATCH' : 'GET', body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Invite-Admin-Token': admin ? 'test-admin' : '' },
  });
  const select = { intelligentUIEngine: 'a2ui' };
  assert.equal((await config(undefined, false)).status, 403);
  assert.equal((await config(select, false)).status, 403);
  assert.equal((await config({ intelligentUIEngine: 'other' })).status, 400);
  assert.equal((await config({ ...select, enabled: false })).status, 400);
  assert.equal((await (await config()).json()).intelligentUI.engine, 'openui');
  for (const { id } of INTELLIGENT_UI_SCHEMES) {
    const choice = { intelligentUIEngine: id };
    assert.equal((await config(choice, false)).status, 403);
    assert.equal((await config(choice)).status, 200);
    assert.equal(readIntelligentUIConfig(dataDir).engine, id);
    assert.equal((await (await config()).json()).intelligentUI.engine, id);
  }
  const saved = readIntelligentUIConfig(dataDir);
  assert.equal(saved.engine, INTELLIGENT_UI_SCHEMES.at(-1)!.id);
  assert(saved.updatedAt);
  assert.equal((await (await config()).json()).inviteGate.enabled, true);
  await config({ enabled: false });
  assert.deepEqual((await (await config()).json()).intelligentUI, saved);
  assert.equal((await config({ intelligentUIEngine: 'openui' })).status, 200);
  assert.equal(readIntelligentUIConfig(dataDir).engine, 'openui');
} finally {
  server.close();
  await rm(dataDir, { recursive: true, force: true });
}

assert.equal(isAgentPresentation('a2ui'), false);
assert.equal(isAgentPresentation('shadcn'), false);
assert.equal(isAgentPresentation('assistant-ui'), false);
for (const { id } of INTELLIGENT_UI_SCHEMES) {
  assert.equal(turnUIEngine('auto', id), id);
  assert.equal(turnUIEngine('openui', id), id);
  assert.equal(turnUIEngine('text', id), 'openui');
  assert.equal(turnUIEngine('html', id), 'openui');
  assert.equal(turnUIEngine('auto', id, true), 'openui');
}
const openSource = 'root = Text("温度")';
assert.equal(parseAgentAnswer(openSource, 'auto', 'shadcn').panels[0].format, 'shadcn');
assert.equal(parseAgentAnswer(openSource, 'auto').panels[0].format, 'openui');
assert.equal(parseAgentAnswer('```openui-lang\n' + openSource, 'auto', 'shadcn').panels[0].complete, false);
assert.equal(parseAgentAnswer(openSource, 'auto', 'a2ui').panels.length, 0);
assert.equal(parseAgentAnswer(openSource, 'text', 'shadcn').panels.length, 0);
const createdAt = new Date().toISOString();
const sameSource = collectAgentArtifacts(demoProject('schemes'), [
  { id: 'before', createdAt, role: 'assistant', text: openSource, uiEngine: 'openui' },
  { id: 'middle', createdAt, role: 'assistant', text: openSource, uiEngine: 'assistant-ui' },
], { id: 'after', createdAt, format: 'shadcn', source: openSource, title: '新面板' });
assert.deepEqual(sameSource.filter(item => item.kind === 'ui').map(item => item.format).sort(), ['assistant-ui', 'openui', 'shadcn']);
for (const mode of ['qa', 'workspace', 'creative'] as const) {
  for (const presentation of ['auto', 'openui', 'text', 'html'] as const) {
    const old = agentInstructionsFor(3, presentation, false, false, mode);
    const next = agentInstructionsFor(3, presentation, false, false, mode, { uiEngine: 'a2ui' });
    const shadcn = agentInstructionsFor(3, presentation, false, false, mode, { uiEngine: 'shadcn' });
    assert.equal(shadcn.instructionsVersion, old.instructionsVersion);
    assert.equal(shadcn.developerInstructions, old.developerInstructions);
    const enabled = presentation === 'auto' || presentation === 'openui';
    assert.equal(next.instructionsVersion !== old.instructionsVersion, enabled);
    assert.equal(next.developerInstructions.includes('<a2ui_manual>'), enabled);
    assert(!next.developerInstructions.includes('<ui_component_manual>'));
    assert.equal(next.openUiTier, 'none');
  }
}
const coding = (uiEngine: 'openui' | 'a2ui') => agentInstructionsFor(3, 'auto', false, false, 'workspace', { isCodingTask: true, uiEngine });
assert.equal(coding('a2ui').instructionsVersion, coding('openui').instructionsVersion);

const example = a2uiManual.match(/```a2ui\n([\s\S]+?)\n```/)![1];
const text = '可以调整旅行天数。\n```a2ui\n' + example + '\n```';
const parsed = parseAgentAnswer(text, 'auto', 'a2ui');
assert.equal(parsed.conversation, '可以调整旅行天数。');
assert.deepEqual(parsed.panels, [{ format: 'a2ui', source: example, complete: true }]);
assert.equal(parseAgentAnswer(text.slice(0, -15), 'auto', 'a2ui').panels[0].complete, false);
assert.equal(parseAgentAnswer(text, 'text', 'a2ui').panels.length, 0);
assert.equal(parseAgentAnswer(text, 'auto').panels.length, 0, 'legacy examples must remain code');
assert.equal(parseAgentAnswer('~~~~md\n' + text + '\n~~~~', 'auto', 'a2ui').panels.length, 0);
assert.equal(parseAgentAnswer(text + '\n```html\n<html></html>\n```', 'auto', 'a2ui').panels[1].format, 'html');
const message = { id: 'answer', role: 'assistant', uiEngine: 'a2ui', text, createdAt: new Date().toISOString() } as const;
const markup = renderToStaticMarkup(createElement(AgentConversationText, { message, onOpenUI() {} }));
assert(markup.includes('查看组件界面') && !markup.includes('createSurface'));
const artifacts = collectAgentArtifacts(demoProject('a2ui'), [message], {
  id: 'published', format: 'a2ui', title: '中间结果', source: JSON.stringify(readA2uiMessages(example)), createdAt: message.createdAt,
});
assert.deepEqual(artifacts.filter(item => item.kind === 'ui').map(item => [item.format, item.title]),
  [['a2ui', '安排行程'], ['a2ui', '中间结果']]);
const messages = readA2uiMessages(example);
const processor = createA2uiProcessor(JSON.stringify([...messages, {
  version: '1.0', updateDataModel: { surfaceId: 'plan', path: '/days', value: 7 },
}]));
assert.equal(processor.getSurface('plan')?.dataModel.get('/days'), 7);
processor.dispose();
for (const invalid of ['{', example.replace('"root"', '"other"'), example.replace('"Slider"', '"Script"'),
  example.replace('"event":', '"functionCall":'), example.replace('https://a2ui.org', 'https://example.org'),
  example.replace('"dataModel":', '"sendDataModel":true,"dataModel":')]) {
  assert.throws(() => createA2uiProcessor(invalid));
}
const event = { version: '1.0', action: { name: 'plan_trip', sourceComponentId: 'apply', surfaceId: 'plan',
  timestamp: new Date().toISOString(), userMessage: '按所选天数安排行程', context: { 旅行天数: 7 } } } as const;
assert(isA2uiAction(event));
assert.equal(a2uiActionText(event), '按所选天数安排行程\n旅行天数 7');
assert(!isA2uiAction({ ...event, tool: 'generate_image' }));
assert(!isA2uiAction({ ...event, action: { ...event.action, userMessage: 'x'.repeat(6000) } }));
console.log('A2UI checks passed: admin access and persistence, prompt selection, history, official v1 processor, actions and invalid input.');
