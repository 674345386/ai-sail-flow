import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AGENT_ADAPTATIONS, DEFAULT_AGENT_ADAPTATION, normalizeAgentAdaptation } from '../shared/agent-adaptation';
import { parseAgentAnswer } from '../shared/agent-answer';
import { agentInstructionsFor } from '../server/creative-agent-instructions';
import { saveIntelligentUIConfig } from '../server/intelligent-ui-config';
import { a2uiManual } from '../server/prompts/a2ui';
import { AGENT_PRESENTATIONS, normalizeAgentPresentation } from '../shared/agent-presentation';

// Exercise the real app-server bridge with a local protocol fixture. No model,
// credentials, generation tools or existing creative data are used.
const temp = await mkdtemp(path.join(os.tmpdir(), 'sop-agent-adaptation-'));
const requests = path.join(temp, 'requests.jsonl');
const fixture = path.join(temp, 'codex-fixture');
const reply = '结果\n\n```openui\nroot = Text("结果")\n```';
const a2uiReply = a2uiManual.match(/```a2ui\n[\s\S]+?\n```/)![0];
await writeFile(fixture, `#!${process.execPath}
const fs = require('node:fs');
const readline = require('node:readline');
let thread = 0, turn = 0;
readline.createInterface({ input: process.stdin }).on('line', line => {
  const request = JSON.parse(line);
  if (!request.id) return;
  fs.appendFileSync(process.env.SOP_AGENT_CHECK_REQUESTS, line + '\\n');
  let result = {};
  if (request.method === 'model/list') result = { data: [{ model: 'gpt-6.1-terra', supportedReasoningEfforts: [{ reasoningEffort: 'high' }] }] };
  if (request.method === 'thread/start') result = { thread: { id: 'thread-' + ++thread } };
  if (request.method === 'turn/start') result = { turn: { id: 'turn-' + ++turn } };
  process.stdout.write(JSON.stringify({ id: request.id, result }) + '\\n');
  if (request.method === 'turn/start') setTimeout(() => {
    const turnId = result.turn.id;
    const itemId = turnId + '-answer';
    const text = request.params.input[0].text.includes('A2UI 1.0') ? ${JSON.stringify(a2uiReply)} : ${JSON.stringify(reply)};
    const notify = (method, params) => process.stdout.write(JSON.stringify({ method, params: { threadId: request.params.threadId, turnId, ...params } }) + '\\n');
    notify('item/agentMessage/delta', { itemId, delta: text });
    notify('item/completed', { item: { id: itemId, type: 'agentMessage', text } });
    notify('turn/completed', { turn: { id: turnId, status: 'completed' } });
  }, 20);
});
`, { mode: 0o700 });
process.env.SOP_DATA_DIR = temp;
process.env.SOP_AGENT_CODEX_HOME = path.join(temp, 'codex-home');
process.env.SOP_AGENT_CODEX_BIN = fixture;
process.env.SOP_AGENT_CHECK_REQUESTS = requests;
process.env.SOP_AGENT_PROVIDER = 'codex';
process.env.SOP_AGENT_MODEL = 'gpt-6.1-terra';

try {
  const { getAgentState, setAgentAdaptation, setAgentPresentation, startAgentTurn, showAgentIntelligentUI } = await import('../server/creative-agent');
  const id = 'adaptation-check';
  const otherId = 'other-creative';
  const state = getAgentState(id);
  const waitForReply = async () => {
    const deadline = Date.now() + 2000;
    while (state.status === 'running' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(state.status, 'idle');
  };
  assert.equal(state.adaptation, DEFAULT_AGENT_ADAPTATION);
  assert.equal(state.presentation, 'auto');
  assert.equal(normalizeAgentPresentation('invalid'), 'auto');
  assert.throws(() => setAgentPresentation(id, 'invalid' as never));
  assert.equal(normalizeAgentAdaptation('3'), DEFAULT_AGENT_ADAPTATION);
  assert.equal(normalizeAgentAdaptation(7), DEFAULT_AGENT_ADAPTATION);
  assert.throws(() => setAgentAdaptation(id, 4 as never));
  const versions = new Set<string>();
  let previousThread: string | undefined;
  const variants = AGENT_ADAPTATIONS.flatMap(adaptation => AGENT_PRESENTATIONS.map(presentation => ({ adaptation, presentation })));
  const expectedInstructions: string[] = [];
  for (const { adaptation: option, presentation } of variants) {
    const profile = agentInstructionsFor(option.value, presentation.value, false, false, 'qa');
    versions.add(profile.instructionsVersion);
    expectedInstructions.push(profile.developerInstructions);
    if (option.value === 0) {
      assert(!profile.developerInstructions.includes('Keep conversational replies concise'));
      assert(!profile.developerInstructions.includes('Match the depth'));
    }
    assert.equal(profile.developerInstructions.includes('<ui_component_manual>'), presentation.value === 'auto' || presentation.value === 'openui');
    setAgentAdaptation(id, option.value);
    setAgentPresentation(id, presentation.value);
    assert.equal(state.adaptation, option.value, 'presentation must not change adaptation');
    assert.equal(getAgentState(otherId).adaptation, DEFAULT_AGENT_ADAPTATION, 'creative preferences must remain isolated');
    assert.equal(getAgentState(otherId).presentation, 'auto');
    const saved = JSON.parse(await readFile(path.join(temp, 'agent-sessions', `${id}.json`), 'utf8'));
    assert.equal(saved.adaptation, option.value);
    assert.equal(saved.presentation, presentation.value);
    await startAgentTurn(id, `Question at level ${option.value}, presentation ${presentation.value}`);
    assert.equal(state.status, 'running');
    assert.throws(() => setAgentAdaptation(id, 0), /正在执行/);
    assert.throws(() => setAgentPresentation(id, 'html'), /正在执行/);
    assert.notEqual(state.threadId, previousThread, 'changed instructions must start a new model context');
    if (previousThread) assert.equal(state.previousThreadId, previousThread);
    previousThread = state.threadId;
    await waitForReply();
  }
  assert.equal(versions.size, variants.length);
  assert.equal(state.messages.filter(message => message.role === 'user').length, variants.length)
  assert(state.messages.every(message => !message.text.includes('[本次结果呈现：')), 'saved user text must remain unchanged');
  const replies = state.messages.filter(message => message.role === 'assistant');
  assert.deepEqual(replies.map(message => message.presentation), variants.map(({ presentation }) => presentation.value));
  assert.deepEqual(replies.map(message => parseAgentAnswer(message.text, message.presentation).panels.length),
    variants.map(({ presentation }) => presentation.value === 'text' ? 0 : 1));
  const calls = (await readFile(requests, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const starts = calls.filter(call => call.method === 'thread/start');
  const turns = calls.filter(call => call.method === 'turn/start');
  assert.equal(starts.length, variants.length);
  assert.equal(turns.length, variants.length);
  for (const [index, call] of starts.entries()) {
    assert(call.params.developerInstructions === expectedInstructions[index], `turn ${index + 1} must use the selected QA instructions`);
  }
  for (const [index, call] of turns.entries()) {
    assert.equal(call.params.model, 'gpt-6.1-terra'); assert.equal(call.params.effort, 'high');
    assert(call.params.input[0].text.includes(`[本次结果呈现：${variants[index].presentation.label}]`));
  }
  assert(turns[1].params.input[0].text.includes('Question at level 0'), 'context must carry over when switching');
  setAgentPresentation(id, 'auto');
  saveIntelligentUIConfig(temp, 'a2ui');
  await startAgentTurn(id, 'Plan a trip');
  const a2uiThread = state.threadId;
  saveIntelligentUIConfig(temp, 'openui');
  assert.throws(() => showAgentIntelligentUI(id, '无效', 'root = Text("wrong")'), /A2UI/);
  showAgentIntelligentUI(id, '计划', parseAgentAnswer(a2uiReply, 'auto', 'a2ui').panels[0].source);
  assert.equal(state.intelligentPanel?.format, 'a2ui', 'an in-flight tool call keeps the original protocol');
  await waitForReply();
  const savedReply = state.messages.at(-1)!;
  assert.equal(savedReply.uiEngine, 'a2ui');
  assert.equal(parseAgentAnswer(savedReply.text, savedReply.presentation, savedReply.uiEngine).panels[0].format, 'a2ui');
  await startAgentTurn(id, 'Plan another trip');
  assert.notEqual(state.threadId, a2uiThread);
  assert.equal(state.previousThreadId, a2uiThread);
  assert.equal(state.instructionsVersion, agentInstructionsFor(state.adaptation!, 'auto', false, false, 'qa').instructionsVersion);
  await waitForReply();
  assert.equal(state.messages.at(-1)?.uiEngine, 'openui');
  for (const scheme of ['shadcn', 'assistant-ui'] as const) {
    saveIntelligentUIConfig(temp, scheme);
    await startAgentTurn(id, 'Compare two options');
    saveIntelligentUIConfig(temp, 'a2ui');
    showAgentIntelligentUI(id, '对照', 'root = Text("same example")');
    assert.equal(state.intelligentPanel?.format, scheme);
    await waitForReply();
    const persisted = JSON.parse(await readFile(path.join(temp, 'agent-sessions', `${id}.json`), 'utf8'));
    const reply = persisted.messages.at(-1);
    assert.equal(reply.uiEngine, scheme);
    assert.equal(parseAgentAnswer(reply.text, reply.presentation, reply.uiEngine).panels[0].format, scheme);
    assert.equal(persisted.intelligentPanel.format, scheme);
  }
  await startAgentTurn(id, 'Show the travel itinerary');
  await waitForReply();
  assert.equal(state.messages.at(-1)?.uiEngine, 'a2ui');
  console.log(`Agent preferences check passed: ${variants.length} combinations, text-only rendering, persistence, context switching, mid-turn engine changes, isolation and busy/invalid guards.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await rm(temp, { recursive: true, force: true });
  // The fixture's stdio stays open as a real app-server would; exit closes it.
  process.exit(process.exitCode || 0);
}
