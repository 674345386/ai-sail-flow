import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AgentState } from '../shared/intelligent-ui';
import {
  adoptCodingRun,
  getOrcaOverview,
  parseProposedRoutesJson,
  publishCodingPreview,
  reportCodingRuntimeErrors,
} from '../server/orca/orchestrator';
import { evaluateCodingArtifact } from '../server/orca/judge';
import { buildPlatformMcpConfig } from '../server/orca/mcp-config';
import {
  acquireOrcaSlot,
  assertOrcaBudgetAvailable,
  estimateOrcaTurnCostUsd,
  getOrcaBudgetSnapshot,
  recordOrcaCost,
  resetOrcaBudgetForTest,
} from '../server/orca/budget';
import { parseLlmReviewJson } from '../server/orca/llm-judge';
import { experimentWorkspace } from '../server/experiment-runtime';
import { PLATFORM_TOOL_SERVER_NAME } from '../shared/agent-tools';

async function main() {
  const testProjectId = `orca-verify-${Date.now()}`;
  const state: AgentState = { status: 'idle', messages: [], model: 'gpt-5.4', effort: 'medium' };
  let persisted = 0;
  const persist = () => { persisted++; };

  try {
    // 1. Harness Registry horizontal extension slots + budget snapshot
    const overview = getOrcaOverview(testProjectId, state);
    const ids = overview.harnesses.map(h => h.id);
    assert.deepEqual(ids, ['codex', 'claude-sdk', 'antigravity-sdk', 'deepseek-harness']);
    assert.equal(overview.budget.activeProjectRuns, 0);
    assert.ok(overview.budget.maxProjectConcurrent >= 1);
    console.log('[PASS] Harness registry exposes codex + 3 horizontal extension slots & live budget snapshot');

    // 2. Objective Judge catches broken JS syntax vs passes clean HTML
    const brokenJudge = await evaluateCodingArtifact({
      html: '<!DOCTYPE html><html><body><h1>Broken</h1><script>function oops( { return 1; }</script></body></html>',
      files: [],
      tier: 'tier1-browser',
    });
    assert.equal(brokenJudge.status, 'fail');
    assert.ok(brokenJudge.score < 100);
    console.log(`[PASS] Objective Judge caught syntax error (status=${brokenJudge.status}, score=${brokenJudge.score})`);

    const cleanHtmlA = '<!DOCTYPE html><html><body><h1>Route A</h1><button id="go">Go</button><script>document.getElementById("go").addEventListener("click", () => console.log("A"));</script></body></html>';
    const cleanHtmlB = '<!DOCTYPE html><html><body><h1>Route B</h1><canvas id="c"></canvas><script>const c = document.getElementById("c"); console.log(Boolean(c));</script></body></html>';

    // 3. Per-run workspace isolation (runs/<runIdA> vs runs/<runIdB>)
    const pubA = await publishCodingPreview(testProjectId, state, {
      title: 'Route A · Minimal',
      runId: 'run-alpha',
      harness: 'codex',
      model: 'gpt-5.4',
      entryPath: 'index.html',
      html: cleanHtmlA,
      files: [{ path: 'index.html', language: 'html', content: cleanHtmlA }],
      runJudge: true,
    }, persist);
    const pubB = await publishCodingPreview(testProjectId, state, {
      title: 'Route B · Canvas',
      runId: 'run-beta',
      harness: 'codex',
      model: 'deepseek-flash',
      entryPath: 'index.html',
      html: cleanHtmlB,
      files: [{ path: 'index.html', language: 'html', content: cleanHtmlB }],
      runJudge: true,
    }, persist);

    assert.equal(pubA.judge?.status, 'pass');
    assert.equal(pubA.judge?.score, 100);
    assert.equal(pubB.judge?.status, 'pass');
    assert.equal(pubB.judge?.score, 100);

    const workspaceRoot = experimentWorkspace(testProjectId);
    const fileA = await fs.readFile(path.join(workspaceRoot, 'runs', 'run-alpha', 'index.html'), 'utf8');
    const fileB = await fs.readFile(path.join(workspaceRoot, 'runs', 'run-beta', 'index.html'), 'utf8');
    assert.ok(fileA.includes('Route A') && !fileA.includes('Route B'));
    assert.ok(fileB.includes('Route B') && !fileB.includes('Route A'));
    console.log('[PASS] Isolated run workspaces (runs/run-alpha vs runs/run-beta) have zero file collision');

    // 4. Runtime error feedback updates Judge verdict
    const updatedA = await reportCodingRuntimeErrors(testProjectId, state, 'run-alpha', [
      'TypeError: Cannot read properties of null (reading "addEventListener")',
    ], persist);
    assert.equal(updatedA.judge?.status, 'fail');
    assert.ok((updatedA.judge?.score ?? 100) < 100);
    console.log(`[PASS] Browser runtime error report downgraded run-alpha Judge to ${updatedA.judge?.score}/100`);

    // 5. Adopting winning run merges only winning files into main workspace
    const adopted = await adoptCodingRun(testProjectId, state, 'run-beta', persist);
    assert.equal(adopted.artifact.adopted, true);
    assert.equal(state.orca?.codingRuns.find(r => r.runId === 'run-alpha')?.adopted, false);
    const mainIndex = await fs.readFile(path.join(workspaceRoot, 'index.html'), 'utf8');
    assert.ok(mainIndex.includes('Route B'));
    assert.ok(persisted >= 4);
    console.log(`[PASS] Adopted run-beta cleanly merged into main workspace (${adopted.copiedFiles.join(', ')})`);

    // 6. Step 3.1: Shared platform_tools MCP config builder
    const mcpCfg = buildPlatformMcpConfig(testProjectId, 'tok-test-123');
    assert.equal(mcpCfg.serverName, PLATFORM_TOOL_SERVER_NAME);
    assert.equal(mcpCfg.env.SOP_AGENT_PROJECT_ID, testProjectId);
    assert.equal(mcpCfg.env.SOP_AGENT_INTERNAL_TOKEN, 'tok-test-123');
    assert.ok(mcpCfg.args.length >= 1);
    console.log(`[PASS] Shared platform_tools MCP config built (${mcpCfg.serverName})`);

    // 7. Step 3.1: Concurrency gate & Budget cap enforcement
    const rel1 = await acquireOrcaSlot(testProjectId);
    const rel2 = await acquireOrcaSlot(testProjectId);
    const midSnap = getOrcaBudgetSnapshot(testProjectId, 1.0);
    assert.equal(midSnap.activeProjectRuns, 2);
    rel1();
    rel2();
    assert.equal(getOrcaBudgetSnapshot(testProjectId, 1.0).activeProjectRuns, 0);

    const est = estimateOrcaTurnCostUsd('gpt-5.4', 3200, 6400);
    assert.ok(est > 0);
    recordOrcaCost(testProjectId, 0.5);
    assertOrcaBudgetAvailable(testProjectId, 1.0);
    recordOrcaCost(testProjectId, 0.6);
    assert.throws(() => assertOrcaBudgetAvailable(testProjectId, 1.0), /预算上限/);
    resetOrcaBudgetForTest(testProjectId);
    console.log(`[PASS] Concurrency semaphore & budget guardrail enforced (est=$${est})`);

    // 8. Step 3.1: LLM-as-a-Judge structured JSON parser
    const verdict = parseLlmReviewJson(
      '```json\n{"score": 88, "status": "pass", "summary": "交互流畅，布局清晰。", "strengths": ["响应式良好"], "weaknesses": ["缺少键盘快捷键"], "suggestions": ["补充空格暂停"]}\n```',
      'codex',
      'gpt-5.4',
      1234,
    );
    assert.equal(verdict.score, 88);
    assert.equal(verdict.status, 'pass');
    assert.equal(verdict.strengths[0], '响应式良好');
    assert.equal(verdict.suggestions[0], '补充空格暂停');
    console.log(`[PASS] LLM-as-a-Judge JSON parser extracted structured verdict (${verdict.score}/100)`);

    // 9. Route proposal JSON parser & fallback
    const proposed = parseProposedRoutesJson(
      '```json\n{"routes": [{"title": "Canvas 粒子雪场", "summary": "纯 Canvas 2D", "approach": "使用 Canvas 2D 实现风场与景深", "recommended": true}, {"title": "WebGL 着色器雪景", "summary": "GLSL Shader", "approach": "使用 WebGL 片元着色器实现光晕雪花", "recommended": false}]}\n```',
      '实现下雪效果',
      3,
    );
    assert.equal(proposed.length, 2);
    assert.equal(proposed[0].title, 'Canvas 粒子雪场');
    assert.equal(proposed[0].recommended, true);
    assert.equal(proposed[1].recommended, false);
    const fallback = parseProposedRoutesJson('invalid output', '实现下雪效果', 3);
    assert.equal(fallback.length, 3);
    console.log(`[PASS] Route proposal parser extracted ${proposed.length} AI routes and ${fallback.length} fallback routes`);
  } finally {
    resetOrcaBudgetForTest(testProjectId);
    await fs.rm(experimentWorkspace(testProjectId), { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(err => {
  console.error('[FAIL] Orca verification failed:', err);
  process.exit(1);
});
