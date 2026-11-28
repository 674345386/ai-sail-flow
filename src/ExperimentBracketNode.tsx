import type { CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Check, Film, Maximize2, Sparkles } from 'lucide-react';
import type { BracketNodeData } from './experiment-bracket';

export type ExperimentBracketFlowNode = Node<BracketNodeData, 'bracket'>;

export function ExperimentBracketNode({ data, selected }: NodeProps<ExperimentBracketFlowNode>) {
  const style = {
    '--brk-bg': data.palette.bg,
    '--brk-ink': data.palette.ink,
    '--brk-muted': data.palette.muted,
    '--brk-ring': data.palette.ring,
    '--brk-pill-bg': data.palette.pillBg,
    ...(data.palette.accent ? { '--brk-accent': data.palette.accent } : {}),
    ...(data.palette.border ? { '--brk-border': data.palette.border } : {}),
  } as CSSProperties;

  const hasAvatars = data.avatars.length > 0;
  const placeholderCount = data.placeholderCircles ?? (hasAvatars ? 0 : 2);
  const isCraftTbd = data.stage === 'execution' && !!data.tbd;
  const isOutputTbd = data.stage === 'output' && !!data.tbd;

  return (
    <article
      className={`brk-card is-stage-${data.stage}${selected ? ' is-selected' : ''}${data.tbd ? ' is-tbd' : ''}${isCraftTbd ? ' is-craft-tbd' : ''}${isOutputTbd ? ' is-output-tbd' : ''}${data.running ? ' is-running' : ''}${data.adopted ? ' is-adopted' : ''}`}
      style={style}
      aria-label={`${data.kicker}${data.craftLabel ? ` · ${data.craftLabel}` : ''}：${data.title}，${data.subtitle}`}
    >
      {data.stage !== 'prompt' && (
        <Handle type="target" position={Position.Left} className="brk-handle" isConnectable={false} />
      )}

      <div className="brk-card-top">
        <span className="brk-kicker-group">
          <span className="brk-kicker">{data.kicker}</span>
          {data.stage === 'execution' && data.craftLabel && (
            <span className="brk-craft-pill">{data.craftLabel}</span>
          )}
        </span>
        <div className="brk-avatars" aria-hidden={!data.previewUrl}>
          {hasAvatars ? (
            data.avatars.map((avatar, idx) => (
              <span
                key={`${avatar.url}-${idx}`}
                className={`brk-avatar${data.previewUrl ? ' is-clickable' : ''}`}
                title={avatar.title || (data.previewUrl ? '点击放大预览' : undefined)}
                onClick={event => {
                  if (!data.previewUrl) return;
                  event.stopPropagation();
                  data.onPreview?.();
                }}
              >
                {avatar.mediaType === 'video' ? (
                  <span className="brk-avatar-video"><Film size={13} /></span>
                ) : (
                  <img src={avatar.url} alt={avatar.title || ''} loading="lazy" draggable={false} />
                )}
              </span>
            ))
          ) : (
            Array.from({ length: placeholderCount }).map((_, idx) => (
              <span key={idx} className="brk-avatar is-placeholder" />
            ))
          )}
        </div>
      </div>

      <div className="brk-card-body">
        <h3 className="brk-title" title={data.title}>{data.title}</h3>
        <div className="brk-sub-row">
          <span className="brk-subtitle" title={data.subtitle}>
            {data.running && <span className="brk-live-dot" aria-hidden="true" />}
            {data.subtitle}
          </span>
          {data.adopted && (
            <span className="brk-chip"><Check size={10} strokeWidth={2.5} />采用</span>
          )}
          {!data.adopted && data.recommended && data.stage === 'proposal' && (
            <span className="brk-chip"><Sparkles size={10} />推荐</span>
          )}
          {data.previewUrl && (
            <button
              type="button"
              className="brk-preview-btn nodrag"
              title="放大预览产物"
              aria-label="放大预览产物"
              onClick={event => {
                event.stopPropagation();
                data.onPreview?.();
              }}
            >
              <Maximize2 size={11} />
            </button>
          )}
        </div>
      </div>

      {data.stage !== 'output' && (
        <Handle type="source" position={Position.Right} className="brk-handle" isConnectable={false} />
      )}
    </article>
  );
}
