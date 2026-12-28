import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Play, Sparkles, X } from 'lucide-react';
import type { AgentDeliverable, MessageDeliverableGroup } from '../agentMediaTimeline';
import type { ExperimentGraph } from '../../shared/experiment';
import type { ExperimentProposal, ExperimentRoute } from '../../shared/experiment-planning';
import { VIDEO_GENERATION_FAILED, VIDEO_STATUS_UNCONFIRMED } from '../../shared/minimax-video';
import { AgentArtifactIcon } from './AgentArtifacts';

function DeliverableStatus({ item }: { item: AgentDeliverable }) {
  return <div className="iua-deliv-status" role="status">
    {item.status === 'running' ? '正在生成…'
      : item.recoverable ? VIDEO_STATUS_UNCONFIRMED
        : item.kind === 'video' ? VIDEO_GENERATION_FAILED : '生成失败，请稍后重试。'}
  </div>;
}

function DeliverableMedia({ item, onExpand }: { item: AgentDeliverable; onExpand?: () => void }) {
  if (!item.url) return <DeliverableStatus item={item} />;
  if (item.kind === 'image') {
    return <button type="button" className="iua-deliv-image-trigger" onClick={onExpand} title="点击放大查看">
      <img src={item.thumbnail || item.url} alt={item.title} loading="lazy" />
    </button>;
  }
  if (item.kind === 'video') {
    return <video key={item.id} src={item.url} poster={item.thumbnail} controls playsInline preload="metadata" aria-label={item.title} />;
  }
  return <div className="iua-deliv-text-card">
    <AgentArtifactIcon kind={item.kind} size={20} />
    <span>{item.title}</span>
  </div>;
}

function StripThumb({ item, index, active, onSelect, onOpenRight }: {
  item: AgentDeliverable; index: number; active: boolean; onSelect: () => void; onOpenRight: () => void;
}) {
  const isPrimary = item.role === 'primary';
  const label = isPrimary ? item.badge : `${String(index).padStart(2, '0')} · ${item.title}`;
  return <div className={`iua-deliv-thumb${active ? ' is-active' : ''}${isPrimary ? ' is-primary' : ''}`}>
    <button type="button" className="iua-deliv-thumb-select" aria-pressed={active} onClick={onSelect} title={item.title}>
      <span className="iua-deliv-thumb-cover">
        {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : <AgentArtifactIcon kind={item.kind} size={16} />}
        {item.kind === 'video' && <span className="iua-deliv-play-dot" aria-hidden="true"><Play size={10} fill="currentColor" /></span>}
        <span className="iua-deliv-thumb-role">{isPrimary ? '主' : String(index).padStart(2, '0')}</span>
      </span>
      <span className="iua-deliv-thumb-meta">
        <strong>{label}</strong>
        {item.meta && <small>{item.meta}</small>}
      </span>
    </button>
    <button type="button" className="iua-deliv-thumb-jump" aria-label={`在右侧查看 ${item.title}`} title="在右侧查看详情" onClick={onOpenRight}>
      <ExternalLink size={12} aria-hidden="true" />
    </button>
  </div>;
}

function findMatchingProposal(
  group: MessageDeliverableGroup,
  experiment?: ExperimentGraph,
  isLatestDeliverable?: boolean,
): ExperimentProposal | undefined {
  if (!experiment?.proposals?.length) return undefined;
  const planIds = new Set(group.items.map(item => item.planId).filter(Boolean));
  if (planIds.size) {
    const matchedPlan = (experiment.plans || []).find(plan => planIds.has(plan.id) && plan.proposalId);
    if (matchedPlan?.proposalId) {
      return experiment.proposals.find(proposal => proposal.id === matchedPlan.proposalId);
    }
  }
  if (isLatestDeliverable && experiment.activeProposalId) {
    return experiment.proposals.find(proposal => proposal.id === experiment.activeProposalId);
  }
  return undefined;
}

export function AgentChatDeliverables({
  group,
  experiment,
  isLatestDeliverable = false,
  disabled = false,
  onOpenArtifact,
  onRunAlternativeRoute,
}: {
  group: MessageDeliverableGroup;
  experiment?: ExperimentGraph;
  isLatestDeliverable?: boolean;
  disabled?: boolean;
  onOpenArtifact: (artifactId: string) => void;
  onRunAlternativeRoute?: (proposal: ExperimentProposal, route: ExperimentRoute) => void;
}) {
  const visiblePrimary = group.primary.filter(item => item.status !== 'failed');
  const visibleMilestones = group.milestones.filter(item => item.status !== 'failed');
  const visibleSupporting = group.supporting.filter(item => item.status !== 'failed');
  const stagePool = [...visiblePrimary, ...visibleMilestones];
  const fallbackItem = stagePool[0] || visibleSupporting[0];
  const [activeId, setActiveId] = useState<string>(fallbackItem?.id || '');
  const [gridMode, setGridMode] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<AgentDeliverable | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!stagePool.some(item => item.id === activeId) && fallbackItem) {
      setActiveId(fallbackItem.id);
    }
  }, [activeId, fallbackItem?.id, stagePool.length]);

  useEffect(() => {
    if (stagePool.length < 3 && gridMode) setGridMode(false);
  }, [stagePool.length, gridMode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!lightboxItem || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.querySelector('video')?.pause();
      if (dialog.open) dialog.close();
    };
  }, [lightboxItem]);

  if (!stagePool.length && !visibleSupporting.length) return null;
  const activeIndex = Math.max(0, stagePool.findIndex(item => item.id === activeId));
  const active = stagePool[activeIndex] || fallbackItem;
  const stageImageCount = stagePool.filter(item => item.kind === 'image').length;
  const useVerticalGallery = stageImageCount >= 3;
  const allStageImages = stagePool.every(item => item.kind === 'image');
  const showParallel = !useVerticalGallery && group.layout === 'parallel' && visiblePrimary.length > 1;
  const showStrip = !useVerticalGallery && !showParallel && stagePool.length > 1;

  const proposal = findMatchingProposal(group, experiment, isLatestDeliverable);
  const selectedRoutes = proposal ? proposal.routes.filter(route => proposal.selectedRouteIds.includes(route.id)) : [];
  const alternativeRoutes = proposal
    ? proposal.routes.filter(route => !proposal.selectedRouteIds.includes(route.id) && route.readiness === 'ready')
    : [];
  const showAlternatives = !!proposal && alternativeRoutes.length > 0 && !!onRunAlternativeRoute && (isLatestDeliverable || proposal.id === experiment?.activeProposalId);

  return <section className={`iua-deliverables iua-deliverables-${group.layout}${useVerticalGallery ? ' is-vertical-gallery' : ''}`} aria-label="本轮创作产物">
    {useVerticalGallery && active ? (
      <div className="iua-deliv-gallery">
        <div className="iua-deliv-inline-bar iua-deliv-gallery-bar">
          {gridMode ? (
            <>
              <span className="iua-deliv-inline-meta">全部 {stagePool.length} {allStageImages ? '张产物图' : '项产物'} · 点击切回主图</span>
              <button type="button" className="iua-deliv-gallery-back" onClick={() => setGridMode(false)}>
                返回主图
              </button>
            </>
          ) : (
            <>
              <button type="button" className="iua-deliv-inline-link" onClick={() => onOpenArtifact(active.artifactId)} title="在右侧打开详情">
                <ExternalLink size={13} aria-hidden="true" />
                <span>右侧详情</span>
              </button>
              <span className="iua-deliv-inline-sep" aria-hidden="true">·</span>
              <span className="iua-deliv-inline-meta" title={active.title}>
                {active.title}{active.meta ? ` · ${active.meta}` : ''}
              </span>
              <span className="iua-deliv-gallery-counter">{activeIndex + 1} / {stagePool.length}</span>
            </>
          )}
        </div>

        {gridMode ? (
          <div className="iua-deliv-gallery-grid" role="list" aria-label="全部产物总览">
            {stagePool.map((item, idx) => {
              const isActive = item.id === active.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`iua-deliv-gallery-grid-tile${isActive ? ' is-active' : ''}`}
                  title={item.title}
                  onClick={() => { setActiveId(item.id); setGridMode(false); }}
                >
                  {item.thumbnail ? (
                    <img src={item.thumbnail} alt={item.title} loading="lazy" />
                  ) : (
                    <span className="iua-deliv-gallery-thumb-fallback"><AgentArtifactIcon kind={item.kind} size={18} /></span>
                  )}
                  {item.kind === 'video' && <span className="iua-deliv-play-dot" aria-hidden="true"><Play size={10} fill="currentColor" /></span>}
                  <span className="iua-deliv-gallery-grid-caption">
                    {String(idx + 1).padStart(2, '0')} · {item.title}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="iua-deliv-gallery-body">
            <div className={`iua-deliv-stage iua-deliv-gallery-stage is-${active.kind}`}>
              <DeliverableMedia item={active} onExpand={active.url ? () => setLightboxItem(active) : undefined} />
            </div>
            <div className="iua-deliv-gallery-rail-col">
              <div className="iua-deliv-gallery-rail" role="listbox" aria-label="产物缩略图列表">
                {stagePool.map((item, idx) => {
                  const isActive = item.id === active.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`iua-deliv-gallery-thumb${isActive ? ' is-active' : ''}`}
                      title={item.title}
                      onClick={() => setActiveId(item.id)}
                    >
                      {item.thumbnail ? (
                        <img src={item.thumbnail} alt={item.title} loading="lazy" />
                      ) : (
                        <span className="iua-deliv-gallery-thumb-fallback"><AgentArtifactIcon kind={item.kind} size={16} /></span>
                      )}
                      {item.kind === 'video' && <span className="iua-deliv-gallery-play-badge" aria-hidden="true"><Play size={9} fill="currentColor" /></span>}
                      <span className="iua-deliv-gallery-idx">{String(idx + 1).padStart(2, '0')}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="iua-deliv-gallery-all-tile"
                title={`展开查看全部 ${stagePool.length} ${allStageImages ? '张图片' : '项产物'}`}
                onClick={() => setGridMode(true)}
              >
                <strong>{stagePool.length}{allStageImages ? '张' : '项'}</strong>
                <span>全览</span>
              </button>
            </div>
          </div>
        )}
      </div>
    ) : (
      <>
        {!showParallel && active && <div className="iua-deliv-inline-bar">
          <button type="button" className="iua-deliv-inline-link" onClick={() => onOpenArtifact(active.artifactId)} title="在右侧打开详情">
            <ExternalLink size={13} aria-hidden="true" />
            <span>右侧详情</span>
          </button>
          <span className="iua-deliv-inline-sep" aria-hidden="true">·</span>
          <span className="iua-deliv-inline-meta" title={active.title}>
            {active.title}{active.meta ? ` · ${active.meta}` : ''}
          </span>
        </div>}

        {showParallel ? (
          <>
            <div className="iua-deliv-inline-bar">
              <span className="iua-deliv-inline-meta">{`共 ${visiblePrimary.length} 条平行方案产物`}</span>
            </div>
            <div className="iua-deliv-parallel" data-count={visiblePrimary.length}>
              {visiblePrimary.map(item => (
                <figure className="iua-deliv-parallel-card" key={item.id}>
                  <div className={`iua-deliv-stage is-${item.kind}`}>
                    <DeliverableMedia item={item} onExpand={item.url ? () => setLightboxItem(item) : undefined} />
                  </div>
                  <figcaption>
                    <button type="button" className="iua-deliv-inline-link" onClick={() => onOpenArtifact(item.artifactId)} title="在右侧打开详情">
                      <ExternalLink size={12} aria-hidden="true" />
                      <span>右侧详情</span>
                    </button>
                    <span className="iua-deliv-inline-sep" aria-hidden="true">·</span>
                    <span className="iua-deliv-inline-meta" title={item.title}>{item.title}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </>
        ) : active && (
          <div className={`iua-deliv-stage is-${active.kind}`}>
            <DeliverableMedia item={active} onExpand={active.url ? () => setLightboxItem(active) : undefined} />
          </div>
        )}

        {showStrip && (
          <div className="iua-deliv-strip-wrap">
            <div className="iua-deliv-strip-label">
              <span>{visiblePrimary.length ? `主产物 + ${visibleMilestones.length} 个阶段产物` : `${stagePool.length} 个产物`}</span>
              <small>点击就地切换 · 右角查看详情</small>
            </div>
            <div className="iua-deliv-strip" role="group" aria-label="产物切换轨">
              {stagePool.map((item, idx) => (
                <StripThumb
                  key={item.id}
                  item={item}
                  index={idx}
                  active={item.id === active?.id}
                  onSelect={() => setActiveId(item.id)}
                  onOpenRight={() => onOpenArtifact(item.artifactId)}
                />
              ))}
            </div>
          </div>
        )}
      </>
    )}

    {visibleSupporting.length > 0 && (
      <div className="iua-deliv-supporting" aria-label="副产物与过程素材">
        <span className="iua-deliv-supporting-label">过程素材 ({visibleSupporting.length})</span>
        <div className="iua-deliv-chips">
          {visibleSupporting.map(item => (
            <button
              type="button"
              key={item.id}
              className="iua-deliv-chip"
              title={item.title}
              onClick={() => item.url && item.kind !== 'text' ? setLightboxItem(item) : onOpenArtifact(item.artifactId)}
            >
              <AgentArtifactIcon kind={item.kind} size={12} />
              <span>{item.title}</span>
              {item.meta && <small>{item.meta}</small>}
            </button>
          ))}
        </div>
      </div>
    )}

    {showAlternatives && (
      <div className="iua-deliv-alternatives" role="region" aria-label="换一种感觉">
        <strong className="iua-deliv-alternatives-title">换一种感觉</strong>
        <p className="iua-deliv-alternatives-desc">
          {selectedRoutes.length === 1
            ? `当前采用的是「${selectedRoutes[0].title}」方案。另外 ${alternativeRoutes.length} 个方案同样已就绪，点选后我再单独生成一版。`
            : `另外 ${alternativeRoutes.length} 个备选方案已就绪，点选后直接生成。`}
        </p>
        <div className="iua-deliv-alternatives-actions">
          {alternativeRoutes.map(route => (
            <button
              key={route.id}
              type="button"
              className="iua-deliv-alt-btn"
              disabled={disabled}
              title={route.description || route.expectedOutcome}
              onClick={() => onRunAlternativeRoute(proposal, route)}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{route.title}</span>
            </button>
          ))}
        </div>
      </div>
    )}

    {lightboxItem?.url && (
      <dialog
        ref={dialogRef}
        className={`iua-deliv-lightbox${lightboxItem.kind === 'image' ? ' is-image' : ''}`}
        onCancel={event => { event.preventDefault(); setLightboxItem(null); }}
        onClick={event => {
          if (event.target === event.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setLightboxItem(null);
          }
        }}
      >
        {lightboxItem.kind === 'image' ? (
          <>
            <div className="iua-deliv-lightbox-body">
              <img src={lightboxItem.url} alt={lightboxItem.title} />
            </div>
            <div className="iua-deliv-lightbox-pill">
              <span className={`iua-deliv-badge is-${lightboxItem.role}`}>{lightboxItem.badge}</span>
              <strong title={lightboxItem.title}>{lightboxItem.title}</strong>
              {lightboxItem.meta && <small>{lightboxItem.meta}</small>}
              <button type="button" onClick={() => { const id = lightboxItem.artifactId; setLightboxItem(null); onOpenArtifact(id); }}>
                <ExternalLink size={14} aria-hidden="true" />
                <span>右侧详情</span>
              </button>
              <button type="button" aria-label="关闭大屏预览" onClick={() => setLightboxItem(null)}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            <header>
              <div>
                <span className={`iua-deliv-badge is-${lightboxItem.role}`}>{lightboxItem.badge}</span>
                <strong>{lightboxItem.title}</strong>
                {lightboxItem.meta && <small>{lightboxItem.meta}</small>}
              </div>
              <div className="iua-deliv-actions">
                <button type="button" onClick={() => { const id = lightboxItem.artifactId; setLightboxItem(null); onOpenArtifact(id); }}>
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>右侧详情</span>
                </button>
                <button type="button" aria-label="关闭大屏预览" onClick={() => setLightboxItem(null)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </header>
            <div className="iua-deliv-lightbox-body">
              <video key={lightboxItem.id} src={lightboxItem.url} poster={lightboxItem.thumbnail} controls autoPlay playsInline />
            </div>
          </>
        )}
      </dialog>
    )}
  </section>;
}
