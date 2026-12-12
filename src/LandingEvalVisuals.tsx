import { useDict } from './i18n';

export type EvalReelKind = 'providers' | 'harnesses' | 'routes' | 'arena' | 'judge';
export type EvalStepKey = 'brief' | 'matrix' | 'fanout' | 'evaluate' | 'promote';

const copy = {
  'zh-CN': {
    providers: {
      tag: 'PROVIDER MATRIX',
      title: '多模型并行路由',
      rows: [
        { name: 'GPT-6.1 Sol', badge: 'CODE', meta: '1.8s · $0.018', state: 'ready' },
        { name: 'GPT Image 2.6', badge: 'IMG', meta: '4.1s · $0.024', state: 'ready' },
        { name: 'Veo 3.1 Preview', badge: 'VID', meta: '18.4s · $0.14', state: 'running' },
        { name: 'Claude Opus 5.5', badge: 'CODE', meta: '2.3s · $0.029', state: 'ready' },
        { name: 'Gemini-4-Argon', badge: 'MULTI', meta: '1.4s · $0.012', state: 'ready' },
        { name: 'MiniMax H3', badge: 'VID', meta: '14.2s · $0.09', state: 'ready' },
      ],
      foot: '统一密钥与配额 · 异构模型同题开跑',
    },
    harnesses: {
      tag: 'HARNESS LAYER',
      title: '执行框架与沙箱隔离',
      items: [
        { name: 'Codex App Server', tier: 'Tier-2 沙箱', mcp: 'MCP 已挂载', slots: '3 路并发' },
        { name: 'Claude Agent SDK', tier: 'Tier-2 沙箱', mcp: '工具链追踪', slots: '2 路并发' },
        { name: 'Antigravity SDK', tier: '多模态画布', mcp: '素材隔离卷', slots: '4 路并发' },
        { name: 'DeepSeek Harness', tier: '轻量推理栈', mcp: '成本上限锁', slots: '2 路并发' },
      ],
      foot: '每路独立工作目录 · 状态与依赖零串扰',
    },
    routes: {
      tag: 'ROUTE VARIANTS',
      title: '控制变量 · 策略分支',
      branches: [
        { id: 'R1', name: '单轮直出路线', detail: 'Prompt → 直接生成', cost: '低延迟' },
        { id: 'R2', name: 'Planner → Coder → Reviewer', detail: '角色分工 + 自动修复闭环', cost: '高稳健' },
        { id: 'R3', name: '关键帧先行 + 分镜校验', detail: '先锁首尾帧再合成视频', cost: '高一致' },
      ],
      foot: '同一输入锁定基线 · 仅切换方法变量',
    },
    arena: {
      tag: 'SIDE-BY-SIDE ARENA',
      title: '同屏盲测与淘汰赛',
      contenders: [
        { id: 'A', label: 'GPT-6.1 · Codex', kind: 'CODE', score: '96', win: true },
        { id: 'B', label: 'Claude 5.5 · SDK', kind: 'CODE', score: '92', win: false },
        { id: 'C', label: 'Veo 3.1 · 关键帧路线', kind: 'VID', score: '94', win: false },
        { id: 'D', label: 'GPT Image 2.6 · 棚拍', kind: 'IMG', score: '91', win: false },
      ],
      foot: '图像 / 视频 / 实时代码预览同屏对照',
    },
    judge: {
      tag: 'OBJECTIVE + LLM JUDGE',
      title: '自动化裁判评分卡',
      winner: 'WINNER · R2 · 96 / 100',
      checks: [
        { k: 'Syntax & Typecheck', v: 'PASS' },
        { k: 'Runtime Sandbox', v: '0 ERR' },
        { k: 'Visual Diff / Framing', v: '95%' },
        { k: 'LLM Rubric Review', v: '94 / 100' },
        { k: 'Budget Cap ($0.20)', v: '$0.042' },
      ],
      foot: '可复现指标替代主观盲猜',
    },
    steps: {
      brief: {
        eyebrow: '01 · SHARED BASELINE',
        title: '锁定统一输入与预算上限',
        prompt: '为新款降噪耳机生成：1) 4K 极简棚拍主图，2) 8s 旋转产品视频，3) 交互式参数对比页',
        tags: ['固定参考图 × 2', '预算上限 $0.50', '随机种子锁定'],
      },
      matrix: {
        eyebrow: '02 · COMBINATION MATRIX',
        title: '自由勾选 Provider × Harness × 路线',
        cols: ['Provider', 'Harness', 'Route / Method'],
        rows: [
          ['OpenAI GPT-6.1', 'Codex App Server', 'Planner → Coder → Fix'],
          ['Claude Opus 5.5', 'Claude Agent SDK', 'Single-Pass + Test'],
          ['Gemini Veo 3.1', 'Antigravity SDK', 'Keyframe-First 3×3'],
          ['GPT Image 2.6', 'Antigravity SDK', 'Studio Lighting Pack'],
        ],
      },
      fanout: {
        eyebrow: '03 · ISOLATED FAN-OUT',
        title: '4 路实验在独立沙箱并行推进',
        lanes: [
          { name: 'Run #1 · GPT-6.1 / Codex / Pipeline', pct: 100, status: '已完成 · 11.2s' },
          { name: 'Run #2 · Claude 5.5 / SDK / Direct', pct: 100, status: '已完成 · 9.6s' },
          { name: 'Run #3 · Veo 3.1 / Keyframe Route', pct: 78, status: '渲染中 · 14.8s' },
          { name: 'Run #4 · GPT Image 2.6 / Studio', pct: 100, status: '已完成 · 4.1s' },
        ],
      },
      evaluate: {
        eyebrow: '04 · ARENA & OBJECTIVE JUDGE',
        title: '客观校验 + LLM 审阅 + 同屏盲测',
        cards: [
          { title: 'Contender A · Codex Pipeline', score: '96', checks: ['Typecheck ✓', 'Runtime 0 Err', 'LLM 95'], best: true },
          { title: 'Contender B · Claude Direct', score: '89', checks: ['Typecheck ✓', '1 Warn', 'LLM 88'], best: false },
        ],
      },
      promote: {
        eyebrow: '05 · PROMOTE OR FORK',
        title: '采纳胜出方案，或保留上下文继续分叉',
        adopted: '已采纳胜出版本 · Run #1 (Codex Pipeline)',
        actions: ['导出完整产物与评测报告', '基于胜出 Prompt 继续二轮加赛', '固化为团队可复用模板'],
      },
    },
  },
  en: {
    providers: {
      tag: 'PROVIDER MATRIX',
      title: 'Multi-Provider Routing',
      rows: [
        { name: 'GPT-6.1 Sol', badge: 'CODE', meta: '1.8s · $0.018', state: 'ready' },
        { name: 'GPT Image 2.6', badge: 'IMG', meta: '4.1s · $0.024', state: 'ready' },
        { name: 'Veo 3.1 Preview', badge: 'VID', meta: '18.4s · $0.14', state: 'running' },
        { name: 'Claude Opus 5.5', badge: 'CODE', meta: '2.3s · $0.029', state: 'ready' },
        { name: 'Gemini-4-Argon', badge: 'MULTI', meta: '1.4s · $0.012', state: 'ready' },
        { name: 'MiniMax H3', badge: 'VID', meta: '14.2s · $0.09', state: 'ready' },
      ],
      foot: 'Unified keys & quotas · Frontier models head to head',
    },
    harnesses: {
      tag: 'HARNESS LAYER',
      title: 'Isolated Agent Runtimes',
      items: [
        { name: 'Codex App Server', tier: 'Tier-2 Sandbox', mcp: 'MCP Mounted', slots: '3× Parallel' },
        { name: 'Claude Agent SDK', tier: 'Tier-2 Sandbox', mcp: 'Tool Traces', slots: '2× Parallel' },
        { name: 'Antigravity SDK', tier: 'Multimodal Bus', mcp: 'Asset Volume', slots: '4× Parallel' },
        { name: 'DeepSeek Harness', tier: 'Lean Stack', mcp: 'Budget Guard', slots: '2× Parallel' },
      ],
      foot: 'Isolated workspaces per run · Zero state leakage',
    },
    routes: {
      tag: 'ROUTE VARIANTS',
      title: 'Controlled Method Diffs',
      branches: [
        { id: 'R1', name: 'Single-Pass Direct', detail: 'Prompt → direct generation', cost: 'Low latency' },
        { id: 'R2', name: 'Planner → Coder → Reviewer', detail: 'Role split + auto-fix loop', cost: 'High rigor' },
        { id: 'R3', name: 'Keyframe-First Storyboard', detail: 'Lock frames before video gen', cost: 'High fidelity' },
      ],
      foot: 'Same baseline brief · Swap only the method',
    },
    arena: {
      tag: 'SIDE-BY-SIDE ARENA',
      title: 'Visual & Code Bake-Off',
      contenders: [
        { id: 'A', label: 'GPT-6.1 · Codex', kind: 'CODE', score: '96', win: true },
        { id: 'B', label: 'Claude 5.5 · SDK', kind: 'CODE', score: '92', win: false },
        { id: 'C', label: 'Veo 3.1 · Keyframe', kind: 'VID', score: '94', win: false },
        { id: 'D', label: 'GPT Image 2.6 · Studio', kind: 'IMG', score: '91', win: false },
      ],
      foot: 'Inspect images, video clips & live code side by side',
    },
    judge: {
      tag: 'OBJECTIVE + LLM JUDGE',
      title: 'Automated Eval Scorecard',
      winner: 'WINNER · R2 · 96 / 100',
      checks: [
        { k: 'Syntax & Typecheck', v: 'PASS' },
        { k: 'Runtime Sandbox', v: '0 ERR' },
        { k: 'Visual Diff / Framing', v: '95%' },
        { k: 'LLM Rubric Review', v: '94 / 100' },
        { k: 'Budget Cap ($0.20)', v: '$0.042' },
      ],
      foot: 'Reproducible evidence instead of guesswork',
    },
    steps: {
      brief: {
        eyebrow: '01 · SHARED BASELINE',
        title: 'Lock one brief, references & budget cap',
        prompt: 'For our new ANC headphones, generate: 1) 4K studio hero shots, 2) 8s product turntable clip, 3) interactive spec comparison app',
        tags: ['2 Reference Assets', 'Budget Cap $0.50', 'Shared Seed'],
      },
      matrix: {
        eyebrow: '02 · COMBINATION MATRIX',
        title: 'Compose Provider × Harness × Route',
        cols: ['Provider', 'Harness', 'Route / Method'],
        rows: [
          ['OpenAI GPT-6.1', 'Codex App Server', 'Planner → Coder → Fix'],
          ['Claude Opus 5.5', 'Claude Agent SDK', 'Single-Pass + Test'],
          ['Gemini Veo 3.1', 'Antigravity SDK', 'Keyframe-First 3×3'],
          ['GPT Image 2.6', 'Antigravity SDK', 'Studio Lighting Pack'],
        ],
      },
      fanout: {
        eyebrow: '03 · ISOLATED FAN-OUT',
        title: '4 parallel runs executing in isolated sandboxes',
        lanes: [
          { name: 'Run #1 · GPT-6.1 / Codex / Pipeline', pct: 100, status: 'Done · 11.2s' },
          { name: 'Run #2 · Claude 5.5 / SDK / Direct', pct: 100, status: 'Done · 9.6s' },
          { name: 'Run #3 · Veo 3.1 / Keyframe Route', pct: 78, status: 'Rendering · 14.8s' },
          { name: 'Run #4 · GPT Image 2.6 / Studio', pct: 100, status: 'Done · 4.1s' },
        ],
      },
      evaluate: {
        eyebrow: '04 · ARENA & OBJECTIVE JUDGE',
        title: 'Deterministic checks + LLM review + visual diff',
        cards: [
          { title: 'Contender A · Codex Pipeline', score: '96', checks: ['Typecheck ✓', 'Runtime 0 Err', 'LLM 95'], best: true },
          { title: 'Contender B · Claude Direct', score: '89', checks: ['Typecheck ✓', '1 Warn', 'LLM 88'], best: false },
        ],
      },
      promote: {
        eyebrow: '05 · PROMOTE OR FORK',
        title: 'Promote the winner or fork a second round',
        adopted: 'Adopted Winner · Run #1 (Codex Pipeline)',
        actions: ['Export artifact & full eval ledger', 'Fork winning route for round-2 bake-off', 'Save combination as reusable lab recipe'],
      },
    },
  },
};

export function EvalReelCard({ kind }: { kind: EvalReelKind }) {
  const t = useDict(copy);
  if (kind === 'providers') {
    const d = t.providers;
    return <div className="ls-eval-card" data-kind={kind}>
      <div className="ls-eval-card-head"><span className="ls-eval-tag">{d.tag}</span><strong>{d.title}</strong></div>
      <ul className="ls-eval-rows">
        {d.rows.map(row => <li key={row.name}>
          <span className="ls-eval-dot" data-state={row.state} />
          <span className="ls-eval-name">{row.name}</span>
          <span className="ls-eval-pill">{row.badge}</span>
          <span className="ls-eval-meta">{row.meta}</span>
        </li>)}
      </ul>
      <p className="ls-eval-foot">{d.foot}</p>
    </div>;
  }
  if (kind === 'harnesses') {
    const d = t.harnesses;
    return <div className="ls-eval-card" data-kind={kind}>
      <div className="ls-eval-card-head"><span className="ls-eval-tag">{d.tag}</span><strong>{d.title}</strong></div>
      <div className="ls-eval-stack">
        {d.items.map(item => <div className="ls-eval-box" key={item.name}>
          <div className="ls-eval-box-top"><strong>{item.name}</strong><span>{item.slots}</span></div>
          <div className="ls-eval-box-sub"><span>{item.tier}</span><span>{item.mcp}</span></div>
        </div>)}
      </div>
      <p className="ls-eval-foot">{d.foot}</p>
    </div>;
  }
  if (kind === 'routes') {
    const d = t.routes;
    return <div className="ls-eval-card" data-kind={kind}>
      <div className="ls-eval-card-head"><span className="ls-eval-tag">{d.tag}</span><strong>{d.title}</strong></div>
      <div className="ls-eval-branches">
        {d.branches.map(branch => <div className="ls-eval-branch" key={branch.id}>
          <div className="ls-eval-branch-head"><span className="ls-eval-code">{branch.id}</span><strong>{branch.name}</strong><em>{branch.cost}</em></div>
          <p>{branch.detail}</p>
        </div>)}
      </div>
      <p className="ls-eval-foot">{d.foot}</p>
    </div>;
  }
  if (kind === 'arena') {
    const d = t.arena;
    return <div className="ls-eval-card" data-kind={kind}>
      <div className="ls-eval-card-head"><span className="ls-eval-tag">{d.tag}</span><strong>{d.title}</strong></div>
      <div className="ls-eval-grid">
        {d.contenders.map(c => <div className={`ls-eval-tile${c.win ? ' is-win' : ''}`} key={c.id}>
          <div className="ls-eval-tile-top"><span>{c.id} · {c.kind}</span><b>{c.score}</b></div>
          <div className="ls-eval-tile-art" data-art={c.kind.toLowerCase()} />
          <small>{c.label}</small>
        </div>)}
      </div>
      <p className="ls-eval-foot">{d.foot}</p>
    </div>;
  }
  const d = t.judge;
  return <div className="ls-eval-card" data-kind={kind}>
    <div className="ls-eval-card-head"><span className="ls-eval-tag">{d.tag}</span><strong>{d.title}</strong></div>
    <div className="ls-eval-winner">{d.winner}</div>
    <dl className="ls-eval-scorecard">
      {d.checks.map(check => <div key={check.k}><dt>{check.k}</dt><dd>{check.v}</dd></div>)}
    </dl>
    <p className="ls-eval-foot">{d.foot}</p>
  </div>;
}

export function EvalStepStage({ stepKey, active }: { stepKey: EvalStepKey; active: boolean }) {
  const s = useDict(copy).steps;
  return <div className={`ls-step-stage${active ? ' is-active' : ''}`} data-stage={stepKey}>
    {stepKey === 'brief' && <div className="ls-stage-inner">
      <span className="ls-eval-tag">{s.brief.eyebrow}</span>
      <h4>{s.brief.title}</h4>
      <div className="ls-stage-prompt">{s.brief.prompt}</div>
      <div className="ls-stage-chips">{s.brief.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
    </div>}
    {stepKey === 'matrix' && <div className="ls-stage-inner">
      <span className="ls-eval-tag">{s.matrix.eyebrow}</span>
      <h4>{s.matrix.title}</h4>
      <div className="ls-stage-table">
        <div className="ls-stage-tr is-head">{s.matrix.cols.map(col => <span key={col}>{col}</span>)}</div>
        {s.matrix.rows.map(row => <div className="ls-stage-tr" key={row.join('-')}>
          <strong>{row[0]}</strong><span>{row[1]}</span><em>{row[2]}</em>
        </div>)}
      </div>
    </div>}
    {stepKey === 'fanout' && <div className="ls-stage-inner">
      <span className="ls-eval-tag">{s.fanout.eyebrow}</span>
      <h4>{s.fanout.title}</h4>
      <div className="ls-stage-lanes">
        {s.fanout.lanes.map(lane => <div className="ls-stage-lane" key={lane.name}>
          <div className="ls-stage-lane-head"><span>{lane.name}</span><em>{lane.status}</em></div>
          <div className="ls-stage-bar"><i style={{ width: `${lane.pct}%` }} /></div>
        </div>)}
      </div>
    </div>}
    {stepKey === 'evaluate' && <div className="ls-stage-inner">
      <span className="ls-eval-tag">{s.evaluate.eyebrow}</span>
      <h4>{s.evaluate.title}</h4>
      <div className="ls-stage-compare">
        {s.evaluate.cards.map(card => <div className={`ls-stage-card${card.best ? ' is-best' : ''}`} key={card.title}>
          <div className="ls-stage-card-head"><strong>{card.title}</strong><b>{card.score}</b></div>
          <div className="ls-stage-chips">{card.checks.map(c => <span key={c}>{c}</span>)}</div>
        </div>)}
      </div>
    </div>}
    {stepKey === 'promote' && <div className="ls-stage-inner">
      <span className="ls-eval-tag">{s.promote.eyebrow}</span>
      <h4>{s.promote.title}</h4>
      <div className="ls-eval-winner">{s.promote.adopted}</div>
      <ul className="ls-stage-actions">
        {s.promote.actions.map(action => <li key={action}>{action}</li>)}
      </ul>
    </div>}
  </div>;
}

const compareCopy = {
  'zh-CN': {
    left: {
      route: 'GPT-6.1 Sol · Codex App Server · Planner → Coder → Reviewer',
      verdict: 'WINNER · 96 / 100',
      heading: 'AIGC 多模态产物评测台',
      sub: '像素级视觉一致性 + 沙箱零报错 + 响应式自适应布局',
      metrics: [
        { k: '视觉 / 排版分', v: '97 / 100' },
        { k: 'Typecheck & Test', v: 'PASS · 0 ERR' },
        { k: '单次耗时 / 成本', v: '11.2s · $0.042' },
      ],
      codeTitle: 'orchestrator.ts · 隔离沙箱 + 自动修复闭环',
      code: [
        'const winner = await raceMatrix({',
        '  providers: ["openai", "gemini", "claude"],',
        '  harnesses: ["codex", "claude-sdk"],',
        '  judge: { runtime: true, visual: true, llm: true },',
        '}); // score: 96, errors: 0',
      ],
      badges: ['Syntax ✓', 'Typecheck ✓', 'Runtime 0 Err', 'Visual Diff 97%'],
    },
    right: {
      route: 'Baseline Model · Single-Pass Direct · 无审阅闭环',
      verdict: 'BASELINE · 81 / 100',
      heading: '基础直出页面预览',
      sub: '单轮直出 · 未经客观校验 · 存在 2 处布局与对比度告警',
      metrics: [
        { k: '视觉 / 排版分', v: '79 / 100' },
        { k: 'Typecheck & Test', v: '2 WARNS' },
        { k: '单次耗时 / 成本', v: '6.4s · $0.019' },
      ],
      codeTitle: 'draft.ts · 单轮直出脚本',
      code: [
        'const output = await generateSinglePass({',
        '  model: "default-single",',
        '  // no harness isolation, no objective judge',
        '  retries: 0,',
        '}); // score: 81, warnings: 2',
      ],
      badges: ['Syntax ✓', 'Contrast Warn', 'Layout Drift', 'No LLM Review'],
    },
  },
  en: {
    left: {
      route: 'GPT-6.1 Sol · Codex App Server · Planner → Coder → Reviewer',
      verdict: 'WINNER · 96 / 100',
      heading: 'Multimodal AIGC Eval Bench',
      sub: 'Pixel-locked visual polish · zero runtime errors · verified responsive grid',
      metrics: [
        { k: 'Visual / UI Craft', v: '97 / 100' },
        { k: 'Typecheck & Test', v: 'PASS · 0 ERR' },
        { k: 'Latency / Cost', v: '11.2s · $0.042' },
      ],
      codeTitle: 'orchestrator.ts · isolated sandbox + auto-fix loop',
      code: [
        'const winner = await raceMatrix({',
        '  providers: ["openai", "gemini", "claude"],',
        '  harnesses: ["codex", "claude-sdk"],',
        '  judge: { runtime: true, visual: true, llm: true },',
        '}); // score: 96, errors: 0',
      ],
      badges: ['Syntax ✓', 'Typecheck ✓', 'Runtime 0 Err', 'Visual Diff 97%'],
    },
    right: {
      route: 'Baseline Model · Single-Pass Direct · No review loop',
      verdict: 'BASELINE · 81 / 100',
      heading: 'Single-Pass Draft Preview',
      sub: 'Unverified one-shot output · 2 layout & contrast warnings detected',
      metrics: [
        { k: 'Visual / UI Craft', v: '79 / 100' },
        { k: 'Typecheck & Test', v: '2 WARNS' },
        { k: 'Latency / Cost', v: '6.4s · $0.019' },
      ],
      codeTitle: 'draft.ts · single-pass output',
      code: [
        'const output = await generateSinglePass({',
        '  model: "default-single",',
        '  // no harness isolation, no objective judge',
        '  retries: 0,',
        '}); // score: 81, warnings: 2',
      ],
      badges: ['Syntax ✓', 'Contrast Warn', 'Layout Drift', 'No LLM Review'],
    },
  },
};

export function EvalCompareLayer({ side }: { side: 'left' | 'right' }) {
  const data = useDict(compareCopy)[side];
  return <div className={`ls-compare-layer is-${side}`} aria-hidden="true">
    <div className="ls-cmp-canvas">
      <div className="ls-cmp-bar">
        <span className="ls-cmp-route">{data.route}</span>
        <span className={`ls-cmp-verdict is-${side}`}>{data.verdict}</span>
      </div>
      <div className="ls-cmp-body">
        <div className="ls-cmp-ui">
          <div className="ls-cmp-ui-head">
            <strong>{data.heading}</strong>
            <p>{data.sub}</p>
          </div>
          <div className="ls-cmp-metrics">
            {data.metrics.map(item => <div key={item.k}><span>{item.k}</span><b>{item.v}</b></div>)}
          </div>
          <div className="ls-cmp-bars">
            <span style={{ width: side === 'left' ? '96%' : '78%' }} />
            <span style={{ width: side === 'left' ? '92%' : '64%' }} />
            <span style={{ width: side === 'left' ? '98%' : '71%' }} />
          </div>
        </div>
        <div className="ls-cmp-code">
          <div className="ls-cmp-code-title">{data.codeTitle}</div>
          <pre><code>{data.code.join('\n')}</code></pre>
          <div className="ls-cmp-badges">{data.badges.map(b => <span key={b}>{b}</span>)}</div>
        </div>
      </div>
    </div>
  </div>;
}
