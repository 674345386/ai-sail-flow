import { useLang } from './i18n';

export type CompareDiagramId = 'routes' | 'tree' | 'canvas';

export const COMPARE_TABS: readonly {
  id: CompareDiagramId;
  zh: string;
  en: string;
  captionZh: string;
  captionEn: string;
}[] = [
  {
    id: 'routes',
    zh: '01 · 路线提案与变量取舍',
    en: '01 · Control plane & variable matrix',
    captionZh: '控制平面将单一意图解耦为 Provider × Harness × 策略矩阵，并在入队前锁定上下文水位与缓存预算。',
    captionEn: 'The control plane decouples one intent into a Provider × Harness × Strategy matrix before locking context and budget watermarks.',
  },
  {
    id: 'tree',
    zh: '02 · 树控轮次并行拓扑',
    en: '02 · Parallel DAG & sideband telemetry',
    captionZh: '隔离沙箱并发执行多条分支与 Side Chat 旁路分叉，非阻塞旁路总线以零 TTFT 损耗同步回传 B2/B1 双层轨迹。',
    captionEn: 'Isolated sandboxes execute parallel branches and Side Chat forks while a non-blocking sideband bus streams B2/B1 traces with zero TTFT overhead.',
  },
  {
    id: 'canvas',
    zh: '03 · 执行画布与自动质检',
    en: '03 · Execution canvas & dual-track judge',
    captionZh: '产物汇聚至执行画布与 Code Lab 并排全屏检视，经确定性校验与 LLM Rubric 双轨裁决后交付或蒸馏为 Skill。',
    captionEn: 'Artifacts land on the Execution Canvas and Code Lab Arena for deterministic + LLM rubric evaluation, promoting winners or distilling Skills.',
  },
];

function RoutesArchitectureSvg({ isZh }: { isZh: boolean }) {
  return (
    <svg
      className="ls-arch-svg"
      viewBox="0 0 1120 500"
      role="img"
      aria-label={isZh ? '路线提案与变量矩阵控制平面架构图' : 'Control plane and variable matrix architecture diagram'}
    >
      <defs>
        <pattern id="arch-grid-routes" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(255,255,255,0.032)" strokeWidth="1" />
        </pattern>
        <marker id="arch-arrow-routes" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#8a94a6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
        <marker id="arch-arrow-routes-accent" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#93c5fd" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>

      <rect width="1120" height="500" fill="url(#arch-grid-routes)" />

      {/* Top layer labels */}
      <text x="36" y="34" className="ls-svg-kicker">01 / CONTROL PLANE · SCIENTIFIC EXPLORATION &amp; VARIABLE MATRIX</text>
      <text x="1084" y="34" textAnchor="end" className="ls-svg-meta">LOCKED BASELINE · ZERO IMPLICIT DRIFT</text>
      <line x1="36" y1="48" x2="1084" y2="48" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />

      {/* Zone 1: Shared Input Baseline */}
      <rect x="36" y="74" width="224" height="366" rx="10" fill="rgba(255,255,255,0.018)" stroke="rgba(255,255,255,0.14)" strokeDasharray="4 4" />
      <text x="54" y="100" className="ls-svg-zone">{isZh ? '共享输入基线' : 'SHARED BASELINE'}</text>

      <rect x="54" y="118" width="188" height="74" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="70" y="144" className="ls-svg-node-title">{isZh ? '统一意图与约束' : 'Intent & Spec'}</text>
      <text x="70" y="166" className="ls-svg-node-sub">Prompt · Acceptance Criteria</text>
      <text x="70" y="182" className="ls-svg-node-sub">Hash: base_v1 · immutable</text>

      <rect x="54" y="210" width="188" height="74" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="70" y="236" className="ls-svg-node-title">{isZh ? '参考素材与资产' : 'Reference Assets'}</text>
      <text x="70" y="258" className="ls-svg-node-sub">Video Clip · Keyframes · UI</text>
      <text x="70" y="274" className="ls-svg-node-sub">Aspect Parity · No Crop</text>

      <rect x="54" y="302" width="188" height="74" rx="8" fill="#12151a" stroke="rgba(147,197,253,0.34)" />
      <text x="70" y="328" className="ls-svg-node-title">{isZh ? '挂载品味 Skill' : 'Mounted Taste Skill'}</text>
      <text x="70" y="350" className="ls-svg-node-sub">@anti-ai-slop · @shot-grammar</text>
      <text x="70" y="366" className="ls-svg-node-accent">Injected into System Prompt</text>

      <text x="54" y="422" className="ls-svg-footnote">{isZh ? '所有候选分支严格共享同一基线' : 'All contenders share identical inputs'}</text>

      {/* Connector 1 -> 2 */}
      <path d="M 260 256 L 314 256" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-routes-accent)" className="ls-svg-flow" />

      {/* Zone 2: 3-Level Exploration Router */}
      <rect x="322" y="114" width="228" height="286" rx="10" fill="#111419" stroke="rgba(147,197,253,0.42)" />
      <text x="342" y="142" className="ls-svg-zone-accent">3-LEVEL ROUTER</text>
      <text x="342" y="166" className="ls-svg-node-lg">{isZh ? '科学探索路由' : 'Exploration Router'}</text>
      <text x="342" y="186" className="ls-svg-node-sub">{isZh ? '按任务复杂度动态控制分叉宽度' : 'Governs effort & branch width'}</text>

      <rect x="342" y="206" width="188" height="44" rx="6" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.09)" />
      <text x="356" y="226" className="ls-svg-mono-bright">OFF · Direct</text>
      <text x="516" y="226" textAnchor="end" className="ls-svg-mono-dim">1x · low</text>
      <text x="356" y="242" className="ls-svg-node-sub">{isZh ? '单路径快速交付' : 'Single-pass fast execution'}</text>

      <rect x="342" y="260" width="188" height="48" rx="6" fill="rgba(147,197,253,0.1)" stroke="rgba(147,197,253,0.48)" />
      <text x="356" y="281" className="ls-svg-mono-accent">STANDARD · Matrix</text>
      <text x="516" y="281" textAnchor="end" className="ls-svg-mono-accent">3x · high</text>
      <text x="356" y="298" className="ls-svg-node-sub">{isZh ? '多路线显式对照实验' : 'Controlled multi-route bake-off'}</text>

      <rect x="342" y="318" width="188" height="44" rx="6" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.09)" />
      <text x="356" y="338" className="ls-svg-mono-bright">DEEP · Multi-Round</text>
      <text x="516" y="338" textAnchor="end" className="ls-svg-mono-dim">NxM · max</text>
      <text x="356" y="354" className="ls-svg-node-sub">{isZh ? '深度推理 + 多轮剪枝收敛' : 'Max reasoning + iterative pruning'}</text>

      <text x="342" y="386" className="ls-svg-mono-dim">budget_watermark &lt;= 996k ctx</text>

      {/* Connectors 2 -> 3 (3 orthogonal branches) */}
      <path d="M 550 256 L 584 256 L 584 134 L 614 134" fill="none" stroke="#8a94a6" strokeWidth="1.4" markerEnd="url(#arch-arrow-routes)" className="ls-svg-flow" />
      <path d="M 550 256 L 614 256" fill="none" stroke="#93c5fd" strokeWidth="1.6" markerEnd="url(#arch-arrow-routes-accent)" className="ls-svg-flow" />
      <path d="M 550 256 L 584 256 L 584 378 L 614 378" fill="none" stroke="#8a94a6" strokeWidth="1.4" markerEnd="url(#arch-arrow-routes)" className="ls-svg-flow" />

      {/* Zone 3: Explicit Variable Matrix */}
      <rect x="622" y="74" width="246" height="366" rx="10" fill="rgba(255,255,255,0.018)" stroke="rgba(255,255,255,0.14)" strokeDasharray="4 4" />
      <text x="640" y="100" className="ls-svg-zone">{isZh ? '显式变量矩阵' : 'EXPLICIT VARIABLE MATRIX'}</text>

      {/* Row 1: Provider */}
      <rect x="640" y="114" width="210" height="86" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="656" y="138" className="ls-svg-mono-accent">AXIS 01 · PROVIDER</text>
      <text x="656" y="160" className="ls-svg-node-title">Responses API &amp; Media</text>
      <text x="656" y="180" className="ls-svg-node-sub">DeepSeek-V4.1 · Gemini · OpenAI</text>
      <text x="656" y="193" className="ls-svg-node-sub">MiniMax H3 · Omni Flash 1.2</text>

      {/* Row 2: Harness */}
      <rect x="640" y="214" width="210" height="86" rx="8" fill="#12151a" stroke="rgba(147,197,253,0.38)" />
      <text x="656" y="238" className="ls-svg-mono-accent">AXIS 02 · HARNESS</text>
      <text x="656" y="260" className="ls-svg-node-title">Codex App Server + MCP</text>
      <text x="656" y="280" className="ls-svg-node-sub">workspace-write · read-only</text>
      <text x="656" y="293" className="ls-svg-node-sub">platform_tools · OpenUI Lang</text>

      {/* Row 3: Strategy */}
      <rect x="640" y="314" width="210" height="86" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="656" y="338" className="ls-svg-mono-accent">AXIS 03 · STRATEGY</text>
      <text x="656" y="360" className="ls-svg-node-title">{isZh ? '执行路线与方法' : 'Execution Strategy'}</text>
      <text x="656" y="380" className="ls-svg-node-sub">Direct · Planner→Coder→Judge</text>
      <text x="656" y="393" className="ls-svg-node-sub">Keyframe-First · WebGL / Canvas</text>

      <text x="640" y="424" className="ls-svg-footnote">{isZh ? '每次只变更显式声明的实验变量' : 'Isolate one variable axis per experiment'}</text>

      {/* Connector 3 -> 4 */}
      <path d="M 868 256 L 910 256" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-routes-accent)" className="ls-svg-flow" />

      {/* Zone 4: Admission Guard & Dispatch */}
      <rect x="918" y="138" width="166" height="236" rx="10" fill="#12161d" stroke="rgba(255,255,255,0.18)" />
      <text x="936" y="166" className="ls-svg-zone">{isZh ? '准入与派发' : 'ADMISSION'}</text>
      <text x="936" y="192" className="ls-svg-node-title">{isZh ? '预算与缓存护栏' : 'Guard & Dispatch'}</text>

      <line x1="936" y1="208" x2="1066" y2="208" stroke="rgba(255,255,255,0.08)" />
      <text x="936" y="232" className="ls-svg-mono-dim">Prompt Cache</text>
      <text x="936" y="248" className="ls-svg-mono-bright">Prefix Shared · 94%</text>

      <text x="936" y="278" className="ls-svg-mono-dim">Concurrency Quota</text>
      <text x="936" y="294" className="ls-svg-mono-bright">Img 5 · Vid 5 · Code N</text>

      <text x="936" y="324" className="ls-svg-mono-dim">Dispatch Target</text>
      <text x="936" y="340" className="ls-svg-mono-accent">→ Parallel DAG Queue</text>

      {/* Bottom status bar */}
      <line x1="36" y1="462" x2="1084" y2="462" stroke="rgba(255,255,255,0.08)" />
      <text x="36" y="482" className="ls-svg-meta">
        {isZh
          ? '设计原则：将 Prompt、模型、Harness 与策略彻底解耦，确保每一次胜出都能归因到具体变量。'
          : 'Principle: Decouple prompt, model, harness, and strategy so every win maps to an attributable variable.'}
      </text>
    </svg>
  );
}

function TreeTopologySvg({ isZh }: { isZh: boolean }) {
  return (
    <svg
      className="ls-arch-svg"
      viewBox="0 0 1120 500"
      role="img"
      aria-label={isZh ? '树控轮次并行拓扑与旁路可观测架构图' : 'Parallel execution DAG topology and sideband telemetry diagram'}
    >
      <defs>
        <pattern id="arch-grid-tree" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(255,255,255,0.032)" strokeWidth="1" />
        </pattern>
        <marker id="arch-arrow-tree" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#8a94a6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
        <marker id="arch-arrow-tree-accent" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#93c5fd" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>

      <rect width="1120" height="500" fill="url(#arch-grid-tree)" />

      <text x="36" y="34" className="ls-svg-kicker">02 / EXECUTION TOPOLOGY · PARALLEL DAG &amp; ZERO-TTFT SIDEBAND TELEMETRY</text>
      <text x="1084" y="34" textAnchor="end" className="ls-svg-meta">ISOLATED SANDBOXES · IDEMPOTENT DISPATCH</text>
      <line x1="36" y1="48" x2="1084" y2="48" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />

      {/* Root Node */}
      <rect x="36" y="138" width="174" height="128" rx="10" fill="#12151a" stroke="rgba(147,197,253,0.44)" />
      <text x="54" y="164" className="ls-svg-mono-accent">TURN 01 · ROOT</text>
      <text x="54" y="188" className="ls-svg-node-title">{isZh ? '共享创作意图' : 'Shared Brief Root'}</text>
      <text x="54" y="210" className="ls-svg-node-sub">thread_id: th_84c2</text>
      <text x="54" y="226" className="ls-svg-node-sub">prefix_cache: warm</text>
      <text x="54" y="248" className="ls-svg-mono-dim">{isZh ? '原子节点 · 可任意分叉' : 'Atomic node · forkable'}</text>

      {/* Side Chat Fork below Root */}
      <path d="M 123 266 L 123 306" fill="none" stroke="#8a94a6" strokeWidth="1.3" strokeDasharray="4 3" markerEnd="url(#arch-arrow-tree)" />
      <rect x="36" y="314" width="174" height="86" rx="8" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.16)" strokeDasharray="4 4" />
      <text x="54" y="338" className="ls-svg-mono-bright">SIDE CHAT · FORK</text>
      <text x="54" y="358" className="ls-svg-node-sub">{isZh ? '旁路追问与局部探索' : 'Ephemeral branch chat'}</text>
      <text x="54" y="376" className="ls-svg-node-sub">{isZh ? '零污染主线上下文' : 'Zero main-thread pollution'}</text>

      {/* Fan-out connectors from Root to 3 Parallel Branches */}
      <path d="M 210 202 L 252 202 L 252 108 L 288 108" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-tree-accent)" className="ls-svg-flow" />
      <path d="M 210 202 L 288 202" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-tree-accent)" className="ls-svg-flow" />
      <path d="M 210 202 L 252 202 L 252 296 L 288 296" fill="none" stroke="#8a94a6" strokeWidth="1.4" markerEnd="url(#arch-arrow-tree)" className="ls-svg-flow" />

      {/* Parallel Sandboxes Container */}
      <rect x="296" y="64" width="468" height="278" rx="10" fill="rgba(255,255,255,0.016)" stroke="rgba(255,255,255,0.13)" strokeDasharray="4 4" />
      <text x="314" y="86" className="ls-svg-zone">{isZh ? '并发隔离沙箱 · WORKSPACE-WRITE ISOLATION' : 'PARALLEL ISOLATED SANDBOXES'}</text>

      {/* Branch A */}
      <rect x="314" y="96" width="210" height="68" rx="8" fill="#12151a" stroke="rgba(147,197,253,0.4)" />
      <text x="328" y="118" className="ls-svg-mono-accent">BRANCH A · CODE LAB</text>
      <text x="328" y="138" className="ls-svg-node-title">WebGL Shader + GLSL</text>
      <text x="328" y="154" className="ls-svg-node-sub">Codex Server · MCP Mounted</text>

      {/* Branch B */}
      <rect x="314" y="176" width="210" height="68" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.16)" />
      <text x="328" y="198" className="ls-svg-mono-bright">BRANCH B · CODE LAB</text>
      <text x="328" y="218" className="ls-svg-node-title">Canvas 2D Multi-Layer</text>
      <text x="328" y="234" className="ls-svg-node-sub">Codex Server · Fallback Safe</text>

      {/* Branch C */}
      <rect x="314" y="256" width="210" height="68" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="328" y="278" className="ls-svg-mono-dim">BRANCH C · MEDIA GEN</text>
      <text x="328" y="298" className="ls-svg-node-title">MiniMax H3 / Omni 1.2</text>
      <text x="328" y="314" className="ls-svg-node-sub">Idempotency-Key · recover_video</text>

      {/* Turn 2 Cross-round Dependency */}
      <path d="M 524 130 L 566 130" fill="none" stroke="#93c5fd" strokeWidth="1.4" markerEnd="url(#arch-arrow-tree-accent)" className="ls-svg-flow" />
      <path d="M 524 210 L 566 210" fill="none" stroke="#8a94a6" strokeWidth="1.3" markerEnd="url(#arch-arrow-tree)" />
      <path d="M 524 290 L 566 290" fill="none" stroke="#8a94a6" strokeWidth="1.3" markerEnd="url(#arch-arrow-tree)" />

      <rect x="574" y="96" width="172" height="68" rx="8" fill="#141820" stroke="rgba(147,197,253,0.44)" />
      <text x="588" y="118" className="ls-svg-mono-accent">TURN 02 · REFINE</text>
      <text x="588" y="138" className="ls-svg-node-title">{isZh ? '局部精修 / 重试' : 'Scoped Retry / Fork'}</text>
      <text x="588" y="154" className="ls-svg-node-sub">{isZh ? '仅重跑受影响下游' : 'Downstream-only rerun'}</text>

      <rect x="574" y="176" width="172" height="68" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.14)" />
      <text x="588" y="198" className="ls-svg-mono-bright">ARTIFACT · READY</text>
      <text x="588" y="218" className="ls-svg-node-title">preview.html · 100/100</text>
      <text x="588" y="234" className="ls-svg-node-sub">Zero console errors</text>

      <rect x="574" y="256" width="172" height="68" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.12)" />
      <text x="588" y="278" className="ls-svg-mono-dim">PRUNABLE NODE</text>
      <text x="588" y="298" className="ls-svg-node-title">{isZh ? '原子剪枝保护' : 'Atomic DAG Prune'}</text>
      <text x="588" y="314" className="ls-svg-node-sub">Orphan-safe cleanup</text>

      {/* Non-blocking sideband tap downward */}
      <path d="M 530 342 L 530 374" fill="none" stroke="#93c5fd" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arch-arrow-tree-accent)" />

      {/* Bottom Sideband Telemetry Plane */}
      <rect x="296" y="382" width="788" height="64" rx="8" fill="#11141a" stroke="rgba(147,197,253,0.34)" />
      <text x="316" y="406" className="ls-svg-mono-accent">ZERO-TTFT SIDEBAND TELEMETRY BUS</text>
      <text x="316" y="428" className="ls-svg-node-sub">
        {isZh
          ? '非阻塞异步采集：主推理流零延迟损耗 · B2 并发引擎 DAG 嵌套 B1 业务叙事 · Langfuse Token / Cache / Cost 账本'
          : 'Non-blocking async tap: 0ms TTFT overhead · B2 engine DAG + B1 business narrative · Langfuse token/cache/cost ledger'}
      </text>

      {/* Right Convergence: Canvas + Trajectory */}
      <path d="M 764 202 L 814 202" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-tree-accent)" className="ls-svg-flow" />

      <rect x="822" y="96" width="262" height="246" rx="10" fill="#12161d" stroke="rgba(255,255,255,0.18)" />
      <text x="842" y="124" className="ls-svg-zone">{isZh ? '实时双视角投影' : 'LIVE DUAL PROJECTION'}</text>

      <rect x="842" y="142" width="222" height="78" rx="7" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.1)" />
      <text x="856" y="164" className="ls-svg-mono-bright">B1 · BUSINESS VIEW</text>
      <text x="856" y="184" className="ls-svg-node-sub">{isZh ? '理解目标 → 设计渲染 → 沙箱执行 → 质检' : 'Understand → Design → Run → Verify'}</text>
      <text x="856" y="202" className="ls-svg-node-sub">{isZh ? '创作者一眼可读的语义进度' : 'Creator-readable milestone flow'}</text>

      <rect x="842" y="234" width="222" height="86" rx="7" fill="rgba(147,197,253,0.07)" stroke="rgba(147,197,253,0.34)" />
      <text x="856" y="256" className="ls-svg-mono-accent">B2 · ENGINE DAG SPAN</text>
      <text x="856" y="276" className="ls-svg-node-sub">item/reasoning · shell.exec · mcp.call</text>
      <text x="856" y="294" className="ls-svg-node-sub">cached: 98% · cost: $0.0092</text>
      <text x="856" y="310" className="ls-svg-node-sub">{isZh ? '工程师可审计的底层 Span 耗时' : 'Audit-grade span latency & tokens'}</text>

      <line x1="36" y1="464" x2="1084" y2="464" stroke="rgba(255,255,255,0.08)" />
      <text x="36" y="484" className="ls-svg-meta">
        {isZh
          ? '设计原则：执行态与观测态物理分离，分支间零状态串扰，任意节点可回溯、重试或原子剪枝。'
          : 'Principle: Separate execution from telemetry with zero cross-branch leakage and atomic node recovery.'}
      </text>
    </svg>
  );
}

function CanvasJudgeSvg({ isZh }: { isZh: boolean }) {
  return (
    <svg
      className="ls-arch-svg"
      viewBox="0 0 1120 500"
      role="img"
      aria-label={isZh ? '执行画布与双轨自动质检闭环架构图' : 'Execution canvas, dual-track judge, and skill distillation architecture diagram'}
    >
      <defs>
        <pattern id="arch-grid-canvas" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(255,255,255,0.032)" strokeWidth="1" />
        </pattern>
        <marker id="arch-arrow-canvas" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#8a94a6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
        <marker id="arch-arrow-canvas-accent" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#93c5fd" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>

      <rect width="1120" height="500" fill="url(#arch-grid-canvas)" />

      <text x="36" y="34" className="ls-svg-kicker">03 / VERIFICATION &amp; DISTILLATION · CANVAS ARENA + DUAL-TRACK JUDGE</text>
      <text x="1084" y="34" textAnchor="end" className="ls-svg-meta">DETERMINISTIC CHECKS + RUBRIC + SKILL LOOP</text>
      <line x1="36" y1="48" x2="1084" y2="48" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />

      {/* Stage 1: Execution Canvas & Code Lab Arena */}
      <rect x="36" y="74" width="276" height="314" rx="10" fill="#12151a" stroke="rgba(255,255,255,0.16)" />
      <text x="56" y="102" className="ls-svg-zone">{isZh ? '多模态产物汇聚' : 'MULTIMODAL ARENA'}</text>
      <text x="56" y="126" className="ls-svg-node-lg">{isZh ? '执行画布 & Code Lab' : 'Canvas & Code Lab'}</text>

      <rect x="56" y="146" width="236" height="62" rx="7" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.1)" />
      <text x="72" y="170" className="ls-svg-node-title">{isZh ? '全屏并排对比视图' : 'Fullscreen Side-by-Side'}</text>
      <text x="72" y="190" className="ls-svg-node-sub">Live Iframe · Video Sync · Frame Diff</text>

      <rect x="56" y="220" width="236" height="62" rx="7" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.1)" />
      <text x="72" y="244" className="ls-svg-node-title">{isZh ? '节点级重跑与局部编辑' : 'Node-Level Retry & Edit'}</text>
      <text x="72" y="264" className="ls-svg-node-sub">In-place Clip Edit · Aspect Lock</text>

      <rect x="56" y="294" width="236" height="72" rx="7" fill="rgba(147,197,253,0.07)" stroke="rgba(147,197,253,0.34)" />
      <text x="72" y="318" className="ls-svg-mono-accent">OPEN INTELLIGENT UI</text>
      <text x="72" y="338" className="ls-svg-node-sub">@openuidev/react-lang</text>
      <text x="72" y="354" className="ls-svg-node-sub">{isZh ? '流式生成交互组件与对比卡片' : 'Streaming generative UI cards'}</text>

      {/* Fan-out to Dual-Track Judge */}
      <path d="M 312 184 L 368 184" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-canvas-accent)" className="ls-svg-flow" />
      <path d="M 312 310 L 368 310" fill="none" stroke="#8a94a6" strokeWidth="1.4" markerEnd="url(#arch-arrow-canvas)" className="ls-svg-flow" />

      {/* Stage 2: Dual-Track Judge */}
      <rect x="376" y="74" width="376" height="314" rx="10" fill="rgba(255,255,255,0.016)" stroke="rgba(255,255,255,0.14)" strokeDasharray="4 4" />
      <text x="396" y="100" className="ls-svg-zone">{isZh ? '双轨自动化裁判引擎' : 'DUAL-TRACK JUDGE ENGINE'}</text>

      {/* Track A: Deterministic Judge */}
      <rect x="396" y="116" width="336" height="122" rx="8" fill="#12161d" stroke="rgba(147,197,253,0.44)" />
      <text x="414" y="140" className="ls-svg-mono-accent">TRACK 01 · DETERMINISTIC JUDGE</text>
      <text x="414" y="162" className="ls-svg-node-title">{isZh ? '确定性工程与运行时校验' : 'Deterministic Build & Runtime Gate'}</text>

      <rect x="414" y="176" width="94" height="44" rx="5" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.09)" />
      <text x="424" y="194" className="ls-svg-mono-bright">AST / TSC</text>
      <text x="424" y="210" className="ls-svg-node-sub">0 syntax err</text>

      <rect x="518" y="176" width="98" height="44" rx="5" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.09)" />
      <text x="528" y="194" className="ls-svg-mono-bright">1440 / 390</text>
      <text x="528" y="210" className="ls-svg-node-sub">Viewport OK</text>

      <rect x="626" y="176" width="90" height="44" rx="5" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.09)" />
      <text x="636" y="194" className="ls-svg-mono-bright">Runtime</text>
      <text x="636" y="210" className="ls-svg-node-sub">0 uncaught</text>

      {/* Track B: LLM Rubric + Cost Ledger */}
      <rect x="396" y="254" width="336" height="114" rx="8" fill="#12151a" stroke="rgba(255,255,255,0.16)" />
      <text x="414" y="278" className="ls-svg-mono-bright">TRACK 02 · RUBRIC &amp; COST LEDGER</text>
      <text x="414" y="300" className="ls-svg-node-title">{isZh ? '多维度品味评审 + 成本账本' : 'Rubric Review + Token/Cache Ledger'}</text>
      <text x="414" y="324" className="ls-svg-node-sub">
        {isZh ? '视觉克制度 · 交互完成度 · 镜头一致性 · Prompt Cache 命中率' : 'Visual restraint · UX fidelity · Shot parity · Prompt cache hit'}
      </text>
      <text x="414" y="346" className="ls-svg-mono-dim">Score 100/100 · Cache 98% · $0.0092 / run</text>

      {/* Connectors Judge -> Outputs */}
      <path d="M 752 178 L 814 178" fill="none" stroke="#93c5fd" strokeWidth="1.5" markerEnd="url(#arch-arrow-canvas-accent)" className="ls-svg-flow" />
      <path d="M 752 310 L 814 310" fill="none" stroke="#8a94a6" strokeWidth="1.4" markerEnd="url(#arch-arrow-canvas)" className="ls-svg-flow" />

      {/* Stage 3: Ship or Distill */}
      <rect x="822" y="116" width="262" height="122" rx="10" fill="#12161d" stroke="rgba(255,255,255,0.22)" />
      <text x="842" y="142" className="ls-svg-mono-accent">OUTCOME A · PROMOTE</text>
      <text x="842" y="166" className="ls-svg-node-title">{isZh ? '交付胜出版本与评测报告' : 'Ship Verified Winner'}</text>
      <text x="842" y="190" className="ls-svg-node-sub">{isZh ? '导出成片 / 代码包 + 完整审计账本' : 'Export artifact + full audit ledger'}</text>
      <text x="842" y="212" className="ls-svg-mono-bright">Verified · Reproducible</text>

      <rect x="822" y="254" width="262" height="114" rx="10" fill="#12151a" stroke="rgba(147,197,253,0.38)" />
      <text x="842" y="280" className="ls-svg-mono-accent">OUTCOME B · COMPOUND</text>
      <text x="842" y="304" className="ls-svg-node-title">{isZh ? '蒸馏为团队级 Skill 资产' : 'Distill into Team Skill'}</text>
      <text x="842" y="328" className="ls-svg-node-sub">{isZh ? '沉淀品味规则、Prompt 语法与工作流' : 'Save taste grammar & workflow recipe'}</text>
      <text x="842" y="348" className="ls-svg-mono-dim">→ Mountable in next experiment</text>

      {/* Feedback loop line back to Control Plane */}
      <path
        d="M 953 368 L 953 426 L 174 426 L 174 396"
        fill="none"
        stroke="rgba(147,197,253,0.42)"
        strokeWidth="1.35"
        strokeDasharray="5 5"
        markerEnd="url(#arch-arrow-canvas-accent)"
        className="ls-svg-flow-slow"
      />
      <rect x="442" y="413" width="248" height="24" rx="4" fill="#0b0d11" stroke="rgba(147,197,253,0.28)" />
      <text x="566" y="429" textAnchor="middle" className="ls-svg-mono-accent">
        {isZh ? '复利闭环：胜出范式回流为下一轮 Skill 基线' : 'COMPOUNDING LOOP: REUSABLE SKILL BASELINE'}
      </text>

      <line x1="36" y1="464" x2="1084" y2="464" stroke="rgba(255,255,255,0.08)" />
      <text x="36" y="484" className="ls-svg-meta">
        {isZh
          ? '设计原则：不靠主观拍脑袋决定好坏——用确定性运行时校验兜底，用可复用 Skill 形成跨项目复利。'
          : 'Principle: Replace subjective guesswork with deterministic gates and compound verified wins into reusable Skills.'}
      </text>
    </svg>
  );
}

export function CompareArchitectureDiagram({ activeId }: { activeId: CompareDiagramId }) {
  const isZh = useLang().lang === 'zh-CN';
  const meta = COMPARE_TABS.find(tab => tab.id === activeId) ?? COMPARE_TABS[0];

  return (
    <div className="ls-arch-frame">
      <div className="ls-arch-canvas">
        {activeId === 'routes' && <RoutesArchitectureSvg isZh={isZh} />}
        {activeId === 'tree' && <TreeTopologySvg isZh={isZh} />}
        {activeId === 'canvas' && <CanvasJudgeSvg isZh={isZh} />}
      </div>
      <div className="ls-arch-caption">
        <span className="ls-arch-caption-tag">{isZh ? meta.zh : meta.en}</span>
        <p>{isZh ? meta.captionZh : meta.captionEn}</p>
      </div>
    </div>
  );
}
