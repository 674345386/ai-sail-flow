import { generatedImagePreview } from './agentMediaTimeline';
import { useEffect, useRef, type CSSProperties } from 'react';
import { Handle, NodeResizer, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertTriangle, ArrowRight, ArrowUpRight, Bookmark, Check, Code2, Eye, FileText, Film, GitBranch, GitFork as Github, GripVertical, Image, LoaderCircle, Maximize2, Play, Plus, RotateCw, ShieldCheck, Workflow, XCircle } from 'lucide-react';
import { activeExperimentMethod, assetRoleLabels, experimentKindLabels, type ExperimentNode } from '../shared/experiment';
import { CANVAS_REFERENCE_MIME } from './experiment-canvas-model';
import type { ExperimentNodePresentation } from './experiment-status';

export type ExperimentCanvasFlowNode = Node<{
  item: ExperimentNode; planTitle?: string; methodTitle?: string; dimmed?: boolean; related?: boolean; adopted?: boolean;
  ratio: number; presentation: ExperimentNodePresentation;
  codePreview?: { entry: string; summary: string; thumbnail?: string; adopted?: boolean; open: () => void };
  onOpenCompleted: (id: string) => void; onRetryStep?: () => void; onNextMenu: (id: string, point: { x: number; y: number }) => void;
  onPreview: (id: string) => void; onMediaSize: (id: string, width: number, height: number) => void;
  onResize: (id: string, width: number, ratio: number, position: { x: number; y: number }) => void;
  role?: 'input' | 'step' | 'output' | 'heading'; inputKind?: 'reference' | 'upstream'; inputRole?: 'first_frame' | 'last_frame'; referenceId?: string;
  retryAttempt?: number; retryOfTurnIndex?: number;
}, 'experiment'>;
const kindIcons = { asset: Image, step: Workflow, skill: Github, artifact: Film, compare: GitBranch };

const BREATH_CONFIG = {
  gap: 9.5,
  dotSize: 1.05,
  sizeBoost: 1.2,
  speed: 2.05,
  minAlpha: 0.24,
  maxAlpha: 0.92,
  softGlow: 0.16,
  waveFreq: 2.1,
} as const;

function GeneratingDotCanvas({ label }: { label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let elapsed = 0;
    let lastTime = performance.now();

    const draw = (t: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isDark = canvas.closest('.experiment-workbench')?.getAttribute('data-theme') === 'dark';
      const [cr, cg, cb] = isDark ? [242, 245, 250] : [18, 22, 30];

      const pulse = 0.55 + 0.45 * Math.sin(t * 1.9);
      const gx = w * (0.5 + 0.12 * Math.cos(t * 0.9));
      const gy = h * (0.5 + 0.12 * Math.sin(t * 1.1));
      const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.72);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},${(BREATH_CONFIG.softGlow * pulse).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const { gap, dotSize, sizeBoost, minAlpha, maxAlpha, waveFreq } = BREATH_CONFIG;
      const freq = waveFreq * 3.1;
      const breath = 0.5 + 0.5 * Math.sin(t * 2.0);
      const offsetX = (w % gap) * 0.5;
      const offsetY = (h % gap) * 0.5;
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      const invScale = 1 / Math.max(halfW, halfH);

      for (let y = offsetY; y <= h; y += gap) {
        const ny = (y - halfH) * invScale;
        for (let x = offsetX; x <= w; x += gap) {
          const nx = (x - halfW) * invScale;
          const dist = Math.hypot(nx, ny);
          const ring = 0.5 + 0.5 * Math.cos(dist * freq * 0.7 - breath * 1.4);
          const intensity = Math.pow(ring * (0.45 + 0.55 * breath), 1.35);
          const alpha = minAlpha + (maxAlpha - minAlpha) * intensity;
          const radius = dotSize + sizeBoost * intensity;
          ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    if (reducedMotion) {
      draw(0.78);
      return;
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt * BREATH_CONFIG.speed;
      draw(elapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="lab-node-content lab-node-placeholder lab-generating-stage" role="status" aria-live="polite" aria-label={label}>
      <canvas ref={canvasRef} className="lab-generating-canvas" aria-hidden="true" />
      <div className="lab-generating-pill">
        <LoaderCircle size={13} className="lab-spin" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ExperimentCanvasNode({ data, selected, id }: NodeProps<ExperimentCanvasFlowNode>) {
  const n = data.item;
  const hasMedia = !!n.url && (n.mediaType === 'image' || n.mediaType === 'video');
  const code = data.codePreview;
  const openPreview = (event: React.MouseEvent) => { event.stopPropagation(); code?.open(); };
  // Planned artifacts describe an intended outcome, not an existing text deliverable.
  const textBody = (n.kind === 'artifact' && n.status !== 'completed' ? n.content : n.content || n.prompt || n.description || '').trim();
  const isTextCard = !code && !hasMedia && !n.skill && (n.kind === 'asset' || n.kind === 'artifact') && n.mediaType !== 'image' && n.mediaType !== 'video' && !!textBody;
  const Icon = code ? Code2 : n.mediaType === 'video' ? Film : n.mediaType === 'image' ? Image : isTextCard || n.mediaType === 'text' ? FileText : kindIcons[n.kind];
  if (data.role === 'heading') {
    return (
      <div className={`lab-turn-heading${data.retryAttempt ? ' is-auto-retry' : ''}${data.dimmed ? ' is-dimmed' : ''}`}>
        <div className="lab-turn-heading-title">
          <strong>{n.title}</strong>
          {data.retryAttempt ? (
            <span className="lab-turn-retry-badge" title={`本节点已原地重试 ${data.retryAttempt} 次（上限 2 次）`}>
              <RotateCw size={12} strokeWidth={2} />
              原地重试 {data.retryAttempt}/2
            </span>
          ) : null}
        </div>
        <span>{n.description}{n.content && ` · ${n.content}`}</span>
      </div>
    );
  }
  const emptyArtifact = n.kind === 'artifact' && !n.url && !n.content;
  const displayStatus = data.presentation.awaitingConfirmation ? 'unconfirmed' : n.status;
  const isGeneratingPlaceholder = !code && emptyArtifact && (n.preparing || n.status === 'running');
  const isProgrammaticArtifact = !n.mediaType && /native-html|react|three|webgl|canvas|css|html|代码|程序化/i.test(`${data.methodTitle || ''} ${n.title} ${n.description}`);
  const generatingLabel = n.preparing ? '准备中…' : n.mediaType === 'video' ? '正在生成视频…' : n.mediaType === 'image' ? '正在生成图片…' : isProgrammaticArtifact ? '正在生成代码…' : '正在生成…';
  const visual = hasMedia || emptyArtifact && (n.mediaType === 'image' || n.mediaType === 'video');
  const method = n.kind === 'step' ? activeExperimentMethod(n) : undefined;
  const menu = (element: HTMLElement) => { const rect = element.getBoundingClientRect(); data.onNextMenu(n.id, { x: rect.right + 8, y: rect.top }); };
  const refLabel = data.inputRole === 'first_frame' ? '首帧' : data.inputRole === 'last_frame' ? '尾帧' : n.mediaType === 'video' ? '参考视频' : '参考图';
  const roleLabel = data.role === 'input' ? (data.inputKind === 'reference' ? refLabel : data.inputKind === 'upstream' ? '上游' : '输入') : data.role === 'step' ? 'Prompt' : data.role === 'output' ? '输出' : undefined;
  return <article className={`lab-node lab-node-${n.kind}${hasMedia ? ' has-media' : ''}${visual ? ' has-media-ratio' : ''}${isTextCard ? ' is-text-card' : ''}${isGeneratingPlaceholder ? ' is-generating-placeholder' : ''}${data.inputKind === 'upstream' ? ' is-upstream-input' : ''}${selected ? ' is-selected' : ''}${data.dimmed ? ' is-dimmed' : ''}${data.related ? ' is-related' : ''}`}
    data-status={displayStatus} data-canvas-node={id} style={{ '--lab-node-ratio': data.ratio } as CSSProperties} aria-label={`${data.role === 'input' ? (data.inputKind === 'reference' ? `${refLabel}输入` : '上游输入') : data.role === 'step' ? 'Prompt 步骤' : data.role === 'output' ? '本轮输出' : experimentKindLabels[n.kind]}：${n.title}，${data.presentation.label}`}>
    <NodeResizer isVisible={!!selected && visual} keepAspectRatio minWidth={160} maxWidth={720} minHeight={40} maxHeight={7200} color="#c7dce9" onResizeEnd={(_, params) => data.onResize(n.id, params.width, data.ratio, { x: params.x, y: params.y })} />
    <div className="lab-node-caption">
      {roleLabel && <span className={`lab-turn-role${data.inputKind === 'upstream' ? ' is-upstream' : ''}`}>{roleLabel}</span>}
      <Icon size={13} strokeWidth={1.6} />
      <h3 title={n.title}>{n.title}</h3>
    </div>
    {data.role !== 'input' && <Handle type="target" position={Position.Left} className="lab-node-port" aria-label="上游输入连接点" title="拖动连接上游输入"><Plus size={12} strokeWidth={1.7} /></Handle>}
    <div className="lab-node-surface">
      {!code && !isGeneratingPlaceholder && (
        <div className="lab-node-badges">
          {data.retryAttempt ? <span className="lab-retry-badge" title={`本节点已原地重试 ${data.retryAttempt} 次（上限 2 次）`}><RotateCw size={10} strokeWidth={2} />原地重试 {data.retryAttempt}/2</span> : null}
          {n.assetRole && <span className="lab-asset-role" title={`Asset Bible · ${assetRoleLabels[n.assetRole]}`}><Bookmark size={10} />{assetRoleLabels[n.assetRole]}</span>}
          {n.qualityCheck && (
            <span className={`lab-qc-badge is-${n.qualityCheck.status}`} title={`${n.qualityCheck.summary}${n.qualityCheck.suggestion ? ` · 建议：${n.qualityCheck.suggestion}` : ''}`}>
              {n.qualityCheck.status === 'pass' ? <ShieldCheck size={11} /> : n.qualityCheck.status === 'warn' ? <AlertTriangle size={11} /> : <XCircle size={11} />}
              质检 {Math.round(n.qualityCheck.score)}
            </span>
          )}
          {data.adopted && <span className="lab-adopted"><Check size={11} />已采用</span>}
          {!(n.qualityCheck?.status === 'pass' && displayStatus === 'completed') && (
            <span className={`lab-status lab-status-${displayStatus}`} title={data.presentation.hint}>
              {n.status === 'running' ? <LoaderCircle size={11} className="lab-spin" /> : n.status === 'completed' ? <Check size={11} /> : <span className="lab-node-state-dot" />}
              {data.presentation.label}
            </span>
          )}
        </div>
      )}
      {code ? (
        <div className="lab-code-result">
          <div className="lab-code-bar">
            <Code2 size={11} strokeWidth={1.75} className="lab-code-bar-icon" aria-hidden="true" />
            <code className="lab-code-entry" title={code.entry}>{code.entry}</code>
            <div className="lab-code-bar-meta">
              {code.adopted && <span className="lab-code-adopted">已采纳</span>}
              {n.qualityCheck && (
                <span className="lab-code-score" data-check={n.qualityCheck.status} title={`${n.qualityCheck.summary}${n.qualityCheck.suggestion ? ` · 建议：${n.qualityCheck.suggestion}` : ''}`}>
                  {n.qualityCheck.status === 'pass' ? <ShieldCheck size={10.5} /> : n.qualityCheck.status === 'warn' ? <AlertTriangle size={10.5} /> : <XCircle size={10.5} />}
                  <span>质检 {Math.round(n.qualityCheck.score)}</span>
                </span>
              )}
            </div>
          </div>
          {code.thumbnail ? (
            <div className="lab-code-thumbnail nodrag" title={code.summary || `打开预览 · ${n.title}`} onClick={openPreview}>
              <iframe title={n.title} srcDoc={code.thumbnail} tabIndex={-1} aria-hidden="true" sandbox="" loading="lazy" referrerPolicy="no-referrer" />
            </div>
          ) : <div className="lab-code-fallback"><p className="lab-node-text-body" title={code.summary}>{code.summary}</p></div>}
          <div className="lab-code-foot">
            <span className="lab-code-status" data-status={displayStatus}>
              {displayStatus === 'completed'
                ? <i className="lab-code-status-dot" aria-hidden="true" />
                : displayStatus === 'running'
                  ? <LoaderCircle size={11} className="lab-spin" />
                  : <AlertTriangle size={11} />}
              <span>{data.presentation.label}</span>
            </span>
            <button type="button" className="lab-code-open-link nodrag" aria-label={`预览网页 · ${n.title}`} onClick={openPreview}>
              <span>打开预览</span><ArrowUpRight size={12} />
            </button>
          </div>
        </div>
      ) : n.url && n.mediaType === 'image' ? <img className="lab-node-image" src={generatedImagePreview(n.url)} alt={n.title} loading="lazy" draggable={false} onLoad={event => data.onMediaSize(n.id, event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} onDoubleClick={event => { event.stopPropagation(); data.onPreview(n.id); }} />
        : n.url && n.mediaType === 'video' ? <video className="lab-node-image nodrag nowheel" src={n.url} poster={`${n.url}.jpg`} controls playsInline preload={data.role === 'input' ? 'none' : 'metadata'} onLoadedMetadata={event => data.onMediaSize(n.id, event.currentTarget.videoWidth, event.currentTarget.videoHeight)} onDoubleClick={event => { event.stopPropagation(); data.onPreview(n.id); }} />
        : isTextCard ? <div className="lab-node-content lab-node-text-card">
          <div className="lab-node-text-kicker"><FileText size={12} strokeWidth={1.7} /><span>{data.role === 'input' ? '文本输入' : n.kind === 'artifact' ? '文本产物' : '文本素材'}</span></div>
          <p className="lab-node-text-body" title={textBody}>{textBody}</p>
        </div>
        : isGeneratingPlaceholder ? <GeneratingDotCanvas label={generatingLabel} />
        : <div className={`lab-node-content${emptyArtifact ? ' lab-node-placeholder' : ''}`}>
          {n.skill ? <div className="lab-skill-source"><Github size={32} strokeWidth={1.3} /><strong>{n.skill.repository}</strong><code>{n.skill.commit.slice(0, 9)} · 版本已固定</code></div> : <><div className="lab-node-symbol">{emptyArtifact ? <Play size={42} strokeWidth={1.1} /> : <Icon size={29} strokeWidth={1.25} />}</div>{method && <strong className="lab-node-method-title">{method.title || n.method || '制作步骤'}</strong>}{emptyArtifact && <strong className="lab-node-method-title">{data.presentation.label}</strong>}<p className="lab-node-excerpt">{emptyArtifact && data.presentation.hint ? data.presentation.hint : textBody || (n.kind === 'step' ? '添加方法与参考素材，交给 Agent 继续。' : n.kind === 'compare' ? '连接不同方案，比较真实制作结果。' : '等待添加参考素材。')}</p></>}
          {n.kind === 'compare' && n.selectedInput && <div className="lab-node-method"><Check size={11} />已选定制作方案</div>}{n.kind === 'step' && data.presentation.hint && <p className="lab-node-execution-hint">{data.presentation.hint}</p>}
        </div>}
      {hasMedia && <div className="lab-node-media-actions"><button type="button" className="nodrag" title="放大查看素材" aria-label="放大查看素材" onClick={event => { event.stopPropagation(); data.onPreview(n.id); }}><Maximize2 size={13} /></button>{n.mediaType === 'image' && n.status === 'completed' && n.sourceId && <button type="button" className="nodrag" draggable title="拖入创作面板作为参考" aria-label="拖入创作面板作为参考" onDragStart={event => { event.dataTransfer.setData(CANVAS_REFERENCE_MIME, data.referenceId || n.id); event.dataTransfer.setData('text/plain', n.title); event.dataTransfer.effectAllowed = 'copy'; }}><GripVertical size={13} /></button>}</div>}
      {displayStatus === 'failed' && data.onRetryStep && <button type="button" className="lab-node-result-link is-retry nodrag" title="仅重试当前失败节点（不重跑整条提案）" onClick={event => { event.stopPropagation(); data.onRetryStep?.(); }}><RotateCw size={12} />仅重试此节点</button>}
      {data.presentation.completedArtifactId && <button type="button" className="lab-node-result-link nodrag" onClick={event => { event.stopPropagation(); data.onOpenCompleted(data.presentation.completedArtifactId!); }}><Check size={12} />{n.kind === 'step' && data.presentation.label === '新版待生成' ? '查看已有结果' : '查看原方案结果'}<ArrowRight size={12} /></button>}
    </div>
    <footer><span title={data.planTitle || data.methodTitle || n.method}>{n.kind === 'step' ? `${n.methods?.length || 1} 种方法 · ${method?.referenceIds.length || 0} 张参考图` : data.methodTitle ? `来自 ${data.methodTitle}` : data.role === 'input' ? (data.inputKind === 'reference' ? (/\d+\.\d+\s*秒/.test(n.title) ? '原片抽帧参考图' : '参考素材') : '上游输入') : data.planTitle || n.method || (n.inputs.length ? `${n.inputs.length} 个上游输入` : experimentKindLabels[n.kind])}</span>{(data.role !== 'input' || n.revision > 1) && <span>v{n.revision}</span>}</footer>
    <Handle type="source" position={Position.Right} className="lab-node-port lab-node-next" aria-label="添加下一步或拖动连接" title="点击添加下一步，拖动建立连线" tabIndex={0}
      onClick={event => { event.stopPropagation(); menu(event.currentTarget); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); menu(event.currentTarget); } }}><Plus size={12} strokeWidth={1.7} /></Handle>
  </article>;
}
