import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ExperimentGraph, ExperimentNode } from '../shared/experiment';
import type { Project } from '../shared/domain';
import {
  buildPlanScopeGroups,
  buildProposalScopeGroups,
  matchesPlanScope,
  PROPOSAL_SCOPE_PREFIX,
  resolveStepDisplayNumber,
  summarizeExperimentSteps,
} from '../src/ExperimentDualViews';
import { executionTurnCanvas, filterTurnCanvas } from '../src/experiment-turns';

const rootDir = path.resolve(import.meta.dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function extractCssRuleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, 'm'));
  assert.ok(match, `Expected CSS rule block for selector "${selector}"`);
  return match[1];
}

// ---------------------------------------------------------------------------
// 1. Canvas horizontal overflow / white-strip & O(1) dropdown guard (Image 1)
// ---------------------------------------------------------------------------
{
  const dualCss = readRepoFile('src/experiment-dual-views.css');
  const workbenchCss = readRepoFile('src/experiment-workbench.css');
  const dualViewsTsx = readRepoFile('src/ExperimentDualViews.tsx');
  const workbenchTsx = readRepoFile('src/ExperimentWorkbench.tsx');

  const switcherBlock = extractCssRuleBlock(dualCss, '.lab-turn-plan-switcher');
  assert.ok(!/flex:\s*none\s*;/i.test(switcherBlock), '.lab-turn-plan-switcher must not use flex: none (causes horizontal viewport overflow)');
  assert.ok(/min-width:\s*0\s*;/i.test(switcherBlock), '.lab-turn-plan-switcher must set min-width: 0');
  assert.ok(/overflow-x:\s*auto\s*;/i.test(switcherBlock), '.lab-turn-plan-switcher must allow horizontal scrolling (overflow-x: auto)');

  const dropdownBlock = extractCssRuleBlock(dualCss, '.lab-scope-dropdown');
  assert.ok(/min-width:\s*0\s*;/i.test(dropdownBlock), '.lab-scope-dropdown must set min-width: 0');
  assert.ok(/max-width:\s*/i.test(dropdownBlock), '.lab-scope-dropdown must constrain max-width to keep O(1) toolbar footprint');

  const dropdownMenuBlock = extractCssRuleBlock(dualCss, '.lab-scope-dropdown-menu');
  assert.ok(/position:\s*fixed\s*;/i.test(dropdownMenuBlock), '.lab-scope-dropdown-menu must use position: fixed (portaled outside overflow: hidden ancestors)');

  assert.ok(/export\s+function\s+RouteScopeDropdown\b/.test(dualViewsTsx), 'ExperimentDualViews.tsx must export RouteScopeDropdown');
  assert.ok(/createPortal\s*\(/.test(dualViewsTsx), 'RouteScopeDropdown must portal its menu to document.body to avoid ancestor overflow clipping');
  assert.ok(/<RouteScopeDropdown\b/.test(workbenchTsx), 'ExperimentWorkbench.tsx must render RouteScopeDropdown in the canvas toolbar');
  assert.ok(!/className="lab-turn-plan-switcher"/.test(workbenchTsx), 'ExperimentWorkbench.tsx must replace the clipping horizontal lab-turn-plan-switcher strip');

  const workbenchBlock = extractCssRuleBlock(workbenchCss, '.experiment-workbench');
  assert.ok(/min-width:\s*0\s*;/i.test(workbenchBlock), '.experiment-workbench must set min-width: 0');
  assert.ok(/overflow:\s*hidden\s*;/i.test(workbenchBlock), '.experiment-workbench must clip overflow to prevent right-edge white strip');

  const navBlock = extractCssRuleBlock(workbenchCss, '.lab-plan-navigation');
  assert.ok(/min-width:\s*0\s*;/i.test(navBlock), '.lab-plan-navigation must set min-width: 0');
  assert.ok(/overflow:\s*hidden\s*;/i.test(navBlock), '.lab-plan-navigation must set overflow: hidden');

  const tabBlock = extractCssRuleBlock(workbenchCss, '.iua-experiment-tab');
  assert.ok(/min-width:\s*0\s*;/i.test(tabBlock), '.iua-experiment-tab must set min-width: 0');
  assert.ok(/overflow:\s*hidden\s*;/i.test(tabBlock), '.iua-experiment-tab must set overflow: hidden');

  console.log('✓ Guard 1 passed: canvas toolbar uses O(1) portaled RouteScopeDropdown & cannot overflow horizontally');
}

// ---------------------------------------------------------------------------
// 2. Landing Hero "开始创作" button non-navigation contract (Image 2)
// ---------------------------------------------------------------------------
{
  const heroTsx = readRepoFile('src/LandingPromptHero.tsx');
  const startBtnMatch = heroTsx.match(/<button[\s\S]*?data-ui-target="landing-start-creating"[\s\S]*?<\/button>/);
  assert.ok(startBtnMatch, 'Expected landing-start-creating button in LandingPromptHero.tsx');
  const startBtnTag = startBtnMatch[0];
  assert.ok(!/onOpenSpark\s*\(/.test(startBtnTag), 'Clicking 开始创作 must NOT invoke onOpenSpark()');
  assert.ok(!/onEnter\s*\(/.test(startBtnTag), 'Clicking 开始创作 must NOT invoke onEnter()');
  assert.ok(/(?:openMindmap|triggerBranchNudge)\s*\(/.test(startBtnTag), 'Clicking 开始创作 should keep/open and nudge toward the right-hand branch selector');
  assert.ok(!/RUN\s*↵/.test(startBtnTag), '开始创作 button must not show misleading RUN ↵ badge');
  assert.ok(/aria-haspopup="menu"/.test(startBtnTag), '开始创作 button should declare aria-haspopup="menu"');

  const branchSectionMatch = heroTsx.match(/className="lp-mm-nodes"[\s\S]*?<\/div>/);
  assert.ok(branchSectionMatch, 'Expected .lp-mm-nodes branch entrance container');
  assert.ok(/onEnter\s*\(\)/.test(branchSectionMatch[0]), 'Right-hand branch must wire 进入 Lab -> onEnter()');
  assert.ok(/onOpenSpark\s*\(\)/.test(branchSectionMatch[0]), 'Right-hand branch must wire Spark -> onOpenSpark()');

  console.log('✓ Guard 2 passed: Landing 开始创作 button never navigates directly; only right-hand branches enter');
}

// ---------------------------------------------------------------------------
// 3 & 4. Multi-proposal scoping, no duplicate 全部路线 chip, sequential numbering (Image 3)
// ---------------------------------------------------------------------------
{
  const makeStep = (id: string, title: string, planId: string, y: number): ExperimentNode => ({
    id,
    planId,
    kind: 'step',
    title,
    description: '',
    prompt: `prompt for ${title}`,
    content: '',
    method: 'gpt-image-2.6-flare',
    status: 'completed',
    inputs: [],
    position: { x: 0, y },
    revision: 1,
    inputRevisions: {},
    methods: [
      {
        id: `m-${id}`,
        title: 'gpt-image-2.6-flare',
        description: '',
        prompt: `prompt for ${title}`,
        inputs: [],
        referenceIds: [],
        model: 'gpt-image-2.6-flare',
        parameters: { tool: 'generate_image' },
      },
    ],
    activeMethodId: `m-${id}`,
  });

  const graph: ExperimentGraph = {
    version: 1,
    title: '多轮提案路线测试',
    revision: 10,
    updatedAt: '2026-12-17T00:00:00.000Z',
    activeProposalId: 'prop-2',
    proposals: [
      {
        id: 'prop-1',
        createdAt: '2026-12-17T00:00:00.000Z',
        brief: { goal: '第一轮', originalPrompt: '生成动漫图', assumptions: [], constraints: [] },
        policy: { enabled: true, level: 1, decision: 'choose', maxRoutes: 4 },
        families: [],
        routes: [],
        selectedRouteIds: ['r1', 'r2', 'r3', 'r4'],
      },
      {
        id: 'prop-2',
        createdAt: '2026-12-17T00:05:00.000Z',
        brief: { goal: '第二轮', originalPrompt: '精修延展', assumptions: [], constraints: [] },
        policy: { enabled: true, level: 1, decision: 'choose', maxRoutes: 4 },
        families: [],
        routes: [],
        selectedRouteIds: ['r5', 'r6', 'r7'],
      },
    ],
    plans: [
      { id: 'plan-1', title: '路线 1', goal: '', proposalId: 'prop-1', routeId: 'r1', goalId: 'prop-1' },
      { id: 'plan-2', title: '路线 2', goal: '', proposalId: 'prop-1', routeId: 'r2', goalId: 'prop-1' },
      { id: 'plan-3', title: '路线 3', goal: '', proposalId: 'prop-1', routeId: 'r3', goalId: 'prop-1' },
      { id: 'plan-4', title: '路线 4', goal: '', proposalId: 'prop-1', routeId: 'r4', goalId: 'prop-1' },
      { id: 'plan-5', title: '路线 5', goal: '', proposalId: 'prop-2', routeId: 'r5', goalId: 'prop-2' },
      { id: 'plan-6', title: '路线 6', goal: '', proposalId: 'prop-2', routeId: 'r6', goalId: 'prop-2' },
      { id: 'plan-7', title: '路线 7', goal: '', proposalId: 'prop-2', routeId: 'r7', goalId: 'prop-2' },
    ],
    nodes: [
      makeStep('s1', '步骤 1', 'plan-1', 0),
      makeStep('s2', '步骤 2', 'plan-2', 100),
      makeStep('s3', '步骤 3', 'plan-3', 200),
      makeStep('s4', '步骤 4', 'plan-4', 300),
      makeStep('s5', '步骤 5', 'plan-5', 400),
      makeStep('s6', '步骤 6', 'plan-6', 500),
      makeStep('s7', '步骤 7', 'plan-7', 600),
    ],
    runs: [],
    templates: [],
  };

  const summaries = summarizeExperimentSteps(graph, [], false);
  const planGroups = buildPlanScopeGroups(graph, summaries);
  const proposalGroups = buildProposalScopeGroups(planGroups);

  // Guard 3a: Multi-proposal breakdown accurately exposes 4 + 3 = 7
  assert.equal(proposalGroups.length, 2, 'Expected 2 proposal scope groups');
  assert.deepEqual(
    proposalGroups.map(p => ({ idx: p.proposalIndex, total: p.totalCount, plans: p.planCount })),
    [
      { idx: 1, total: 4, plans: 4 },
      { idx: 2, total: 3, plans: 3 },
    ],
  );

  // Guard 3b: Proposal scoping filters both summaries and turn canvas cleanly
  const prop2Scope = `${PROPOSAL_SCOPE_PREFIX}prop-2`;
  const prop2Summaries = summaries.filter(item => matchesPlanScope(item, prop2Scope));
  assert.equal(prop2Summaries.length, 3, 'Scoping to Proposal 2 must show exactly 3 routes');

  const dummyProject = {
    id: 'proj-test',
    title: 'Test',
    assets: [],
    generatedVideos: [],
    market: { aspectRatio: '16:9' },
  } as unknown as Project;
  const turnCanvas = executionTurnCanvas(graph, dummyProject, []);
  const craftMap = new Map(summaries.map(item => [item.step.id, item.craftKind]));
  const filteredProp2 = filterTurnCanvas(turnCanvas, null, craftMap, prop2Scope);
  assert.equal(filteredProp2.turns.length, 3, 'filterTurnCanvas with proposal:prop-2 must return 3 turns');

  // Guard 3c: No duplicate "全部路线" chip inside .lab-plan-scope-bar
  const dualViewsTsx = readRepoFile('src/ExperimentDualViews.tsx');
  const scopeBarMatch = dualViewsTsx.match(/className="lab-plan-scope-bar"[\s\S]*?<\/div>/);
  assert.ok(scopeBarMatch, 'Expected .lab-plan-scope-bar in ExperimentDualViews.tsx');
  assert.ok(
    !scopeBarMatch[0].includes('全部路线'),
    '.lab-plan-scope-bar must not duplicate the "全部路线" button already rendered in .lab-dual-tree-head',
  );

  // Guard 4: Single-step plans must use global sequential numbers 01..07 (never all 01)
  const displayedSingleStepNumbers = planGroups.flatMap(group =>
    group.steps.map(step => resolveStepDisplayNumber(step, group.totalCount)),
  );
  assert.deepEqual(
    displayedSingleStepNumbers,
    ['01', '02', '03', '04', '05', '06', '07'],
    'Single-step routes must display sequential global numbers 01..07 instead of all 01',
  );

  // Multi-step plans still number 01..0N within their plan
  const multiStepNumbers = [0, 1, 2].map(planStepIndex =>
    resolveStepDisplayNumber({ index: planStepIndex + 4, planStepIndex }, 3),
  );
  assert.deepEqual(multiStepNumbers, ['01', '02', '03'], 'Multi-step plans must keep per-plan numbering 01..0N');

  console.log('✓ Guard 3 & 4 passed: multi-proposal scoping (4+3=7), no duplicate 全部路线 pill, sequential 01..07 numbering');
}

console.log('\nAll UI regression guards passed.');
