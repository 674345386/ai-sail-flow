import { memo, useId, useMemo, useState } from 'react';
import type { AgentWork, AgentWorkStep, AgentWorkStepKind } from '../../shared/agent-message';
import { computeCacheHitRate, formatCacheHitRate, formatCompactTokens } from '../../shared/token-usage';
import { formatFeedHeadline, normalizeStepLabel, URL_ONLY } from './work-summary-classifier';
import './agent-execution-diagram.css';

type DiagramLane = 'neutral' | 'blue' | 'teal' | 'amber' | 'anchor';

interface DiagramBranch {
  id: string;
  biz: string;
  dev: string;
  dur: string;
  detail?: string;
}

interface DiagramNode {
  id: string;
  kind: 'input' | 'think' | 'tool' | 'parallel' | 'amber' | 'anchor';
  lane: DiagramLane;
  bizShort: string;
  bizDesc: string;
  devLabel: string;
  devSub: string;
  dur: string;
  io: string;
  url?: string;
  branches?: DiagramBranch[];
}

export interface NormalizedWorkStep extends AgentWorkStep {
  kind: AgentWorkStepKind;
  text: string;
  isTransport: boolean;
}

interface AgentExecutionDiagramProps {
  work: AgentWork;
  steps: NormalizedWorkStep[];
  userPrompt?: string;
  priorContext?: string;
  english: boolean;
  running: boolean;
  hasReplyStarted: boolean;
  modelLabel?: string;
  effortLabel?: string;
  onOpenTrajectory?: () => void;
}

function trunc(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatStepMs(ms: number | undefined, english: boolean): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.max(10, Math.round(ms))}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return english ? `${mins}m${secs}s` : `${mins}m${secs}s`;
}

function isQcOrGuardStep(step: NormalizedWorkStep): boolean {
  const text = `${step.label} ${step.detail || ''}`;
  return /质检|校验|检查|重试|降级|裁判|QC|quality|judge|verify|retry|guard/i.test(text);
}

function isToolLike(kind: AgentWorkStepKind): boolean {
  return kind === 'tool' || kind === 'search' || kind === 'fetch' || kind === 'command';
}

function devKindTag(kind: AgentWorkStepKind, rawLabel: string): string {
  const clean = normalizeStepLabel(rawLabel).replace(/[…]+$/, '').trim();
  switch (kind) {
    case 'search': return 'webSearch';
    case 'fetch': return 'fetch_webpage';
    case 'command': return 'shell.exec';
    case 'think': return 'item/reasoning';
    case 'reply': return 'SSE Stream';
    case 'status': return 'runtime.init';
    case 'tool':
    default:
      return clean || 'mcpToolCall';
  }
}

function lanePalette(lane: DiagramLane) {
  switch (lane) {
    case 'blue':   return { fill: '#eff6ff', stroke: '#3b82f6', title: '#1d4ed8', sub: '#1e40af' };
    case 'teal':   return { fill: '#f0fdfa', stroke: '#5eead4', title: '#0f766e', sub: '#115e59' };
    case 'amber':  return { fill: '#fffbeb', stroke: '#f59e0b', title: '#92400e', sub: '#b45309' };
    case 'anchor': return { fill: '#1e3a8a', stroke: '#1e3a8a', title: '#ffffff', sub: '#bfdbfe' };
    default:       return { fill: '#f8fafc', stroke: '#cbd5e1', title: '#1e293b', sub: '#475569' };
  }
}

function buildDiagramNodes(
  work: AgentWork,
  steps: NormalizedWorkStep[],
  userPrompt: string | undefined,
  priorContext: string | undefined,
  english: boolean,
  running: boolean,
  hasReplyStarted: boolean,
): { nodes: DiagramNode[]; runningIdx: number } {
  const nodes: DiagramNode[] = [];
  const promptPreview = trunc(userPrompt || (english ? 'User request' : '用户指令输入'), 48);

  // 1. Entry Input Node (Neutral)
  const firstStepAt = steps[0]?.at ? Date.parse(steps[0].at) : Date.parse(work.startedAt);
  const startAt = Date.parse(work.startedAt);
  const initMs = Number.isFinite(firstStepAt) && Number.isFinite(startAt) && firstStepAt >= startAt
    ? firstStepAt - startAt
    : undefined;

  nodes.push({
    id: 'input',
    kind: 'input',
    lane: 'neutral',
    bizShort: english ? 'Understand' : '理解目标',
    bizDesc: promptPreview,
    devLabel: 'turn/start',
    devSub: steps.some(s => isToolLike(s.kind)) ? 'mcp=on · agent' : 'route=qa · fast',
    dur: initMs !== undefined && initMs > 0 ? formatStepMs(initMs, english) : '0.1s',
    io: `IN  ${promptPreview}\nOUT startedAt=${work.startedAt.slice(11, 19)}`,
  });

  // 2. Middle Execution Nodes (Inside Dashed Runtime Boundary)
  const coreSteps = steps.filter(s => s.kind !== 'reply');
  const endTs = !running && work.finishedAt ? Date.parse(work.finishedAt) : undefined;

  let i = 0;
  while (i < coreSteps.length) {
    const step = coreSteps[i];
    const nextStep = coreSteps[i + 1];
    const sAt = Date.parse(step.at);
    const nAt = nextStep ? Date.parse(nextStep.at) : endTs;
    const stepMs = Number.isFinite(sAt) && nAt !== undefined && Number.isFinite(nAt) && nAt >= sAt ? nAt - sAt : undefined;

    // Group consecutive non-QC tool calls into a B2 Concurrent Fork (up to 2 displayed branches + overflow summary)
    if (isToolLike(step.kind) && !isQcOrGuardStep(step)) {
      const batch: { step: NormalizedWorkStep; ms?: number }[] = [{ step, ms: stepMs }];
      let j = i + 1;
      while (j < coreSteps.length && isToolLike(coreSteps[j].kind) && !isQcOrGuardStep(coreSteps[j])) {
        const bStep = coreSteps[j];
        const bNext = coreSteps[j + 1];
        const bAt = Date.parse(bStep.at);
        const bnAt = bNext ? Date.parse(bNext.at) : endTs;
        const bMs = Number.isFinite(bAt) && bnAt !== undefined && Number.isFinite(bnAt) && bnAt >= bAt ? bnAt - bAt : undefined;
        batch.push({ step: bStep, ms: bMs });
        j++;
      }

      if (batch.length >= 2) {
        const totalMs = batch.reduce((acc, item) => acc + (item.ms || 0), 0);
        const topTwo = batch.slice(0, 2);
        const extraCount = batch.length - 2;
        const branches: DiagramBranch[] = topTwo.map((item, bIdx) => {
          const headline = formatFeedHeadline(item.step, english, userPrompt, priorContext)
            || normalizeStepLabel(item.step.label).replace(/[…]+$/, '');
          return {
            id: `${item.step.itemId || item.step.at}-${bIdx}`,
            biz: trunc(headline, 10),
            dev: trunc(devKindTag(item.step.kind, item.step.label), 16),
            dur: item.ms !== undefined ? formatStepMs(item.ms, english) : (running && j >= coreSteps.length ? 'RUN' : '—'),
            detail: item.step.detail,
          };
        });
        if (extraCount > 0 && branches[1]) {
          branches[1].biz = `${trunc(branches[1].biz, 7)} +${extraCount}`;
        }

        nodes.push({
          id: `par-${i}`,
          kind: 'parallel',
          lane: 'teal',
          bizShort: english ? `Run ${batch.length} tools` : `并发执行 ${batch.length} 项工具`,
          bizDesc: batch.map(b => formatFeedHeadline(b.step, english, userPrompt, priorContext) || b.step.label).join(' · '),
          devLabel: `Parallel Batch (${batch.length})`,
          devSub: 'concurrent spans',
          dur: totalMs > 0 ? formatStepMs(totalMs, english) : (running && j >= coreSteps.length ? (english ? 'LIVE' : '执行中') : '—'),
          io: batch.map(b => `${devKindTag(b.step.kind, b.step.label)}  ${trunc(b.step.detail || b.step.label, 96)}`).join('\n'),
          branches,
        });
        i = j;
        continue;
      }
    }

    const headline = formatFeedHeadline(step, english, userPrompt, priorContext)
      || normalizeStepLabel(step.label).replace(/[…]+$/, '');
    const isQc = isQcOrGuardStep(step);
    const isThink = step.kind === 'think' || step.kind === 'status';
    const lane: DiagramLane = isQc ? 'amber' : isThink ? 'blue' : 'teal';
    const kind: DiagramNode['kind'] = isQc ? 'amber' : isThink ? 'think' : 'tool';
    const rawDetail = step.detail?.trim();
    const isUrl = Boolean(rawDetail && URL_ONLY.test(rawDetail));

    // Merge consecutive 'think' nodes so the horizontal DAG stays clean and scannable
    const prevNode = nodes.at(-1);
    if (kind === 'think' && prevNode?.kind === 'think') {
      prevNode.bizShort = trunc(headline || prevNode.bizShort, 12);
      prevNode.bizDesc = rawDetail || headline || prevNode.bizDesc;
      prevNode.io = rawDetail ? `${prevNode.io}\n${trunc(rawDetail, 140)}` : prevNode.io;
      if (stepMs !== undefined) prevNode.dur = formatStepMs(stepMs, english);
      i++;
      continue;
    }

    nodes.push({
      id: step.itemId || `step-${i}`,
      kind,
      lane,
      bizShort: trunc(headline || (isThink ? (english ? 'Reasoning' : '深度思考') : (english ? 'Tool call' : '调用工具')), 12),
      bizDesc: rawDetail || headline || step.text,
      devLabel: devKindTag(step.kind, step.label),
      devSub: trunc(rawDetail || step.label.replace(/[…]+$/, ''), 18),
      dur: stepMs !== undefined ? formatStepMs(stepMs, english) : (running && i === coreSteps.length - 1 ? (english ? 'LIVE' : '执行中') : '—'),
      io: `STEP ${devKindTag(step.kind, step.label)}\nDATA ${rawDetail || step.text}`,
      url: isUrl ? rawDetail : undefined,
    });
    i++;
  }

  // Cap middle nodes to keep horizontal SVG crisp & readable (max 3 middle columns => 5 columns total)
  const MAX_MIDDLE = 3;
  if (nodes.length - 1 > MAX_MIDDLE) {
    const inputNode = nodes[0]!;
    const middle = nodes.slice(1);
    const kept = [middle[0]!, ...middle.slice(-(MAX_MIDDLE - 1))];
    const dropped = middle.length - kept.length;
    if (dropped > 0 && kept[0]) {
      kept[0] = {
        ...kept[0],
        devSub: `${trunc(kept[0].devSub, 11)} (+${dropped})`,
      };
    }
    nodes.splice(0, nodes.length, inputNode, ...kept);
  }

  // 3. Terminal Anchor Node (Solid Dark Blue on completion/reply, Amber on failure/interruption)
  if (!running || hasReplyStarted) {
    const failed = work.status === 'failed';
    const interrupted = work.status === 'interrupted';
    const usage = work.usage && work.usage.inputTokens > 0 ? work.usage : undefined;
    const hitRate = usage ? computeCacheHitRate(usage.inputTokens, usage.cachedInputTokens) : null;
    const totalMs = work.finishedAt ? Math.max(0, Date.parse(work.finishedAt) - Date.parse(work.startedAt)) : undefined;

    nodes.push({
      id: 'terminal',
      kind: failed || interrupted ? 'amber' : 'anchor',
      lane: failed || interrupted ? 'amber' : 'anchor',
      bizShort: failed
        ? (english ? 'Failed' : '执行失败')
        : interrupted
          ? (english ? 'Stopped' : '已中断')
          : hasReplyStarted && running
            ? (english ? 'Streaming' : '流式交付')
            : (english ? 'Delivered' : '完成交付'),
      bizDesc: failed
        ? (work.error || (english ? 'Execution failed.' : '本轮执行遇到错误。'))
        : interrupted
          ? (english ? 'Stopped by user.' : '本轮执行已被停止。')
          : (english ? 'Response streamed to chat; trace synced asynchronously.' : '回答已流式交付至对话区，完整轨迹异步归档。'),
      devLabel: failed ? 'turn/failed' : interrupted ? 'turn/interrupted' : 'SSE Stream',
      devSub: usage
        ? `Cache ${formatCacheHitRate(hitRate)} · ${formatCompactTokens(usage.outputTokens)} out`
        : (hasReplyStarted && running ? 'streaming tokens' : 'trace completed'),
      dur: totalMs !== undefined ? formatStepMs(totalMs, english) : (running ? 'LIVE' : '—'),
      io: usage
        ? `USAGE input=${usage.inputTokens.toLocaleString()} · cached=${usage.cachedInputTokens.toLocaleString()} (${formatCacheHitRate(hitRate)}) · output=${usage.outputTokens.toLocaleString()}`
        : (work.error ? `ERROR ${work.error}` : 'OUT SSE stream complete · 0 SVG redraws during token output'),
    });
  }

  const runningIdx = running && !hasReplyStarted ? Math.max(0, nodes.length - 1) : -1;
  return { nodes, runningIdx };
}

function AgentExecutionDiagramInner({
  work,
  steps,
  userPrompt,
  priorContext,
  english,
  running,
  hasReplyStarted,
  modelLabel,
  effortLabel,
  onOpenTrajectory,
}: AgentExecutionDiagramProps) {
  const rawUid = useId();
  const markerPrefix = `ed-${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const { nodes, runningIdx } = useMemo(
    () => buildDiagramNodes(work, steps, userPrompt, priorContext, english, running, hasReplyStarted),
    [work, steps, userPrompt, priorContext, english, running, hasReplyStarted],
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const activeSelectedId = nodes.some(n => n.id === selectedId)
    ? selectedId
    : (nodes.at(-1)?.id || '');
  const selectedNode = nodes.find(n => n.id === activeSelectedId);

  const W = 700;
  const hasParallel = nodes.some(n => n.kind === 'parallel' && n.branches?.length);
  const H = hasParallel ? 194 : 158;
  const n = Math.max(1, nodes.length);
  const gap = n >= 5 ? 20 : 24;
  const padX = 12;
  const colW = Math.min(180, Math.floor((W - padX * 2 - gap * (n - 1)) / n));
  const totalTrackW = n * colW + (n - 1) * gap;
  const startX = Math.max(padX, Math.floor((W - totalTrackW) / 2));
  const midY = hasParallel ? 106 : 92;
  const topY = 70;
  const botY = 142;

  const hasTerminal = nodes.at(-1)?.id === 'terminal';
  const middleCount = nodes.length - 1 - (hasTerminal ? 1 : 0);
  const showBoundary = middleCount >= 1;
  const boundaryX = startX + colW + gap - 10;
  const boundaryW = middleCount * colW + Math.max(0, middleCount - 1) * gap + 20;
  const runtimeLabel = [modelLabel, effortLabel].filter(Boolean).join(' · ') || 'Agent Runtime';

  const usage = !running && work.usage && work.usage.inputTokens > 0 ? work.usage : undefined;
  const hitRate = usage ? computeCacheHitRate(usage.inputTokens, usage.cachedInputTokens) : null;

  return (
    <div className="ed-inline-inner">
      {/* Embedded B1 Business Narrative Ribbon */}
      <div className="ed-b1-ribbon-bar">
        <div className="ed-b1-ribbon" role="list" aria-label={english ? 'Execution steps' : '业务步骤叙事流'}>
          {nodes.map((node, idx) => {
            const isSel = node.id === activeSelectedId;
            const isRun = idx === runningIdx;
            const cls = [
              'ed-b1-chip',
              isSel ? 'is-selected' : '',
              isRun ? 'is-running' : '',
              node.lane === 'anchor' ? 'is-anchor' : '',
            ].filter(Boolean).join(' ');
            return (
              <span key={node.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {idx > 0 && <span className="ed-b1-arrow" aria-hidden="true">→</span>}
                <button
                  type="button"
                  className={cls}
                  onClick={() => setSelectedId(node.id)}
                  title={node.bizDesc}
                >
                  <span className="ed-b1-num">{idx + 1}</span>
                  <span>{node.bizShort}</span>
                </button>
              </span>
            );
          })}
        </div>
        <div className="ed-legend" aria-hidden="true">
          <span className="ed-legend-item"><i className="ed-legend-dot is-blue" />{english ? 'Think' : '推理'}</span>
          <span className="ed-legend-item"><i className="ed-legend-dot is-teal" />{english ? 'Tools' : '工具'}</span>
          <span className="ed-legend-item"><i className="ed-legend-dot is-amber" />{english ? 'Check' : '质检'}</span>
          <span className="ed-legend-item"><i className="ed-legend-dot is-anchor" />{english ? 'Deliver' : '交付'}</span>
        </div>
      </div>

      {/* Main B2 Horizontal Concurrent DAG Frame */}
      <div className="ed-diagram-stage">
        <svg
          className="ed-diagram-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={english ? 'Agent execution trace diagram' : 'Agent 执行轨迹架构图'}
        >
          <defs>
            <marker id={`${markerPrefix}-slate`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#94a3b8" />
            </marker>
            <marker id={`${markerPrefix}-blue`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#3b82f6" />
            </marker>
            <marker id={`${markerPrefix}-teal`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#0d9488" />
            </marker>
          </defs>

          {showBoundary && (
            <g>
              <rect
                x={boundaryX}
                y={10}
                width={boundaryW}
                height={H - 20}
                rx={10}
                fill="#f8fbff"
                stroke="#93c5fd"
                strokeWidth="1.3"
                strokeDasharray="5 4"
              />
              <text x={boundaryX + 10} y={25} fontSize="10.2" fontWeight="700" fill="#1d4ed8">
                {english ? 'Runtime · ' : 'AI 执行引擎 · '}
                <tspan fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight="600">
                  {trunc(runtimeLabel, 28)}
                </tspan>
              </text>
            </g>
          )}

          {/* Orthogonal Connectors (including 90-deg Fork & Merge for concurrent branches) */}
          {nodes.slice(0, -1).map((a, idx) => {
            const b = nodes[idx + 1]!;
            const x1 = startX + idx * (colW + gap) + colW;
            const x2 = x1 + gap - 2;
            const mx = x1 + gap / 2;
            const active = idx + 1 === runningIdx;
            const stroke = active ? '#3b82f6' : '#94a3b8';
            const mk = active ? 'blue' : 'slate';

            if (b.kind === 'parallel' && b.branches?.length) {
              const ts = active ? '#0d9488' : '#94a3b8';
              const tm = active ? 'teal' : 'slate';
              return (
                <g key={`edge-${a.id}-${b.id}`}>
                  <path
                    d={`M ${x1} ${midY} L ${mx} ${midY} L ${mx} ${topY} L ${x2} ${topY}`}
                    fill="none"
                    stroke={ts}
                    strokeWidth="1.4"
                    className={active ? 'ed-edge-active' : undefined}
                    markerEnd={`url(#${markerPrefix}-${tm})`}
                  />
                  <path
                    d={`M ${mx} ${midY} L ${mx} ${botY} L ${x2} ${botY}`}
                    fill="none"
                    stroke={ts}
                    strokeWidth="1.4"
                    className={active ? 'ed-edge-active' : undefined}
                    markerEnd={`url(#${markerPrefix}-${tm})`}
                  />
                </g>
              );
            }
            if (a.kind === 'parallel' && a.branches?.length) {
              return (
                <g key={`edge-${a.id}-${b.id}`}>
                  <path
                    d={`M ${x1} ${topY} L ${mx} ${topY} L ${mx} ${midY} L ${x2} ${midY}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="1.4"
                    className={active ? 'ed-edge-active' : undefined}
                    markerEnd={`url(#${markerPrefix}-${mk})`}
                  />
                  <path
                    d={`M ${x1} ${botY} L ${mx} ${botY} L ${mx} ${midY}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth="1.4"
                    className={active ? 'ed-edge-active' : undefined}
                  />
                </g>
              );
            }
            return (
              <path
                key={`edge-${a.id}-${b.id}`}
                d={`M ${x1} ${midY} L ${x2} ${midY}`}
                fill="none"
                stroke={stroke}
                strokeWidth="1.4"
                className={active ? 'ed-edge-active' : undefined}
                markerEnd={`url(#${markerPrefix}-${mk})`}
              />
            );
          })}

          {/* DAG Nodes: B1 Business Title on Top + B2 Engine Metadata Underneath */}
          {nodes.map((node, idx) => {
            const x = startX + idx * (colW + gap);
            const pal = lanePalette(node.lane);
            const isRun = idx === runningIdx;
            const isAnchor = node.lane === 'anchor';
            const isSel = node.id === activeSelectedId;

            if (node.kind === 'parallel' && node.branches?.length) {
              const ys = [39, 111];
              return (
                <g
                  key={node.id}
                  className={`ed-node-enter ed-clickable${isSel ? ' ed-selected' : ''}`}
                  onClick={() => setSelectedId(node.id)}
                >
                  {node.branches.slice(0, 2).map((br, bi) => {
                    const py = ys[bi]!;
                    return (
                      <g key={br.id}>
                        <rect
                          className={`ed-node-bg${isRun ? ' ed-node-running-rect' : ''}`}
                          x={x}
                          y={py}
                          width={colW}
                          height={62}
                          rx={7}
                          fill="#f0fdfa"
                          stroke="#5eead4"
                          strokeWidth={isRun ? 1.7 : 1.3}
                        />
                        {isRun && <circle cx={x + 10} cy={py + 16} r={2.8} fill="#0d9488" className="ed-pulse-dot" />}
                        <text x={x + (isRun ? 17 : 9)} y={py + 19} fontSize="11.2" fontWeight="700" fill="#0f766e">
                          {trunc(br.biz, Math.max(7, Math.floor((colW - 20) / 12)))}
                        </text>
                        <text
                          x={x + 9}
                          y={py + 35}
                          fontSize="9.6"
                          fill="#115e59"
                          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        >
                          {trunc(br.dev, Math.max(12, Math.floor((colW - 18) / 6.5)))}
                        </text>
                        <rect x={x + 9} y={py + 42} width={42} height={14} rx={3.5} fill="#0d9488" />
                        <text
                          x={x + 30}
                          y={py + 52}
                          textAnchor="middle"
                          fontSize="9.2"
                          fontWeight="600"
                          fill="#ffffff"
                          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        >
                          {isRun ? 'RUN' : br.dur}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            }

            const h = 84;
            const y = midY - h / 2;
            const pillW = Math.min(colW - 20, 62);
            const pillBg = isAnchor
              ? 'rgba(255,255,255,0.18)'
              : node.lane === 'amber'
                ? '#f59e0b'
                : node.lane === 'teal'
                  ? '#0d9488'
                  : '#ffffff';
            const pillTxt = isAnchor || node.lane === 'amber' || node.lane === 'teal' ? '#ffffff' : pal.sub;
            const maxBizChars = Math.max(7, Math.floor((colW - (isRun ? 28 : 20)) / 12));
            const maxDevChars = Math.max(12, Math.floor((colW - 20) / 6.5));

            return (
              <g
                key={node.id}
                className={`ed-node-enter ed-clickable${isSel ? ' ed-selected' : ''}`}
                onClick={() => setSelectedId(node.id)}
              >
                <rect
                  className={`ed-node-bg${isRun ? ' ed-node-running-rect' : ''}`}
                  x={x}
                  y={y}
                  width={colW}
                  height={h}
                  rx={8}
                  fill={pal.fill}
                  stroke={pal.stroke}
                  strokeWidth={isRun ? 1.8 : 1.2}
                />
                {isRun && <circle cx={x + 11} cy={y + 18} r={3} fill="#3b82f6" className="ed-pulse-dot" />}
                <text x={x + (isRun ? 19 : 10)} y={y + 21} fontSize="11.8" fontWeight="700" fill={pal.title}>
                  {trunc(node.bizShort, maxBizChars)}
                </text>
                <text
                  x={x + 10}
                  y={y + 39}
                  fontSize="9.8"
                  fontWeight="600"
                  fill={pal.sub}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {trunc(node.devLabel, maxDevChars)}
                </text>
                <text
                  x={x + 10}
                  y={y + 53}
                  fontSize="9.4"
                  fill={pal.sub}
                  opacity="0.86"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {trunc(node.devSub, maxDevChars)}
                </text>
                <rect
                  x={x + 10}
                  y={y + 61}
                  width={pillW}
                  height={16}
                  rx={3.5}
                  fill={pillBg}
                  stroke={isAnchor || node.lane === 'amber' || node.lane === 'teal' ? 'none' : pal.stroke}
                  strokeWidth="0.7"
                />
                <text
                  x={x + 10 + pillW / 2}
                  y={y + 72}
                  textAnchor="middle"
                  fontSize="9.4"
                  fontWeight="600"
                  fill={pillTxt}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {isRun ? (english ? 'LIVE' : '执行中') : trunc(node.dur, 9)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Dual-Perspective Bottom Inspector (B1 Business Meaning | B2 Engine Span) */}
      {selectedNode && (
        <div className="ed-dual-inspector">
          <div className="ed-dual-biz">
            <div className="ed-dual-kicker">
              <span>{english ? 'Business · B1' : '业务视角 · B1'}</span>
            </div>
            <div className="ed-dual-biz-title" title={selectedNode.bizShort}>{selectedNode.bizShort}</div>
            <div className="ed-dual-biz-desc" title={selectedNode.bizDesc}>{selectedNode.bizDesc}</div>
          </div>
          <div className="ed-dual-dev">
            <div className="ed-dual-kicker">
              <span>{english ? `Engine Span · ${selectedNode.devLabel}` : `底层 Span · ${selectedNode.devLabel}`}</span>
              <span className={`ed-dual-dur-pill${selectedNode.lane === 'teal' ? ' is-teal' : selectedNode.lane === 'amber' ? ' is-amber' : ''}`}>
                {selectedNode.dur}
              </span>
            </div>
            {selectedNode.url ? (
              <a className="ed-dual-code ed-dual-link" href={selectedNode.url} target="_blank" rel="noreferrer">
                {selectedNode.url}
              </a>
            ) : (
              <pre className="ed-dual-code">{selectedNode.io}</pre>
            )}
          </div>
        </div>
      )}

      {/* Compact Footer */}
      <div className="ed-inline-foot">
        <span>
          {usage
            ? `Input ${formatCompactTokens(usage.inputTokens)} · Cache ${formatCacheHitRate(hitRate)} · Out ${formatCompactTokens(usage.outputTokens)}`
            : work.estimated
              ? (english ? 'Duration estimated from saved turn timestamps' : '耗时根据提问与回答时间估算')
              : `${nodes.length} ${english ? 'stages' : '个执行阶段'}${runtimeLabel ? ` · ${runtimeLabel}` : ''}`}
        </span>
        {onOpenTrajectory && (
          <button type="button" className="ed-foot-btn" onClick={onOpenTrajectory}>
            {english ? 'Open Trajectory / Langfuse ↗' : '查看完整 Trajectory / Langfuse ↗'}
          </button>
        )}
      </div>
    </div>
  );
}

export const AgentExecutionDiagram = memo(AgentExecutionDiagramInner);
