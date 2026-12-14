import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AGENT_ADAPTATIONS, DEFAULT_AGENT_ADAPTATION } from '../shared/agent-adaptation';
import { AGENT_PRESENTATIONS } from '../shared/agent-presentation';
import { defaultExperimentPolicy } from '../shared/experiment-planning';
import {
  agentInstructionsFor,
  isEverydayQaRequest,
  referenceVideoWorkflowFor,
  resolveInstructionRoute,
} from '../server/creative-agent-instructions';

assert.equal(DEFAULT_AGENT_ADAPTATION, 3, 'default adaptation should be 3 (创作优先)');

// 1. Adaptation and presentation combinations produce distinct instruction versions.
const versions = new Set<string>();
for (const adaptation of AGENT_ADAPTATIONS) {
  for (const presentation of AGENT_PRESENTATIONS) {
    const profile = agentInstructionsFor(adaptation.value, presentation.value);
    versions.add(profile.instructionsVersion);
    if (adaptation.value === 0) {
      assert(!profile.developerInstructions.includes('Keep conversational replies concise'));
      assert(!profile.developerInstructions.includes('Match the depth'));
    }
    assert.equal(profile.developerInstructions.includes('<ui_component_manual>'), presentation.value === 'auto' || presentation.value === 'openui');
    assert(profile.developerInstructions.includes('Only submit video generation when the user explicitly requests'));
  }
}
assert.equal(versions.size, AGENT_ADAPTATIONS.length * AGENT_PRESENTATIONS.length, 'all combinations must be distinct');

const qaVersions = new Set(AGENT_ADAPTATIONS.map(a => agentInstructionsFor(a.value, 'auto', false, false, 'qa').instructionsVersion));
assert.equal(qaVersions.size, AGENT_ADAPTATIONS.length, 'all 4 adaptations must be distinct in qa mode');

const workspaceVersions = new Set(AGENT_ADAPTATIONS.map(a => agentInstructionsFor(a.value, 'auto', false, false, 'workspace').instructionsVersion));
assert.equal(workspaceVersions.size, AGENT_ADAPTATIONS.length, 'all 4 adaptations must be distinct in workspace mode');

// 2. Generalization & adversarial routing assertions (zero special-casing).
// 2a. Informational queries with bare creative nouns MUST route to qa.
const informationalQueries = [
  '今天北京天气怎么样',
  'claude code的 inner session是什么',
  '去深圳湾的路线，怎么去',
  '游戏引擎渲染管线原理是什么',
  '视频编码 H.264 和 H.265 对比',
  '你当前有哪些创作权限、创作边界',
  'Ten days in the Pacific Northwes , 给出地图',
];
for (const query of informationalQueries) {
  assert.equal(isEverydayQaRequest(query, {}), true, `informational query should stay in qa: ${query}`);
  const r = resolveInstructionRoute({ prompt: query });
  assert.equal(r.mode, 'qa', `informational query should route to qa: ${query}`);
  assert.equal(r.includeReferenceVideo, false);
}

// 2b. General text-deliverable ideation across multiple domains MUST route to qa.
const advisoryQueries = [
  '我要生成几张 下大雪的图片，日本动漫风格的，你给出几个prompt我',
  '我要做几张太空宇宙的图片，给我几个prompt',
  '我想拍一条咖啡广告短片，给我写几个分镜脚本思路',
  '我想做个像素风独立小游戏，给几个核心玩法点子',
  '帮我写几个极简科技落地页标题文案',
  'Give me 5 creative prompt ideas for cyberpunk rain',
];
for (const query of advisoryQueries) {
  const r = resolveInstructionRoute({ prompt: query });
  assert.equal(r.mode, 'qa', `general text advisory should route to qa: ${query}`);
  assert.equal(r.includeReferenceVideo, false);
}

// 2c. Unified workspace creation without reference video MUST route to workspace (includeReferenceVideo=false).
const workspaceNoRefCases: { prompt: string; hasImageAttachments?: boolean }[] = [
  { prompt: '制作一个皮卡丘图片' },
  { prompt: '做一张圣诞帽壁纸' },
  { prompt: '生成图片： 雪花漫天飞，日系动漫风格' },
  { prompt: '让这只小猫动起来', hasImageAttachments: true },
  { prompt: '写一个雪花飘落动态展示' },
  { prompt: '制作一个 流星动效 html' },
  { prompt: 'Japanese anime film still, 深夜无人车站, 鹅毛大雪 falling densely, 蓝调黎明 lighting' },
  { prompt: 'Japanese anime street scene, a narrow old shotengai shopping arcade during a heavy snowstorm' },
  { prompt: 'First-person shooter game screenshot, comic book cel-shaded style, bold black ink' },
  { prompt: 'A single continuous 10-second take, 9:16 vertical, cinematic, no cuts.' },
  { prompt: '用第1条 prompt 帮我生成一张图' },
];
for (const testCase of workspaceNoRefCases) {
  const r = resolveInstructionRoute(testCase);
  assert.equal(r.mode, 'workspace', `creation request should route to workspace: ${testCase.prompt}`);
  assert.equal(r.includeReferenceVideo, false, `creation without ref video should keep refVideo off: ${testCase.prompt}`);
}

// 2d. Reference-video add-on & analysis-only gating.
const videoAnalysisRoute = resolveInstructionRoute({
  prompt: '请完整拆解这个参考视频，我准备用它做复刻。按平台默认流程交付本轮的分析产物。本轮只做分析。',
  hasReferenceVideo: true,
  hasVideoAttachments: true,
  referenceWorkMode: 'analysis',
});
assert.equal(videoAnalysisRoute.mode, 'workspace');
assert.equal(videoAnalysisRoute.includeReferenceVideo, true);
assert.equal(videoAnalysisRoute.videoAnalysisOnly, true);

const videoProductionRoute = resolveInstructionRoute({
  prompt: '复刻二创这个视频，把主角换成橘猫',
  hasReferenceVideo: true,
  hasVideoAttachments: true,
  referenceWorkMode: 'plan',
});
assert.equal(videoProductionRoute.mode, 'workspace');
assert.equal(videoProductionRoute.includeReferenceVideo, true);
assert.equal(videoProductionRoute.videoAnalysisOnly, false);

// 2e. Official & URL & Skill assets.
const urlRoute = resolveInstructionRoute({ prompt: '参考 https://example.com/design 做一版方案' });
assert.equal(urlRoute.mode, 'workspace');

const officialRoute = resolveInstructionRoute({ prompt: '评估这个视频', official: true });
assert.equal(officialRoute.mode, 'creative');
assert.equal(officialRoute.includeSkillAssets, true);

// 2f. Monotonic widening across turns.
const widenedFollowup = resolveInstructionRoute({
  prompt: '换个暖色光再试一次',
  priorUserTexts: ['做一张极简海报'],
  hasImageArtifacts: true,
});
assert.equal(widenedFollowup.mode, 'workspace');
assert.equal(widenedFollowup.includeReferenceVideo, false);

const widenedToRefVideo = resolveInstructionRoute({
  prompt: '把它复刻成参考视频风格',
  priorUserTexts: ['做一张极简海报'],
  hasImageArtifacts: true,
});
assert.equal(widenedToRefVideo.mode, 'workspace');
assert.equal(widenedToRefVideo.includeReferenceVideo, true);

assert.equal(referenceVideoWorkflowFor('分析这个视频的镜头节奏，只做分析'), 'analysis');
assert.equal(referenceVideoWorkflowFor('复刻二创这个视频'), 'plan');

// 3. Policy-aware trimming & structural OpenUI tiering.
const fastPolicy = defaultExperimentPolicy(0, false);
const l0Policy = defaultExperimentPolicy(0, true);
const l1Policy = defaultExperimentPolicy(1, true);
const l3Policy = defaultExperimentPolicy(3, true);

const fastWs = agentInstructionsFor(1, 'html', false, false, 'workspace', { policy: fastPolicy });
const l0Ws = agentInstructionsFor(1, 'html', false, false, 'workspace', { policy: l0Policy });
const l1Ws = agentInstructionsFor(1, 'html', false, false, 'workspace', { policy: l1Policy });
const l3Ws = agentInstructionsFor(1, 'html', false, false, 'workspace', { policy: l3Policy });

assert.equal(new Set([fastWs.instructionsVersion, l0Ws.instructionsVersion, l1Ws.instructionsVersion, l3Ws.instructionsVersion]).size, 4);
assert(fastWs.developerInstructions.includes('Fast mode is active'));
assert(!fastWs.developerInstructions.includes('Level 3 (深度 / 前沿研究)'));
assert(l0Ws.developerInstructions.includes('Level 0 (轻度 / 快速探索)'));
assert(l1Ws.developerInstructions.includes('Level 1 (标准 / 对比探索)'));
assert(l3Ws.developerInstructions.includes('Level 3 (深度 / 前沿研究)'));

const wsAutoFast = agentInstructionsFor(1, 'auto', false, false, 'workspace', { policy: fastPolicy });
const wsAutoL1 = agentInstructionsFor(1, 'auto', false, false, 'workspace', { policy: l1Policy });
const wsRefAutoL1 = agentInstructionsFor(1, 'auto', false, true, 'workspace', { policy: l1Policy, includeReferenceVideo: true });
const qaAuto = agentInstructionsFor(1, 'auto', false, false, 'qa');

assert(wsAutoFast.developerInstructions.length < 24000, `workspace+auto(fast) must stay < 24k, got ${wsAutoFast.developerInstructions.length}`);
assert(wsAutoL1.developerInstructions.length < 26000, `workspace+auto(L1) must stay < 26k, got ${wsAutoL1.developerInstructions.length}`);
assert(wsRefAutoL1.developerInstructions.length < 38000, `workspace+refVideo+auto(L1) must stay < 38k, got ${wsRefAutoL1.developerInstructions.length}`);

// Unified workspace handles image + video + coding without cross-modal blindspots.
assert(wsAutoL1.developerInstructions.includes('generate_image'));
assert(wsAutoL1.developerInstructions.includes('generate_first_last_frame_video'));
assert(wsAutoL1.developerInstructions.includes('publish_coding_preview'));
assert(!wsAutoL1.developerInstructions.includes('视频复刻 · 场景表'), 'workspace without ref video must not carry reference-video scene table rules');
assert(wsRefAutoL1.developerInstructions.includes('save_video_production'));
assert(wsRefAutoL1.developerInstructions.includes('analyze_reference'));

// Structural OpenUI tiers: qa & explicit openui get full manual (MapMarker/Pronunciation/Flashcard); workspace auto gets compact.
assert(qaAuto.developerInstructions.includes('MapMarker('));
assert(qaAuto.developerInstructions.includes('Flashcard('));
assert(qaAuto.developerInstructions.includes('Creative & advisory craft:'));
assert(!wsAutoL1.developerInstructions.includes('Pronunciation('));
assert(agentInstructionsFor(1, 'openui', false, false, 'workspace', { policy: l1Policy }).developerInstructions.includes('MapMarker('));

// 4. Critical guardrails survive in workspace & creative modes.
for (const mode of ['workspace', 'creative'] as const) {
  const { developerInstructions } = agentInstructionsFor(1, 'auto', false, false, mode, { policy: l1Policy });
  assert(developerInstructions.includes('SearchImage'), `${mode} must keep SearchImage rule`);
  assert(developerInstructions.includes('requestKey'), `${mode} must keep requestKey idempotency rule`);
  assert(developerInstructions.includes('recover_video'), `${mode} must keep recover_video rule`);
  assert(developerInstructions.includes('STATE_EVENT: execute-routes'), `${mode} must keep STATE_EVENT rule`);
  assert(developerInstructions.includes('Only submit video generation when the user explicitly requests'), `${mode} must keep explicit generation rule`);
}

// 5. Real historical corpus replay (when data/agent-sessions exists).
const sessionsDir = path.resolve(process.cwd(), 'data/agent-sessions');
let corpusSummary = 'skipped (no local sessions)';
if (fs.existsSync(sessionsDir)) {
  const files = fs.readdirSync(sessionsDir).filter(f => f.endsWith('.json'));
  const counts: Record<string, number> = { qa: 0, workspace: 0, 'workspace+refVideo': 0, creative: 0 };
  let totalTurns = 0;
  for (const file of files) {
    const session = JSON.parse(fs.readFileSync(path.join(sessionsDir, file), 'utf8'));
    const messages = Array.isArray(session.messages) ? session.messages : [];
    const priorTexts: string[] = [];
    for (const msg of messages) {
      if (msg.role !== 'user' || !msg.text || msg.action) continue;
      totalTurns++;
      const r = resolveInstructionRoute({
        prompt: msg.text,
        hasImageAttachments: !!(msg.images?.length),
        hasVideoAttachments: !!(msg.videos?.length),
        hasReferenceVideo: !!session.videoId,
        priorUserTexts: priorTexts.slice(),
      });
      const key = r.mode === 'workspace' && r.includeReferenceVideo ? 'workspace+refVideo' : r.mode;
      counts[key] = (counts[key] || 0) + 1;
      priorTexts.push(msg.text);
    }
  }
  corpusSummary = `${totalTurns} turns / ${files.length} sessions -> ${JSON.stringify(counts)}`;
}

// 5b. Coding task routing & Intelligent UI (A2UI) decoupling regression assertions.
const codingPrompts = [
  '弄一个个人网站落地页，科学研究风格，表达我的个人科研思想是第一性原理、深度和广度遍历的思想，得出设计开发这个个人网站的指导prompt，再进行开发',
  '弄一个个人网站落地页',
  '帮我搭建一个个人主页官网',
  '开发一个 SaaS landing page',
  '构建一个交互式数据大屏',
];
for (const query of codingPrompts) {
  const r = resolveInstructionRoute({ prompt: query });
  assert.equal(r.mode, 'workspace', `coding request must route to workspace: ${query}`);
  assert.equal(r.isCodingTask, true, `coding request must set isCodingTask=true: ${query}`);
  assert.equal(r.includeReferenceVideo, false);
}
for (const query of ['我要生成几张图片，帮我出几个prompt', '我要做个个人网站，先帮我出几个文案思路']) {
  const r = resolveInstructionRoute({ prompt: query });
  assert.equal(r.mode, 'qa', `advisory-only request must stay in qa: ${query}`);
  assert.equal(r.isCodingTask, false);
}
const codingAuto = agentInstructionsFor(3, 'auto', false, false, 'workspace', { policy: l1Policy, isCodingTask: true });
const codingText = agentInstructionsFor(3, 'text', false, false, 'workspace', { policy: l1Policy, isCodingTask: true });
assert.equal(codingAuto.instructionsVersion, codingText.instructionsVersion, 'Intelligent UI toggle must not alter coding instructions');
assert.equal(codingAuto.openUiTier, 'none', 'coding tasks must not load OpenUI manual');
assert(!codingAuto.developerInstructions.includes('<ui_component_manual>'));
assert(!codingText.developerInstructions.includes('Do not generate Open Intelligent UI or HTML previews'));
assert(codingText.developerInstructions.includes('publish_coding_preview'));

// 6. Print measured sizes.
const rows = [
  ['qa + html (advisory/Q&A)', agentInstructionsFor(1, 'html', false, false, 'qa').developerInstructions.length],
  ['qa + auto (full OpenUI)', qaAuto.developerInstructions.length],
  ['workspace + html (fast)', fastWs.developerInstructions.length],
  ['workspace + auto (fast)', wsAutoFast.developerInstructions.length],
  ['workspace + html (L1)', l1Ws.developerInstructions.length],
  ['workspace + auto (L1)', wsAutoL1.developerInstructions.length],
  ['workspace+refAnalysis+auto', agentInstructionsFor(1, 'auto', false, true, 'workspace', { policy: l1Policy, includeReferenceVideo: true, videoAnalysisOnly: true }).developerInstructions.length],
  ['workspace+refFull+html(L1)', agentInstructionsFor(1, 'html', false, true, 'workspace', { policy: l1Policy, includeReferenceVideo: true }).developerInstructions.length],
  ['workspace+refFull+auto(L1)', wsRefAutoL1.developerInstructions.length],
  ['creative + html (L1)', agentInstructionsFor(1, 'html', false, false, 'creative', { policy: l1Policy }).developerInstructions.length],
  ['creative + auto (L1)', agentInstructionsFor(1, 'auto', false, false, 'creative', { policy: l1Policy }).developerInstructions.length],
] as const;

console.log('Agent prompt check passed.');
console.log('Corpus replay:', corpusSummary);
console.log('Measured prompt lengths:');
for (const [label, len] of rows) {
  console.log(`  ${label.padEnd(28)} -> ${len} chars`);
}
