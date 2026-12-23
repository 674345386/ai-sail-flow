import { pageRect, pageViewport } from './pageZoom';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import { Check, Film, LoaderCircle, Maximize2, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { BracketAvatar, BracketExecState, BracketNodeData, BracketPreviewMedia, BracketRoundZone } from './experiment-bracket';

export type ExperimentBracketFlowNode = Node<BracketNodeData, 'bracket'>;
export type ExperimentBracketZoneFlowNode = Node<BracketRoundZone, 'bracketZone'>;

const EXEC_STATE_LABELS: Record<BracketExecState, string> = {
  completed: '已完成',
  running: '运行中',
  pending: '待执行',
  'awaiting-output': '待产出',
  failed: '失败',
};

export function ExperimentBracketZoneNode({ data }: NodeProps<ExperimentBracketZoneFlowNode>) {
  return (
    <div
      className={`brk-round-zone${data.isCurrentRound ? ' is-current' : ' is-prev'}${data.hasRunning ? ' is-running' : data.hasFailed ? ' is-failed' : ''}${data.allCompleted ? ' is-completed' : ''}`}
      style={{ width: data.width, height: data.height }}
      aria-label={`${data.title}：${data.progressText}`}
    >
      <div className="brk-round-zone-header">
        <span className="brk-round-zone-title">
          <span className="brk-round-zone-dot" aria-hidden="true" />
          {data.title}
        </span>
        <span className={`brk-round-zone-status${data.hasRunning ? ' is-running' : data.allCompleted ? ' is-completed' : data.hasFailed ? ' is-failed' : ''}`}>
          {data.hasRunning && <span className="brk-live-dot" aria-hidden="true" />}
          {data.progressText}
        </span>
      </div>
    </div>
  );
}

export type BracketEdgeData = {
  animated?: boolean;
  dashed?: boolean;
  active?: boolean;
  accent?: string;
  edgeKind?: 'intra' | 'cross-round';
  edgeLabel?: string;
};

export type ExperimentBracketFlowEdge = Edge<BracketEdgeData, 'bracketEdge'>;

export function ExperimentBracketEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const edgeData = data as BracketEdgeData | undefined;
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.42,
  });

  const isRunning = !!edgeData?.animated;
  const isDashed = !!edgeData?.dashed;
  const isCrossRound = edgeData?.edgeKind === 'cross-round';
  const isActive = (!!edgeData?.active || isCrossRound) && !isDashed;
  const accent = edgeData?.accent || 'var(--lab-accent, #2B77F5)';

  return (
    <>
      <g className={`brk-edge${isRunning ? ' is-running' : ''}${isActive ? ' is-active' : ''}${isDashed ? ' is-dashed' : ''}${isCrossRound ? ' is-cross-round' : ''}${selected ? ' is-selected' : ''}`}>
        {/* Base mind-map Bezier curve track */}
        <BaseEdge
          id={id}
          path={edgePath}
          className="brk-edge-base"
          style={{
            stroke: isRunning || isActive ? accent : 'var(--lab-wire, #94a3b8)',
            strokeWidth: isCrossRound ? 2.4 : isRunning ? 2 : isActive ? 1.75 : 1.35,
            strokeDasharray: isDashed ? '5 5' : undefined,
            opacity: isCrossRound ? 0.36 : isRunning ? 0.32 : isActive ? 0.28 : 0.45,
          }}
        />

        {/* Animated directional flow overlay */}
        {(isRunning || isActive) && (
          <path
            d={edgePath}
            fill="none"
            className={isRunning || isCrossRound ? 'brk-edge-flow is-fast' : 'brk-edge-flow'}
            style={{
              stroke: accent,
              strokeWidth: isCrossRound ? 2.4 : isRunning ? 2.2 : 1.75,
            }}
          />
        )}

        {/* Running glow halo + traveling energy pulse orb */}
        {isRunning && (
          <>
            <path
              d={edgePath}
              fill="none"
              className="brk-edge-halo"
              style={{ stroke: accent }}
            />
            <circle r="4" fill={accent} className="brk-edge-pulse-orb">
              <animateMotion dur="1.75s" repeatCount="indefinite" path={edgePath} />
            </circle>
            <circle r="7.5" fill={accent} opacity="0.24" className="brk-edge-pulse-orb">
              <animateMotion dur="1.75s" repeatCount="indefinite" path={edgePath} />
            </circle>
          </>
        )}

        {/* Gentle traveling signal dot for active/completed or cross-round paths */}
        {!isRunning && isActive && (
          <circle r={isCrossRound ? 3.2 : 2.75} fill={accent} opacity="0.9" className="brk-edge-pulse-orb">
            <animateMotion dur={isCrossRound ? '2.4s' : '3.4s'} repeatCount="indefinite" path={edgePath} />
          </circle>
        )}

        {/* Target anchor dot */}
        <circle
          cx={targetX}
          cy={targetY}
          r={isCrossRound ? 3.5 : isRunning ? 3.2 : 2.4}
          fill={isRunning || isActive ? accent : 'var(--lab-wire, #94a3b8)'}
          opacity={isDashed ? 0.5 : 0.92}
        />
      </g>
      {isCrossRound && edgeData?.edgeLabel && (
        <EdgeLabelRenderer>
          <div
            className="brk-edge-label nodrag nopan"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              '--brk-edge-accent': accent,
            } as CSSProperties}
          >
            <span className="brk-edge-label-dot" aria-hidden="true" />
            <span>{edgeData.edgeLabel}</span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

type PopoverRect = {
  left: number;
  top: number;
  placement: 'top' | 'bottom';
  width: number;
};

export function ExperimentBracketNode({ data, selected }: NodeProps<ExperimentBracketFlowNode>) {
  const cardRef = useRef<HTMLElement>(null);
  const openTimerRef = useRef<number | undefined>(undefined);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [popoverRect, setPopoverRect] = useState<PopoverRect | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);

  const mediaItems: BracketAvatar[] = data.avatars.filter(
    item => !!item.url && (item.mediaType === 'image' || item.mediaType === 'video'),
  );
  const hasMedia = mediaItems.length > 0;
  const activeMedia = mediaItems[Math.min(activeMediaIdx, Math.max(0, mediaItems.length - 1))];

  useEffect(() => {
    setActiveMediaIdx(0);
  }, [data.canonicalNodeId, data.previewUrl, mediaItems.length]);

  useEffect(() => () => {
    window.clearTimeout(openTimerRef.current);
    window.clearTimeout(closeTimerRef.current);
  }, []);

  const computePopoverRect = useCallback((): PopoverRect | null => {
    const el = cardRef.current;
    if (!el) return null;
    const rect = pageRect(el);
    const viewport = pageViewport();
    const width = hasMedia || data.running ? 324 : 296;
    const estimatedHeight = hasMedia ? 310 : data.running ? 250 : 168;
    const margin = 12;
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(margin, Math.min(viewport.width - width - margin, centerX - width / 2));
    const spaceAbove = rect.top - margin;
    const placement: 'top' | 'bottom' = spaceAbove >= estimatedHeight || spaceAbove > viewport.height - rect.bottom ? 'top' : 'bottom';
    const top = placement === 'top' ? Math.max(margin, rect.top - 10) : Math.min(viewport.height - margin, rect.bottom + 10);
    return { left, top, placement, width };
  }, [hasMedia, data.running]);

  const scheduleOpen = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
    window.clearTimeout(openTimerRef.current);
    openTimerRef.current = window.setTimeout(() => {
      const nextRect = computePopoverRect();
      if (nextRect) {
        setPopoverRect(nextRect);
        setHoverOpen(true);
      }
    }, 150);
  }, [computePopoverRect]);

  const scheduleClose = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setHoverOpen(false);
    }, 150);
  }, []);

  const cancelClose = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
  }, []);

  const openPreview = useCallback((item?: BracketAvatar) => {
    const target = item || activeMedia;
    if (target?.url && (target.mediaType === 'image' || target.mediaType === 'video')) {
      const payload: BracketPreviewMedia = {
        kind: target.mediaType,
        url: target.url,
        title: target.title || data.fullTitle || data.title,
      };
      if (data.onPreviewMedia) {
        data.onPreviewMedia(payload);
        return;
      }
    }
    data.onPreview?.();
  }, [activeMedia, data]);

  const style = {
    '--brk-bg': data.palette.bg,
    '--brk-ink': data.palette.ink,
    '--brk-muted': data.palette.muted,
    '--brk-ring': data.palette.ring,
    '--brk-pill-bg': data.palette.pillBg,
    ...(data.palette.accent ? { '--brk-accent': data.palette.accent } : {}),
    ...(data.palette.border ? { '--brk-border': data.palette.border } : {}),
  } as CSSProperties;

  const execState = data.execState || (data.failed ? 'failed' : data.running ? 'running' : data.stage === 'output' && data.tbd ? 'awaiting-output' : data.tbd ? 'pending' : 'completed');
  const isPendingCard = data.stage !== 'prompt' && execState === 'pending';
  const isOutputTbd = data.stage === 'output' && execState === 'awaiting-output';
  const isMultiRound = (data.roundCount || 0) > 1;
  const isPrevRound = isMultiRound && data.isCurrentRound === false;
  const isCurrentRound = isMultiRound && data.isCurrentRound === true;
  const showTargetHandle = data.hasParent ?? (data.stage !== 'prompt');
  const showSourceHandle = data.hasChildren ?? (data.stage !== 'output');
  const popAccent = data.palette.accent || data.palette.bg;
  const stateBadgeText = data.stage === 'proposal' && data.tbd ? '待选定' : EXEC_STATE_LABELS[execState];

  return (
    <>
      <article
        ref={cardRef}
        className={`brk-card is-stage-${data.stage} is-state-${execState}${selected ? ' is-selected' : ''}${data.tbd ? ' is-tbd' : ''}${isPendingCard ? ' is-craft-tbd' : ''}${isOutputTbd ? ' is-output-tbd' : ''}${data.running ? ' is-running' : ''}${data.adopted ? ' is-adopted' : ''}${hasMedia ? ' has-media' : ''}${isPrevRound ? ' is-prev-round' : ''}${isCurrentRound ? ' is-current-round' : ''}${data.isBridgeParent ? ' is-bridge-parent' : ''}`}
        style={style}
        aria-label={`${data.roundBadge ? `${data.roundBadge} · ` : ''}${data.kicker}${data.craftLabel ? ` · ${data.craftLabel}` : ''}：${data.title}，${data.subtitle}`}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
      >
        {showTargetHandle && (
          <Handle type="target" position={Position.Left} className="brk-handle" isConnectable={false} />
        )}

        <div className="brk-card-top">
          <span className="brk-kicker-group">
            {data.roundBadge ? (
              <span className={`brk-round-pill${isCurrentRound ? ' is-current' : ' is-prev'}`}>{data.roundBadge}</span>
            ) : (
              <span className="brk-kicker">{data.kicker}</span>
            )}
            {data.stage === 'execution' && data.craftLabel && (
              <span className="brk-craft-pill">{data.craftLabel}</span>
            )}
          </span>

          <div className="brk-thumbs">
            {hasMedia ? (
              mediaItems.slice(0, 3).map((item, idx) => (
                <button
                  key={`${item.url}-${idx}`}
                  type="button"
                  className={`brk-thumb nodrag${mediaItems.length === 1 ? ' is-single' : ''}`}
                  title={item.title ? `点击预览：${item.title}` : '点击放大预览'}
                  aria-label={item.title ? `预览 ${item.title}` : '放大预览缩略图'}
                  onClick={event => {
                    event.stopPropagation();
                    openPreview(item);
                  }}
                >
                  {item.mediaType === 'video' ? (
                    <>
                      <video src={item.url} muted preload="metadata" playsInline />
                      <span className="brk-thumb-video-badge"><Play size={10} fill="currentColor" /></span>
                    </>
                  ) : (
                    <img src={item.url} alt={item.title || ''} loading="lazy" draggable={false} />
                  )}
                  <span className="brk-thumb-zoom" aria-hidden="true">
                    <Maximize2 size={11} />
                  </span>
                </button>
              ))
            ) : data.running ? (
              <span className="brk-thumb-generating" title="正在生成中…">
                <LoaderCircle size={13} className="brk-spin" />
              </span>
            ) : (
              <span className="brk-status-glyph" aria-hidden="true">
                {data.adopted ? <Check size={12} /> : <span className="brk-status-dot" />}
              </span>
            )}
          </div>
        </div>

        <div className="brk-card-body">
          <h3 className="brk-title" title={data.fullTitle || data.title}>{data.title}</h3>
          <div className="brk-sub-row">
            <span className="brk-subtitle" title={data.subtitle}>
              {data.running && <span className="brk-live-dot" aria-hidden="true" />}
              {data.subtitle}
            </span>
            {data.adopted ? (
              <span className="brk-chip is-adopted"><Check size={10} strokeWidth={2.5} />已采用</span>
            ) : execState === 'failed' && data.onRetry ? (
              <button
                type="button"
                className="brk-retry-btn nodrag"
                title="仅重试当前失败节点（不重跑整条提案）"
                aria-label={`仅重试节点 ${data.title}`}
                onClick={event => {
                  event.stopPropagation();
                  data.onRetry?.();
                }}
              >
                <RotateCcw size={10} strokeWidth={2.4} />重试
              </button>
            ) : data.stage !== 'prompt' ? (
              <span className={`brk-state-badge is-${execState}`}>
                {execState === 'completed' && <Check size={10} strokeWidth={2.5} />}
                {execState === 'running' && <span className="brk-live-dot" aria-hidden="true" />}
                {stateBadgeText}
              </span>
            ) : null}
            {!data.adopted && data.recommended && data.stage === 'proposal' && (
              <span className="brk-chip"><Sparkles size={10} />推荐</span>
            )}
            {hasMedia && (
              <button
                type="button"
                className="brk-preview-btn nodrag"
                title="放大预览产物"
                aria-label="放大预览产物"
                onClick={event => {
                  event.stopPropagation();
                  openPreview();
                }}
              >
                <Maximize2 size={11} />
              </button>
            )}
          </div>
        </div>

        {showSourceHandle && (
          <Handle type="source" position={Position.Right} className="brk-handle" isConnectable={false} />
        )}
      </article>

      {hoverOpen && popoverRect && createPortal(
        <div
          className={`brk-hover-popover is-${popoverRect.placement}`}
          style={{
            left: popoverRect.left,
            top: popoverRect.top,
            width: popoverRect.width,
            '--brk-pop-accent': popAccent,
          } as CSSProperties}
          role="tooltip"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          <div className="brk-hover-head">
            <span className="brk-hover-kicker">
              <span className="brk-hover-dot" />
              {data.roundBadge ? `${data.roundBadge} · ` : ''}{data.kicker}
              {data.craftLabel ? ` · ${data.craftLabel}` : ''}
            </span>
            {(data.statusLabel || data.running) && (
              <span className={`brk-hover-status${data.running ? ' is-running' : data.adopted ? ' is-adopted' : ''}`}>
                {data.running && <span className="brk-live-dot" />}
                {data.statusLabel || '执行中'}
              </span>
            )}
          </div>

          {hasMedia && activeMedia ? (
            <div className="brk-hover-media-wrap">
              <button
                type="button"
                className="brk-hover-media-stage"
                onClick={event => {
                  event.stopPropagation();
                  setHoverOpen(false);
                  openPreview(activeMedia);
                }}
              >
                {activeMedia.mediaType === 'video' ? (
                  <video src={activeMedia.url} muted autoPlay loop playsInline preload="metadata" />
                ) : (
                  <img src={activeMedia.url} alt={activeMedia.title || data.title} />
                )}
                <span className="brk-hover-media-cta">
                  <Maximize2 size={12} />点击全屏预览
                </span>
              </button>
              {mediaItems.length > 1 && (
                <div className="brk-hover-gallery">
                  {mediaItems.map((item, idx) => (
                    <button
                      key={`${item.url}-${idx}`}
                      type="button"
                      className={idx === activeMediaIdx ? 'is-active' : ''}
                      onMouseEnter={() => setActiveMediaIdx(idx)}
                      onClick={event => {
                        event.stopPropagation();
                        setHoverOpen(false);
                        openPreview(item);
                      }}
                    >
                      {item.mediaType === 'video' ? (
                        <span className="brk-hover-gallery-vid"><Film size={12} /></span>
                      ) : (
                        <img src={item.url} alt={item.title || ''} />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : data.running ? (
            <div className="brk-hover-generating">
              <div className="brk-hover-gen-orb">
                <Sparkles size={16} />
              </div>
              <div className="brk-hover-gen-copy">
                <strong>正在实时生成中…</strong>
                <span>{data.modelLabel || data.subtitle}</span>
              </div>
              <div className="brk-hover-gen-bar"><span /></div>
            </div>
          ) : null}

          <div className="brk-hover-body">
            <h4>{data.fullTitle || data.title}</h4>
            <p className="brk-hover-sub">{data.subtitle}</p>
            {data.detailText && <p className="brk-hover-detail">{data.detailText}</p>}
          </div>

          <div className="brk-hover-foot">
            <span>{hasMedia ? '点击缩略图或大图全屏审片 · 点击节点切换工作台' : execState === 'failed' ? '点击右侧按钮仅重试此节点，或点卡片查看报错' : '点击节点在右侧打开工作台详情'}</span>
            {execState === 'failed' && data.onRetry && (
              <button
                type="button"
                className="brk-hover-retry-btn"
                onClick={event => {
                  event.stopPropagation();
                  setHoverOpen(false);
                  data.onRetry?.();
                }}
              >
                <RotateCcw size={11} />仅重试此节点
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
