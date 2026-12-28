import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ExternalLink, GitBranch, History, LoaderCircle, Play, RefreshCw, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { pruneSupersededFailedRuns } from './experiment-status';
import type { AgentMessageAction } from '../shared/agent-message';
import type { ExperimentGraph, ExperimentOperation, ExperimentRun } from '../shared/experiment';
import { activeExperimentProposal, defaultExperimentPolicy, experimentLevel, experimentLevels, experimentRoutePrompt, normalizeExperimentPolicy, routeReadinessLabels, type AgentTurnAction, type ExperimentPolicy, type ExperimentProposal, type ExperimentRoute } from '../shared/experiment-planning';

type Mutate = (operation: ExperimentOperation) => Promise<ExperimentGraph | undefined>;
export function ExperimentPolicyControl({ graph, busy, mutate }: { graph: ExperimentGraph; busy: boolean; mutate: Mutate }) {
  const policy = normalizeExperimentPolicy(graph.policy);
  const [level, setLevel] = useState(policy.level);
  const [enabled, setEnabled] = useState(policy.enabled);
  const saving = useRef(false);
  const labelId = useId(), hintId = useId();
  useEffect(() => { setLevel(policy.level); setEnabled(policy.enabled); }, [policy.level, policy.enabled]);
  const save = async (next: ExperimentPolicy) => {
    if (busy || saving.current) return;
    saving.current = true;
    const updated = await mutate({ op: 'policy', policy: next });
    if (!updated) { setLevel(policy.level); setEnabled(policy.enabled); }
    saving.current = false;
  };
  const toggleEnabled = (nextEnabled: boolean) => {
    setEnabled(nextEnabled);
    void save({ ...policy, enabled: nextEnabled });
  };
  const commitLevel = () => { if (enabled && level !== policy.level) void save(defaultExperimentPolicy(level, true)); };
  const preset = experimentLevel(level);
  const sliderIndex = experimentLevels.findIndex(item => item.level === preset.level);
  return <section className={`lab-experiment-policy${enabled ? '' : ' is-fast-mode'}`} aria-labelledby={labelId}>
    <div className="lab-policy-heading">
      <SlidersHorizontal size={15} />
      <strong id={labelId}>科学探索</strong>
      <span>{enabled ? preset.title : '已关闭 · 快速出结果'}</span>
      <label className="lab-policy-toggle" title={enabled ? '关闭科学探索以快速出结果' : '开启科学探索以对比多条路线'}>
        <input type="checkbox" checked={enabled} disabled={busy} onChange={event => toggleEnabled(event.target.checked)} />
        <span>{enabled ? '开启' : '关闭'}</span>
      </label>
    </div>
    {enabled ? <>
      <div className="lab-policy-slider">
        <input type="range" min={0} max={experimentLevels.length - 1} step={1} value={sliderIndex} disabled={busy} aria-labelledby={labelId} aria-describedby={hintId} aria-valuetext={`${preset.name}，${preset.title}`} onChange={event => setLevel(experimentLevels[Number(event.target.value)].level)} onPointerUp={commitLevel} onBlur={commitLevel} onKeyUp={event => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) commitLevel(); }} />
        <div className="lab-policy-stops">{experimentLevels.map(item => <button type="button" key={item.level} aria-pressed={level === item.level} disabled={busy} onClick={() => { setLevel(item.level); if (item.level !== policy.level) void save(defaultExperimentPolicy(item.level, true)); }}>{item.name}</button>)}</div>
      </div>
      <p id={hintId}>{preset.description}</p>
      <details className="lab-policy-options"><summary>执行方式<ChevronDown size={12} /></summary><div>
        <label>路线决策<select value={policy.decision} disabled={busy} onChange={event => void save({ ...policy, decision: event.target.value as ExperimentPolicy['decision'] })}><option value="auto">Agent 自动选一条</option><option value="choose">由我选择，可多选</option></select></label>
        <label>每次最多选择<select value={policy.maxRoutes} disabled={busy} onChange={event => void save({ ...policy, maxRoutes: Number(event.target.value) })}>{[1, 2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count} 条路线</option>)}</select></label>
        <small>保存在当前空间，对下一次探索生效。日常问答与 A2UI 展示默认直接响应。</small>
      </div></details>
    </> : <p id={hintId}>已关闭科学探索：生图、问答等请求将跳过路线对比，直接快速出结果。</p>}
  </section>;
}

function RouteCard({ route, proposal, selected, focused, busy, limitReached, onToggle, onDraft, onExecution, graph }: {
  route: ExperimentRoute; proposal: ExperimentProposal; selected: boolean; focused?: boolean; busy: boolean; limitReached: boolean;
  onToggle: () => void; onDraft: (text: string) => void; onExecution: (result?: ExperimentRun) => void; graph: ExperimentGraph;
}) {
  const labelId = useId();
  const plan = graph.plans?.find(item => item.proposalId === proposal.id && item.routeId === route.id);
  const runs = graph.runs?.filter(run => run.planId === plan?.id) || [];
  const latestResult = [...runs].reverse().find(run => run.status === 'completed');
  const failure = pruneSupersededFailedRuns(runs).reverse().find(run => run.status === 'failed');
  const running = runs.some(run => run.status === 'running');
  const completed = runs.filter(run => run.status === 'completed').length;
  const prepare = () => onDraft(`请先准备路线「${route.title}」（proposalId：${proposal.id}，routeId：${route.id}）。\n目标：${proposal.brief.goal}\n待解决条件：${route.readinessReason}\n${route.requirements.join('\n')}\n先读取 get_creative，核实素材、依赖和执行能力，说明准备工作；不要直接提交生成。条件补齐后，使用 propose-routes 发布更新后的路线提案，保留其他仍适用的候选，让我重新选择。`);
  return <article className={`lab-route-card${selected ? ' is-selected' : ''}${focused ? ' is-focused' : ''}`} data-route-id={route.id} data-readiness={route.readiness}>
    <div className="lab-route-card-top"><label className="lab-route-choice"><input type="checkbox" checked={selected} disabled={busy || route.readiness !== 'ready' || (!selected && limitReached)} onChange={onToggle} aria-labelledby={labelId} /><span id={labelId}>{route.title}</span></label>{route.recommended && <span className="lab-route-recommended">推荐</span>}</div>
    <p className="lab-route-outcome">{route.expectedOutcome}</p>
    <p className="lab-route-description">{route.description}</p>
    <div className="lab-route-readiness" role="status">{running ? <LoaderCircle size={12} className="lab-spin" /> : completed > 0 || (selected && proposal.selectedRouteIds.includes(route.id)) ? <Check size={12} /> : <span className="lab-route-state-dot" />}<strong>{running ? '执行中' : completed > 0 ? '已完成' : routeReadinessLabels[route.readiness]}</strong><span>{completed > 0 ? `已产出 ${completed} 个成品，可在执行画布查看` : route.readinessReason}</span></div>
    {route.tradeoff && <p className="lab-route-tradeoff">取舍：{route.tradeoff}</p>}
    <details className="lab-route-details"><summary>查看步骤与方法来源<ChevronDown size={13} /></summary>
      <ol>{route.steps.map((step, index) => <li key={index}><strong>{step.title}</strong>{step.model && <span>{step.model}</span>}{step.description && <p>{step.description}</p>}{step.prompt && <details><summary>提示词与制作要求</summary><pre>{step.prompt}</pre></details>}{!!step.referenceIds.length && <small>{step.referenceIds.length} 张参考图</small>}</li>)}</ol>
      {!!route.requirements.length && <div className="lab-route-requirements"><strong>需要的条件</strong><ul>{route.requirements.map((requirement, index) => <li key={index}>{requirement}</li>)}</ul></div>}
      {!!route.sources.length && <div className="lab-route-sources"><strong>方法来源</strong>{route.sources.map((source, index) => source.url ? <a key={index} href={source.url} target="_blank" rel="noreferrer">{source.title}<ExternalLink size={11} /></a> : <span key={index} className={source.kind === 'builtin-skill' ? 'lab-route-skill-tag' : undefined}>{source.kind === 'builtin-skill' && <Sparkles size={11} aria-hidden="true" />}{source.kind === 'builtin-skill' ? `内置 Skill · ${source.title}` : source.title}</span>)}</div>}
    </details>
    {(route.readiness !== 'ready' || completed > 0) && <footer>{route.readiness !== 'ready' && <button type="button" disabled={busy} onClick={prepare}><Search size={12} />补齐条件</button>}{completed > 0 && <button type="button" className="lab-route-inline-cta" onClick={() => onExecution(latestResult)}><span>查看成品（{completed}）</span><ArrowRight size={12} aria-hidden="true" /></button>}</footer>}
    {failure && <div className="lab-route-failure"><strong>上次执行未完成</strong><p>{failure.error || '请查看执行记录，核对服务或环境后重试。'}</p></div>}
  </article>;
}

type ExperimentRoutesProps = {
  graph: ExperimentGraph; busy: boolean; mutate: Mutate; onDraft: (text: string) => void;
  onExecute?: (text: string) => void; onExecuteAction?: (action: AgentTurnAction, meta: AgentMessageAction) => void; onExecution: (result?: ExperimentRun) => void;
  focusProposalId?: string; focusRouteId?: string; embedded?: boolean;
};

export function ExperimentRoutes(props: ExperimentRoutesProps) {
  const { graph, focusProposalId } = props;
  const proposal = (focusProposalId ? graph.proposals?.find(item => item.id === focusProposalId) : undefined) || activeExperimentProposal(graph);
  if (proposal) return <ExperimentRouteBoard {...props} proposal={proposal} />;

  const { enabled } = normalizeExperimentPolicy(graph.policy);
  return <div className="lab-routes-empty">
    <GitBranch size={30} strokeWidth={1.4} aria-hidden="true" />
    <h2>{enabled ? '先拆解路线，再动手创作' : '方向明确，直接开始'}</h2>
    <p>{enabled
      ? '在左侧说出你的想法，或直接附上参考素材。Agent 会整理出不同方向的方案、预期效果与取舍，方便你单选或并行对比。'
      : '在左侧输入需求或上传参考素材，Agent 会跳过路线对比，直接进入生成与执行。'}</p>
    <span>{enabled
      ? '例如：「给凌晨书店做两版海报，一版街头纪实，一版双色版画」'
      : '如需先对比多套方案，可在右上角开启「科学探索」。'}</span>
  </div>;
}

function ExperimentRouteBoard({ graph, busy, mutate, onDraft, onExecute, onExecuteAction, onExecution, proposal, focusRouteId, embedded }: ExperimentRoutesProps & { proposal: ExperimentProposal }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>(proposal.selectedRouteIds);
  const [submitting, setSubmitting] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const submittingRef = useRef(false);
  const selectionKey = proposal.selectedRouteIds.join(',');
  useEffect(() => setSelected(proposal.selectedRouteIds), [proposal.id, selectionKey]);
  useEffect(() => setPromptExpanded(false), [proposal.id]);
  useEffect(() => {
    if (!focusRouteId || !boardRef.current) return;
    const target = boardRef.current.querySelector<HTMLElement>(`[data-route-id="${focusRouteId.replace(/"/g, '\\"')}"]`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusRouteId, proposal.id]);
  const completedRouteIds = new Set(
    proposal.routes
      .filter(route => {
        const plan = graph.plans?.find(item => item.proposalId === proposal.id && item.routeId === route.id);
        if (!plan) return false;
        const planRuns = graph.runs?.filter(run => run.planId === plan.id) || [];
        return planRuns.some(run => run.status === 'completed');
      })
      .map(route => route.id),
  );
  const pendingSelected = selected.filter(id => !completedRouteIds.has(id));
  const allSelectedCompleted = selected.length > 0 && pendingSelected.length === 0;
  const locked = busy || submitting;
  const changed = [...selected].sort().join(',') !== [...proposal.selectedRouteIds].sort().join(',');
  const start = async () => {
    if (!selected.length || locked || submittingRef.current) return;
    if (allSelectedCompleted) {
      onExecution();
      return;
    }
    const routesToRun = pendingSelected.length > 0 ? pendingSelected : selected;
    submittingRef.current = true; setSubmitting(true);
    try {
      const updated = await mutate({ op: 'select-routes', proposalId: proposal.id, routeIds: selected });
      const next = updated && activeExperimentProposal(updated);
      if (!updated || !next) return;
      const chosenRoutes = routesToRun.map(id => next.routes.find(route => route.id === id)).filter((route): route is ExperimentRoute => !!route);
      const routeNames = chosenRoutes.map(route => route.title);
      const title = routeNames.length === 1
        ? `执行路线：${routeNames[0]}`
        : routeNames.length > 1
          ? `执行 ${routeNames.length} 条路线：${routeNames.join(' / ')}`
          : '执行实验台选定路线';
      const meta: AgentMessageAction = {
        kind: 'execute-routes',
        title,
        summary: routeNames.join('、') || undefined,
        proposalId: next.id,
        routeIds: routesToRun,
      };
      onExecution();
      if (onExecuteAction) onExecuteAction({ type: 'execute-routes', expectedRevision: updated.revision, proposalId: next.id, routeIds: routesToRun }, meta);
      else {
        const prompt = experimentRoutePrompt(next, updated.plans || []);
        if (onExecute) onExecute(prompt); else onDraft(prompt);
      }
    } finally { submittingRef.current = false; setSubmitting(false); }
  };
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.shiftKey && !event.altKey) {
        const target = event.target;
        if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
        if (!selected.length || locked) return;
        event.preventDefault();
        void startRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected.length, locked]);
  const explore = () => {
    const existingTitles = proposal.routes.map(route => route.title).join('、');
    const prompt = `请为这次目标换一批更有差异化的路线方案（proposalId：${proposal.id}）。\n原始要求：${proposal.brief.originalPrompt}${existingTitles ? `\n当前已有方案（请避免重复相似方向）：${existingTitles}` : ''}\n读取当前空间的实验设置，从目标与约束出发，提出与现有方案在构图、风格或方法上有实质差异的新路线。优先复用当前空间 Skill 与成功案例，存在缺口再检索相关 GitHub Skill 或开源项目，记录真实来源、素材和环境条件。使用 propose-routes 保存完整的新提案，等待我选择，不提交生成。`;
    if (onExecute) onExecute(prompt);
    else onDraft(prompt);
  };
  const primaryLabel = allSelectedCompleted
    ? '查看已完成成品'
    : onExecute || onExecuteAction
      ? (pendingSelected.length < selected.length ? '执行新增路线' : '执行所选路线')
      : '将所选路线填入对话';
  const primaryHint = !submitting && selected.length > 0
    ? (allSelectedCompleted ? '⌘↵' : `${pendingSelected.length} 条 · ⌘↵`)
    : '';
  const proposals = graph.proposals || [];
  const longOriginalPrompt = embedded && proposal.brief.originalPrompt.length > 90;
  return <div ref={boardRef} className={`lab-routes-board${embedded ? ' is-embedded' : ''}`}>
    {!embedded && proposals.length > 1 && (
      <nav className="lab-proposal-history" aria-label="历史路线提案回溯">
        <span className="lab-proposal-history-label"><History size={13} aria-hidden="true" />提案历史（{proposals.length}）</span>
        <div className="lab-proposal-history-list">
          {proposals.map((item, idx) => {
            const active = item.id === proposal.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`lab-proposal-chip${active ? ' is-active' : ''}`}
                aria-pressed={active}
                disabled={locked || active}
                title={`${item.brief.goal}（已选 ${item.selectedRouteIds.length}/${item.routes.length} 条）`}
                onClick={() => void mutate({ op: 'switch-proposal', proposalId: item.id })}
              >
                <strong>#{idx + 1}</strong>
                <span>{item.brief.goal}</span>
                <small>{item.selectedRouteIds.length}/{item.routes.length}</small>
              </button>
            );
          })}
        </div>
      </nav>
    )}
    <header className="lab-routes-brief">
      <div>
        <h2>{proposal.brief.goal}</h2>
        <p className={`lab-routes-original-prompt${longOriginalPrompt && !promptExpanded ? ' is-clamped' : ''}`}>原始灵感：{proposal.brief.originalPrompt}</p>
        {longOriginalPrompt && (
          <button type="button" className="lab-routes-prompt-toggle" onClick={() => setPromptExpanded(v => !v)}>
            {promptExpanded ? '收起灵感' : '展开全部灵感'}
          </button>
        )}
      </div>
      <div className="lab-routes-brief-actions">
        <button type="button" className="lab-primary" disabled={locked} onClick={explore}><RefreshCw size={13} aria-hidden="true" /><span>换一批方案</span></button>
        {!embedded && selected.length > 0 && <button type="button" className="lab-primary" disabled={locked} onClick={() => void start()} title={`${primaryLabel}（⌘↵）`}>{submitting ? <LoaderCircle size={14} className="lab-spin" /> : allSelectedCompleted ? <ArrowRight size={14} /> : <Play size={14} />}<span>{primaryLabel}</span>{primaryHint && <span className="lab-btn-hint" aria-hidden="true">{primaryHint}</span>}</button>}
      </div>
      {(proposal.brief.assumptions.length > 0 || proposal.brief.constraints.length > 0) && <details><summary>当前理解与创作约束<ChevronDown size={12} /></summary>{proposal.brief.assumptions.length > 0 && <div><strong>当前理解</strong><ul>{proposal.brief.assumptions.map((value, index) => <li key={index}>{value}</li>)}</ul></div>}{proposal.brief.constraints.length > 0 && <div><strong>创作约束</strong><ul>{proposal.brief.constraints.map((value, index) => <li key={index}>{value}</li>)}</ul></div>}<button type="button" disabled={locked} onClick={() => onDraft(`我想调整这次路线提案的目标或约束（proposalId：${proposal.id}）。\n原始要求：${proposal.brief.originalPrompt}\n调整为：`)}>调整理解</button></details>}
    </header>
    <div className="lab-route-families">{proposal.families.map(family => {
      const routes = proposal.routes.filter(route => route.familyId === family.id);
      if (!routes.length) return null;
      return <section className="lab-route-family" key={family.id}><header><GitBranch size={16} /><div><h3>{family.title}</h3>{family.description && <p>{family.description}</p>}</div><span>{routes.length} 条路线</span></header><div className="lab-route-options">{routes.map(route => <RouteCard key={route.id} route={route} proposal={proposal} graph={graph} selected={selected.includes(route.id)} focused={focusRouteId === route.id} busy={locked} limitReached={proposal.policy.maxRoutes > 1 && selected.length >= proposal.policy.maxRoutes} onToggle={() => setSelected(current => current.includes(route.id) ? current.filter(value => value !== route.id) : proposal.policy.maxRoutes === 1 ? [route.id] : current.length < proposal.policy.maxRoutes ? [...current, route.id] : current)} onDraft={onDraft} onExecution={onExecution} />)}</div></section>;
    })}</div>
    <div className="lab-route-selection-dock">
      <div className="lab-route-selection" role="region" aria-label="当前已选路线操作栏">
        <div className="lab-route-selection-info">
          <span className="lab-route-selection-dot" aria-hidden="true" />
          <div className="lab-route-selection-copy">
            <strong>{selected.length ? `已选 ${selected.length} 条路线` : '勾选上方路线开始实验'}</strong>
            <span>{allSelectedCompleted ? '所选路线均已完成，可直接查看成品，或勾选其他未执行路线继续对比' : proposal.policy.decision === 'auto' && proposal.policy.maxRoutes === 1 ? 'Native 档已默认选定一条路线；点选其他方案可切换并在画布追加对照' : `本次最多 ${proposal.policy.maxRoutes} 条 · 各自保留独立结果`}{!allSelectedCompleted && changed && proposal.selectedRouteIds.length > 0 ? ' · 选择尚未保存' : ''}</span>
          </div>
        </div>
        <div className="lab-route-selection-actions">
          {!embedded && proposal.selectedRouteIds.length > 0 && !allSelectedCompleted && <button type="button" onClick={() => onExecution()}>查看执行画布<ArrowRight size={13} /></button>}
          <button type="button" className="lab-primary" disabled={locked || !selected.length} onClick={() => void start()} title={`${primaryLabel}（⌘↵）`}>
            {submitting ? <LoaderCircle size={14} className="lab-spin" /> : allSelectedCompleted ? <ArrowRight size={14} /> : <Play size={14} />}
            <span>{primaryLabel}</span>
            {primaryHint && <span className="lab-btn-hint" aria-hidden="true">{primaryHint}</span>}
          </button>
        </div>
      </div>
    </div>
  </div>;
}
