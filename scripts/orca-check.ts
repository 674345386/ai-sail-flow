import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AgentState } from '../shared/intelligent-ui';
import {
  adoptCodingRun,
  getOrcaOverview,
  publishCodingPreview,
  reportCodingRuntimeErrors,
} from '../server/orca/orchestrator';
import { evaluateCodingArtifact } from '../server/orca/judge';
import { experimentWorkspace } from '../server/experiment-runtime';

async function main() {
  const testProjectId = `orca-verify-${Date.now()}`;
  const state: AgentState = { status: 'idle', messages: [], model: 'gpt-5.4', effort: 'medium' };
  let persisted = 0;
  const persist = () => { persisted++; };

  try {
    // 1. Harness Registry horizontal extension slots
    const overview = getOrcaOverview(state);
    const ids = overview.harnesses.map(h => h.id);
    assert.deepEqual(ids, ['codex', 'claude-sdk', 'antigravity-sdk', 'deepseek-harness']);
    console.log('[PASS] Harness registry exposes codex + 3 horizontal extension slots');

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
  } finally {
    await fs.rm(experimentWorkspace(testProjectId), { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(err => {
  console.error('[FAIL] Orca verification failed:', err);
  process.exit(1);
});
