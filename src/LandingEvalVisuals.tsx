import { useLang } from './i18n';

export type EvalReelKind = 'providers' | 'harnesses' | 'routes' | 'arena' | 'judge';
export type EvalStepKey = 'brief' | 'matrix' | 'fanout' | 'evaluate' | 'promote';

/**
 * Editorial architectural cards for Section #made ("多模态 AIGC 实验与评测矩阵").
 * Restrained monochrome/hairline Swiss-grid instrumentation grounded in real AI Creative Lab internals.
 */
export function EvalReelCard({ kind }: { kind: EvalReelKind }) {
  const isZh = useLang().lang === 'zh-CN';

  if (kind === 'providers') {
    const routes = [
      {
        name: 'Responses API',
        badge: '1M CTX',
        meta: isZh ? 'DeepSeek-V4.1 · Effort low→max' : 'DeepSeek-V4.1 · Effort low→max',
        metric: '98% cache',
      },
      {
        name: 'MiniMax H3 / Omni 1.2',
        badge: 'VIDEO',
        meta: isZh ? '首尾帧约束 · 720p 局部编辑' : 'Keyframe lock · 720p in-place edit',
        metric: 'Idempotent',
      },
      {
        name: 'Images API Grid',
        badge: 'IMAGE',
        meta: isZh ? '16px 网格画幅 · 零隐式裁切' : '16px grid · strict aspect parity',
        metric: 'Exact ratio',
      },
      {
        name: 'Multi-Provider Pool',
        badge: 'ROUTER',
        meta: isZh ? 'OpenAI · Gemini · DeepSeek 并发' : 'OpenAI · Gemini · DeepSeek fan-out',
        metric: 'Shared base',
      },
    ];
    return (
      <div className="ls-eval-card">
        <div className="ls-eval-card-head">
          <span className="ls-eval-tag">01 / INFERENCE ROUTING</span>
          <strong>{isZh ? '异构模型与模态路由' : 'Heterogeneous Model Routing'}</strong>
        </div>
        <ul className="ls-eval-spec-list">
          {routes.map(item => (
            <li key={item.name}>
              <div className="ls-eval-spec-top">
                <span className="ls-eval-name">{item.name}</span>
                <span className="ls-eval-badge">{item.badge}</span>
              </div>
              <div className="ls-eval-spec-sub">
                <span>{item.meta}</span>
                <em>{item.metric}</em>
              </div>
            </li>
          ))}
        </ul>
        <p className="ls-eval-foot">
          {isZh ? '统一基线并发调度 · Prompt Cache 与幂等恢复可审计' : 'Unified dispatch with auditable cache hits & idempotent recovery'}
        </p>
      </div>
    );
  }

  if (kind === 'harnesses') {
    const layers = [
      {
        title: 'Codex App Server',
        tag: 'PROCESS',
        detail: isZh ? '每工作区独立进程 · workspace-write 隔离' : 'Dedicated per-workspace process · isolated',
      },
      {
        title: 'platform_tools MCP',
        tag: 'TOOL BUS',
        detail: isZh ? '统一挂载媒体、Shell 与画布工具链' : 'Unified media, shell & canvas tool bus',
      },
      {
        title: 'Side Chat Fork',
        tag: 'BRANCH',
        detail: isZh ? 'thread/fork 旁路追问 · 零污染主上下文' : 'thread/fork side exploration · zero pollution',
      },
      {
        title: 'Open Intelligent UI',
        tag: 'GEN UI',
        detail: isZh ? '@openuidev/react-lang 流式交互组件' : '@openuidev/react-lang streaming UI',
      },
    ];
    return (
      <div className="ls-eval-card">
        <div className="ls-eval-card-head">
          <span className="ls-eval-tag">02 / AGENT HARNESS</span>
          <strong>{isZh ? '沙箱运行时与 MCP 总线' : 'Sandbox Runtime & MCP Bus'}</strong>
        </div>
        <div className="ls-eval-stack">
          {layers.map(layer => (
            <div className="ls-eval-box" key={layer.title}>
              <div className="ls-eval-box-top">
                <strong>{layer.title}</strong>
                <span>{layer.tag}</span>
              </div>
              <p className="ls-eval-box-desc">{layer.detail}</p>
            </div>
          ))}
        </div>
        <p className="ls-eval-foot">
          {isZh ? '文件系统与工具上下文物理隔离 · 杜绝跨分支状态串扰' : 'Physical workspace isolation with zero cross-branch state leakage'}
        </p>
      </div>
    );
  }

  if (kind === 'routes') {
    const strategies = [
      { code: 'L0', title: isZh ? '关闭 · 单路径直出' : 'Off · Direct Pass', note: isZh ? '低延迟基准线' : 'Low-latency baseline' },
      { code: 'L1', title: isZh ? '标准 · 显式变量矩阵' : 'Standard · Matrix', note: isZh ? '多路线并行对照' : 'Controlled parallel routes' },
      { code: 'L2', title: isZh ? '深度 · 多轮剪枝收敛' : 'Deep · Multi-Round', note: isZh ? '高推理投入 + 原子分叉' : 'Max effort + atomic fork' },
    ];
    return (
      <div className="ls-eval-card">
        <div className="ls-eval-card-head">
          <span className="ls-eval-tag">03 / EXPLORATION DAG</span>
          <strong>{isZh ? '科学探索与并行拓扑' : 'Scientific Exploration DAG'}</strong>
        </div>
        <div className="ls-eval-mini-dag" aria-hidden="true">
          <svg viewBox="0 0 220 84" className="ls-eval-mini-svg">
            <rect x="4" y="28" width="46" height="26" rx="4" fill="#141820" stroke="rgba(147,197,253,0.45)" />
            <text x="27" y="44" textAnchor="middle" className="ls-mini-txt-accent">BRIEF</text>
            <path d="M 50 41 L 72 41 L 72 15 L 92 15" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.1" />
            <path d="M 50 41 L 92 41" fill="none" stroke="rgba(147,197,253,0.75)" strokeWidth="1.3" />
            <path d="M 50 41 L 72 41 L 72 67 L 92 67" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.1" />
            <rect x="92" y="4" width="54" height="22" rx="4" fill="#12151a" stroke="rgba(255,255,255,0.16)" />
            <text x="119" y="18" textAnchor="middle" className="ls-mini-txt">R1 Direct</text>
            <rect x="92" y="30" width="54" height="22" rx="4" fill="#141923" stroke="rgba(147,197,253,0.52)" />
            <text x="119" y="44" textAnchor="middle" className="ls-mini-txt-accent">R2 Pipe</text>
            <rect x="92" y="56" width="54" height="22" rx="4" fill="#12151a" stroke="rgba(255,255,255,0.16)" />
            <text x="119" y="70" textAnchor="middle" className="ls-mini-txt">R3 Frame</text>
            <path d="M 146 41 L 168 41" fill="none" stroke="rgba(147,197,253,0.75)" strokeWidth="1.3" />
            <rect x="168" y="28" width="48" height="26" rx="4" fill="#12161d" stroke="rgba(255,255,255,0.22)" />
            <text x="192" y="44" textAnchor="middle" className="ls-mini-txt">FORK</text>
          </svg>
        </div>
        <div className="ls-eval-branches">
          {strategies.map(item => (
            <div className="ls-eval-branch" key={item.code}>
              <div className="ls-eval-branch-head">
                <span className="ls-eval-code">{item.code}</span>
                <strong>{item.title}</strong>
              </div>
              <p>{item.note}</p>
            </div>
          ))}
        </div>
        <p className="ls-eval-foot">
          {isZh ? '支持局部节点重跑、跨轮依赖与原子剪枝' : 'Scoped node retry, cross-turn edges & atomic pruning'}
        </p>
      </div>
    );
  }

  if (kind === 'arena') {
    const telemetry: [string, string, string][] = [
      ['TTFT Overhead', '0 ms', isZh ? '非阻塞旁路采集' : 'Non-blocking tap'],
      ['B1 Narrative', isZh ? '4 阶段语义' : '4-Stage Flow', isZh ? '创作者实时可读' : 'Creator readable'],
      ['B2 Engine DAG', 'Span Tree', 'reasoning · shell · mcp'],
      ['Langfuse Ledger', '$0.0092', isZh ? '245k 缓存命中 (98%)' : '245k cached (98%)'],
    ];
    return (
      <div className="ls-eval-card">
        <div className="ls-eval-card-head">
          <span className="ls-eval-tag">04 / SIDEBAND TELEMETRY</span>
          <strong>{isZh ? 'B2/B1 双视角轨迹与账本' : 'B2/B1 Trace & Cost Ledger'}</strong>
        </div>
        <dl className="ls-eval-ledger">
          {telemetry.map(([label, value, sub]) => (
            <div key={label}>
              <div className="ls-eval-ledger-top">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
              <span className="ls-eval-ledger-sub">{sub}</span>
            </div>
          ))}
        </dl>
        <p className="ls-eval-foot">
          {isZh ? '同一条轨迹兼顾业务叙事与工程审计，费用与水位透明' : 'One trace bridges product clarity with span-level engineering audit'}
        </p>
      </div>
    );
  }

  const checks: [string, string][] = [
    ['AST / Typecheck', 'PASS · 0 ERR'],
    ['Viewport 1440 / 390', 'VERIFIED'],
    ['Runtime Console', '0 UNCAUGHT'],
    ['LLM Rubric Review', '96 / 100'],
    ['Skill Distillation', '@TASTE-SKILL'],
  ];
  return (
    <div className="ls-eval-card">
      <div className="ls-eval-card-head">
        <span className="ls-eval-tag">05 / DUAL-TRACK JUDGE</span>
        <strong>{isZh ? '确定性校验与资产沉淀' : 'Deterministic QC & Skills'}</strong>
      </div>
      <div className="ls-eval-verdict-bar">
        <span>GATE STATUS</span>
        <b>ALL CHECKS PASSED</b>
      </div>
      <dl className="ls-eval-scorecard">
        {checks.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="ls-eval-foot">
        {isZh ? '确定性门禁兜底交付 · 胜出方案一键沉淀为团队 Skill' : 'Deterministic gates protect quality; winners distill into team Skills'}
      </p>
    </div>
  );
}

/**
 * Sticky 5-stage architectural wireframes for Section #models ("实验编排与收敛闭环").
 */
export function EvalStepStage({ stepKey, active }: { stepKey: EvalStepKey; active: boolean }) {
  const isZh = useLang().lang === 'zh-CN';

  return (
    <div className={`ls-step-stage ${active ? 'is-active' : ''}`}>
      {stepKey === 'brief' && (
        <div className="ls-stage-inner">
          <span className="ls-eval-tag">01 / SHARED BASELINE &amp; EXPLORATION DEPTH</span>
          <h4>{isZh ? '固定统一基线，选择科学探索深度' : 'Pin one baseline & set exploration depth'}</h4>
          <div className="ls-stage-prompt">
            {isZh
              ? '目标：基于同一份交互需求与参考视觉，并行生成 WebGL 粒子方案与 Canvas 2D 多层方案，要求通过双视口无报错验收并挂载 @anti-ai-slop 品味规范。'
              : 'Brief: Race a WebGL shader build against a layered Canvas 2D build from the same spec, enforcing zero-error dual-viewport verification and @anti-ai-slop restraint.'}
          </div>
          <div className="ls-stage-mode-row">
            <div className="ls-stage-mode-item">
              <span>OFF</span>
              <small>{isZh ? '单路径直出' : 'Single pass'}</small>
            </div>
            <div className="ls-stage-mode-item is-selected">
              <span>STANDARD · ACTIVE</span>
              <small>{isZh ? '3 路线对照矩阵' : '3-route matrix'}</small>
            </div>
            <div className="ls-stage-mode-item">
              <span>DEEP</span>
              <small>{isZh ? '高推理 + 多轮剪枝' : 'Max effort + prune'}</small>
            </div>
          </div>
          <div className="ls-stage-kv-row">
            <span>{isZh ? '上下文水位' : 'Context'} <b>252k / 996k</b></span>
            <span>{isZh ? '缓存前缀' : 'Prefix Cache'} <b>Locked</b></span>
            <span>{isZh ? '品味约束' : 'Skill'} <b>@anti-ai-slop</b></span>
          </div>
        </div>
      )}

      {stepKey === 'matrix' && (
        <div className="ls-stage-inner">
          <span className="ls-eval-tag">02 / EXPLICIT VARIABLE MATRIX</span>
          <h4>{isZh ? '显式声明 Provider × Harness × 策略维度' : 'Declare Provider × Harness × Strategy axes'}</h4>
          <div className="ls-stage-table">
            <div className="ls-stage-tr is-head">
              <span>{isZh ? '变量维度' : 'Axis'}</span>
              <span>{isZh ? '调度目标' : 'Target'}</span>
              <span>{isZh ? '隔离 / 策略' : 'Isolation / Mode'}</span>
            </div>
            <div className="ls-stage-tr">
              <strong>Reasoning</strong>
              <span>DeepSeek-V4.1-Flash</span>
              <em>Responses API · high</em>
            </div>
            <div className="ls-stage-tr">
              <strong>Agent Harness</strong>
              <span>Codex App Server</span>
              <em>workspace-write + MCP</em>
            </div>
            <div className="ls-stage-tr">
              <strong>Media Engine</strong>
              <span>MiniMax H3 · Omni 1.2</span>
              <em>Idempotency-Key</em>
            </div>
            <div className="ls-stage-tr">
              <strong>Strategy Axis</strong>
              <span>{isZh ? 'WebGL vs Canvas 2D' : 'WebGL vs Canvas 2D'}</span>
              <em>{isZh ? '显式对照分支' : 'Controlled fork'}</em>
            </div>
          </div>
        </div>
      )}

      {stepKey === 'fanout' && (
        <div className="ls-stage-inner">
          <span className="ls-eval-tag">03 / PARALLEL SANDBOXES &amp; SIDEBAND TRACE</span>
          <h4>{isZh ? '独立工作区并发执行 · 零 TTFT 损耗旁路观测' : 'Parallel isolated workspaces with zero-TTFT telemetry'}</h4>
          <div className="ls-stage-lanes">
            {[
              { name: isZh ? 'Branch A · WebGL2 Shader + GLSL 粒子' : 'Branch A · WebGL2 Shader + GLSL', stat: 'shell.exec · 9.4s · 98% cached', pct: '92%' },
              { name: isZh ? 'Branch B · Canvas 2D 多层视差雪景' : 'Branch B · Canvas 2D Parallax', stat: 'preview.html · 11.2s · 100/100', pct: '100%' },
              { name: isZh ? 'Side Chat · 局部着色器性能追问' : 'Side Chat · Shader perf fork', stat: 'thread/fork · isolated ctx', pct: '100%' },
            ].map(lane => (
              <div className="ls-stage-lane" key={lane.name}>
                <div className="ls-stage-lane-head">
                  <span>{lane.name}</span>
                  <em>{lane.stat}</em>
                </div>
                <div className="ls-stage-bar"><i style={{ width: lane.pct }} /></div>
              </div>
            ))}
          </div>
          <div className="ls-stage-telemetry-strip">
            <span>SIDEBAND BUS</span>
            <code>B2 DAG + B1 Narrative · Langfuse $0.0092 · 0ms TTFT</code>
          </div>
        </div>
      )}

      {stepKey === 'evaluate' && (
        <div className="ls-stage-inner">
          <span className="ls-eval-tag">04 / FULLSCREEN ARENA &amp; DUAL-TRACK JUDGE</span>
          <h4>{isZh ? '全屏并排检视 + 确定性门禁与成本账本' : 'Fullscreen side-by-side + deterministic judge'}</h4>
          <div className="ls-stage-compare">
            <div className="ls-stage-card is-best">
              <div className="ls-stage-card-head">
                <strong>Branch A · WebGL GPU</strong>
                <b>100</b>
              </div>
              <ul className="ls-stage-check-list">
                <li><span>AST / Typecheck</span><em>PASS</em></li>
                <li><span>1440×900 · 390×844</span><em>PASS</em></li>
                <li><span>WebGL Fallback</span><em>VERIFIED</em></li>
              </ul>
            </div>
            <div className="ls-stage-card">
              <div className="ls-stage-card-head">
                <strong>Branch B · Canvas 2D</strong>
                <b>100</b>
              </div>
              <ul className="ls-stage-check-list">
                <li><span>AST / Typecheck</span><em>PASS</em></li>
                <li><span>1440×900 · 390×844</span><em>PASS</em></li>
                <li><span>Frame Budget</span><em>120 FPS</em></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {stepKey === 'promote' && (
        <div className="ls-stage-inner">
          <span className="ls-eval-tag">05 / PROMOTE, PRUNE OR DISTILL SKILL</span>
          <h4>{isZh ? '交付胜出产物，或将验证范式沉淀为团队 Skill' : 'Ship verified output or distill into a team Skill'}</h4>
          <div className="ls-eval-verdict-bar">
            <span>CONVERGENCE</span>
            <b>BRANCH A VERIFIED · 3/3 OBJECTIVE GATES</b>
          </div>
          <ul className="ls-stage-actions">
            <li><span>01</span>{isZh ? '导出可运行产物 + 完整 B2/B1 轨迹与 Langfuse 成本账本' : 'Export artifact + full B2/B1 trace & Langfuse ledger'}</li>
            <li><span>02</span>{isZh ? '对任意 DAG 节点执行原子剪枝，保留上下文发起二轮分叉' : 'Atomic DAG prune & fork round 2 from any verified node'}</li>
            <li><span>03</span>{isZh ? '将审美约束与工程架构提炼为可 @ 挂载的团队级 Skill' : 'Distill taste rules & architecture into a mountable Skill'}</li>
          </ul>
        </div>
      )}
    </div>
  );
}
