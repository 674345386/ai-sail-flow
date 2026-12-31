import { pageRect, pageViewport } from '../pageZoom';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight, Info, Workflow } from 'lucide-react';
import { CURATED_MODELS, THINKING_EFFORTS, type CuratedModelEntry } from '../../shared/agent-menu-models';
import { effortsForAgentModel } from '../../shared/agent-models';
import { ProviderModelIcon } from './AgentComposerIcons';

export type ServerModelOption = {
  model: string;
  label: string;
  provider?: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
};

const ORCHESTRATOR_SUBMODELS = [
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'gemini' as const, defaultEffort: 'high' },
  { id: 'claude-opus-5.5', label: 'Claude Opus 5.5', provider: 'claude' as const, defaultEffort: 'medium' },
];

const EFFORT_LABELS: Record<string, { label: string; desc: string }> = {
  low: { label: 'Low', desc: '最快响应，轻量思考' },
  medium: { label: 'Medium', desc: '速度与推理深度均衡' },
  high: { label: 'High', desc: '更深推理与更稳规划' },
  xhigh: { label: 'XHigh', desc: '超高推理深度' },
  max: { label: 'Max', desc: '最大推理深度' },
};

export function formatEffortLabel(effort: string): string {
  const key = effort.toLowerCase();
  return EFFORT_LABELS[key]?.label || (effort ? effort.charAt(0).toUpperCase() + effort.slice(1) : 'High');
}

export function ModelTriggerLabel({ orchestrator, model, label, effort }: {
  orchestrator: boolean; model: string; label: string; effort: string;
}) {
  return <>
    {orchestrator ? <>
      <Workflow size={15} strokeWidth={1.7} aria-hidden="true" />
      <span className="iua-v2-model-mode">Orchestrator</span>
    </> : <ProviderModelIcon modelId={model} size={15} />}
    <span className="iua-v2-model-trigger-primary">{label}</span>
    <span className="iua-v2-model-trigger-secondary">{formatEffortLabel(effort)}</span>
  </>;
}

function inferProvider(modelId: string, provider?: string): CuratedModelEntry['provider'] {
  const key = `${provider || ''} ${modelId}`.toLowerCase();
  if (key.includes('gemini')) return 'gemini';
  if (key.includes('claude') || key.includes('opus') || key.includes('sonnet')) return 'claude';
  if (key.includes('deepseek')) return 'deepseek';
  if (key.includes('gpt')) return 'openai';
  return 'other';
}

function resolveModelEfforts(modelId: string, live?: ServerModelOption, fallback?: readonly string[]): string[] {
  const liveEfforts = live?.supportedReasoningEfforts
    ?.map(item => item.reasoningEffort.trim())
    .filter(Boolean);
  if (liveEfforts?.length) return [...new Set(liveEfforts)];
  if (inferProvider(modelId, live?.provider) === 'deepseek') {
    return [...effortsForAgentModel(modelId)];
  }
  if (fallback?.length) return [...fallback];
  return [...effortsForAgentModel(modelId)];
}

function submenuOffset(parent: HTMLElement, row: HTMLElement, submenu: HTMLElement, available: number) {
  const aligned = pageRect(row).top - pageRect(parent).top - 6;
  return Math.max(0, Math.min(aligned, available - submenu.offsetHeight - 12));
}

export function AgentModelMenu({
  open,
  anchorEl,
  menuId,
  currentModel,
  currentModelLabel,
  currentEffort,
  orchestratorEnabled,
  serverModels,
  modelSaving,
  onSelectModel,
  onToggleOrchestrator,
  onClose,
}: {
  open: boolean;
  anchorEl: HTMLElement | null;
  menuId: string;
  currentModel: string;
  currentModelLabel: string;
  currentEffort: string;
  orchestratorEnabled: boolean;
  serverModels: ServerModelOption[];
  modelSaving: boolean;
  onSelectModel: (model: string, effort?: string, enableOrchestrator?: boolean) => void;
  onToggleOrchestrator: (enabled: boolean) => void;
  onClose: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const tier3Ref = useRef<HTMLDivElement>(null);
  const hoveredRowRef = useRef<HTMLButtonElement>(null);
  const hoveredSubRef = useRef<HTMLButtonElement>(null);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const [hoveredOrchSubId, setHoveredOrchSubId] = useState<string | null>(null);
  const [submenuTop, setSubmenuTop] = useState<number>(126);
  const [tier3Top, setTier3Top] = useState<number>(0);
  const [coords, setCoords] = useState({
    left: 16,
    bottom: 72,
    flipLeft: false,
  });

  useEffect(() => {
    if (!open) return;
    setHoveredRowId(orchestratorEnabled ? 'orchestrator' : currentModel);
    setHoveredOrchSubId(orchestratorEnabled ? currentModel : null);
  }, [open, orchestratorEnabled, currentModel]);

  const serverById = useMemo(
    () => new Map(serverModels.map(item => [item.model, item])),
    [serverModels],
  );

  const rows = useMemo<CuratedModelEntry[]>(() => {
    const base = CURATED_MODELS.map(item => {
      if (item.isOrchestrator) return item;
      const live = serverById.get(item.id);
      const efforts = resolveModelEfforts(item.id, live, item.efforts);
      return {
        ...item,
        label: live?.label || item.label,
        efforts,
        defaultEffort: efforts.includes(item.defaultEffort) ? item.defaultEffort : (efforts[0] || item.defaultEffort),
      };
    });
    const knownIds = new Set(base.map(item => item.id));
    const extras: CuratedModelEntry[] = [];
    for (const live of serverModels) {
      if (knownIds.has(live.model)) continue;
      if (live.model === currentModel || live.model === 'deepseek-flash' || live.provider === 'token-plan') {
        const efforts = resolveModelEfforts(live.model, live);
        extras.push({
          id: live.model,
          label: live.label || live.model,
          provider: inferProvider(live.model, live.provider),
          defaultEffort: efforts.includes('high') ? 'high' : (efforts[0] || 'high'),
          efforts,
          info: `已接入服务端模型：${live.model}`,
        });
      }
    }
    return [...base, ...extras];
  }, [serverModels, serverById, currentModel]);

  const orchestratorSubmodels = useMemo(
    () => [
      ...ORCHESTRATOR_SUBMODELS,
      ...rows.filter(row => row.id === 'deepseek-flash' || serverById.get(row.id)?.provider === 'token-plan'),
    ].map(sub => {
      const live = serverById.get(sub.id);
      const efforts = resolveModelEfforts(sub.id, live, THINKING_EFFORTS);
      return {
        ...sub,
        label: live?.label || sub.label,
        efforts,
        defaultEffort: efforts.includes(sub.defaultEffort) ? sub.defaultEffort : (efforts[0] || sub.defaultEffort),
      };
    }),
    [rows, serverById],
  );

  useLayoutEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = pageRect(anchorEl);
      const viewport = pageViewport();
      const popover = popoverRef.current;
      const submenu = submenuRef.current;
      const menuWidth = popover?.offsetWidth || 312;
      // Reserve both submenus on one side so changing models never places
      // the effort picker over the main list or moves the list during hover.
      const cascadeWidth = 336 + 176 + 2 * 8;
      const maxLeft = viewport.width - menuWidth - 12;
      const target = rect.left - 8;
      const flipLeft = target + cascadeWidth > maxLeft && target > (viewport.width - menuWidth) / 2;
      const left = flipLeft
        ? Math.min(maxLeft, Math.max(target, cascadeWidth + 12))
        : Math.max(12, Math.min(target, maxLeft - cascadeWidth));
      const menuHeight = popover?.offsetHeight ?? 0;
      const above = viewport.height - rect.top + 8;
      const below = viewport.height - rect.bottom - 8 - menuHeight;
      const bottom = Math.max(12, Math.min(viewport.height - menuHeight - 12,
        rect.top < menuHeight + 20 && below >= 12 ? below : above));
      setCoords({ left, bottom, flipLeft });
      if (popover && submenu && hoveredRowRef.current) {
        const available = menuHeight + bottom;
        const top = submenuOffset(popover, hoveredRowRef.current, submenu, available);
        setSubmenuTop(top);
        if (tier3Ref.current && hoveredSubRef.current) {
          setTier3Top(submenuOffset(submenu, hoveredSubRef.current, tier3Ref.current, available - top));
        }
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl, rows.length, hoveredRowId, hoveredOrchSubId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, anchorEl, onClose]);

  if (!open) return null;

  const activeHoverRow = rows.find(r => r.id === hoveredRowId) || null;
  const activeOrchSub = activeHoverRow?.isOrchestrator
    ? orchestratorSubmodels.find(sub => sub.id === hoveredOrchSubId) || null
    : null;

  const handleRowHover = (rowId: string) => {
    setHoveredRowId(rowId);
    if (rowId !== 'orchestrator') {
      setHoveredOrchSubId(null);
    }
  };

  const resolveEffectiveEffort = (isActiveModel: boolean, defaultEffort: string, efforts: readonly string[]) => {
    const candidate = isActiveModel ? currentEffort.toLowerCase() : defaultEffort;
    if (efforts.includes(candidate)) return candidate;
    if (efforts.includes(defaultEffort)) return defaultEffort;
    return efforts[0] || defaultEffort;
  };

  return createPortal(
    <div
      ref={popoverRef}
      id={menuId}
      className="iua-v2-model-portal"
      style={{ left: coords.left, bottom: coords.bottom }}
      role="dialog"
      aria-label="Model selection"
      aria-busy={modelSaving}
    >
      <div className="iua-v2-model-card">
        <header className="iua-v2-model-head">
          <span>Model</span>
        </header>

        <div className="iua-v2-model-list" role="menu" aria-label="Models">
          {rows.map(row => {
            const isOrch = !!row.isOrchestrator;
            const isCurrent = isOrch ? orchestratorEnabled : (!orchestratorEnabled && currentModel === row.id);
            const isHovered = hoveredRowId === row.id;
            const effectiveEffort = resolveEffectiveEffort(isCurrent, row.defaultEffort, row.efforts);
            const displayEffort = isOrch
              ? `${currentModelLabel} ${formatEffortLabel(currentEffort)}`
              : formatEffortLabel(effectiveEffort);

            return (
              <button
                key={row.id}
                ref={isHovered ? hoveredRowRef : undefined}
                type="button"
                role="menuitem"
                disabled={modelSaving}
                className={`iua-v2-model-row${isOrch ? ' is-orchestrator' : ''}${isHovered ? ' is-hovered' : ''}${isCurrent ? ' is-selected' : ''}`}
                onMouseEnter={() => handleRowHover(row.id)}
                onFocus={() => handleRowHover(row.id)}
                onClick={() => {
                  if (isOrch) {
                    const activeEfforts = resolveModelEfforts(currentModel, serverById.get(currentModel));
                    onToggleOrchestrator(true);
                    onSelectModel(currentModel, resolveEffectiveEffort(true, 'high', activeEfforts), true);
                  } else {
                    onSelectModel(row.id, resolveEffectiveEffort(currentModel === row.id, row.defaultEffort, row.efforts), false);
                  }
                }}
              >
                <span className="iua-v2-model-icon-slot" aria-hidden="true">
                  {isOrch ? <Workflow size={16} strokeWidth={1.7} /> : <ProviderModelIcon modelId={row.id} provider={row.provider} size={16} />}
                </span>
                <span className="iua-v2-model-label-group">
                  <span className="iua-v2-model-name">{row.label}</span>
                  <span className="iua-v2-model-effort">{displayEffort}</span>
                  {row.isNew ? (
                    <span className="iua-v2-new-pill" title={row.info}>
                      <span>New</span>
                      <Info size={11} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                  ) : row.provider === 'gemini' ? (
                    <span className="iua-v2-info-icon" title={row.info}>
                      <Info size={12.5} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                  ) : null}
                </span>
                <ChevronRight size={13} className="iua-v2-row-chevron" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      {activeHoverRow && (
        <div
          ref={submenuRef}
          className={`iua-v2-submenu${!activeHoverRow.isOrchestrator ? ' iua-v2-submenu-effort' : ''}${coords.flipLeft ? ' is-flip-left' : ''}`}
          style={{ top: submenuTop }}
          role="menu"
          aria-label={activeHoverRow.isOrchestrator ? 'Orchestrator lead models' : `${activeHoverRow.label} thinking effort`}
        >
          {activeHoverRow.isOrchestrator ? (
            <>
              {orchestratorSubmodels.map(sub => {
                const selected = orchestratorEnabled && currentModel === sub.id;
                const isSubHovered = hoveredOrchSubId === sub.id;
                const subEffort = resolveEffectiveEffort(selected, sub.defaultEffort, sub.efforts);
                return (
                  <button
                    key={sub.id}
                    ref={isSubHovered ? hoveredSubRef : undefined}
                    type="button"
                    role="menuitem"
                    disabled={modelSaving}
                    className={`iua-v2-sub-row${isSubHovered ? ' is-hovered' : ''}${selected ? ' is-selected' : ''}`}
                    onMouseEnter={() => setHoveredOrchSubId(sub.id)}
                    onFocus={() => setHoveredOrchSubId(sub.id)}
                    onClick={() => onSelectModel(sub.id, subEffort, true)}
                  >
                    <span className="iua-v2-model-icon-slot" aria-hidden="true">
                      <ProviderModelIcon modelId={sub.id} provider={sub.provider} size={16} />
                    </span>
                    <span className="iua-v2-sub-label">
                      <strong>{sub.label}</strong>
                      <span>{formatEffortLabel(subEffort)}</span>
                    </span>
                    <ChevronRight size={13} className="iua-v2-row-chevron" aria-hidden="true" />
                  </button>
                );
              })}

              {activeOrchSub && (
                <div
                  ref={tier3Ref}
                  className={`iua-v2-submenu iua-v2-submenu-effort iua-v2-submenu-tier3${coords.flipLeft ? ' is-flip-left' : ''}`}
                  style={{ top: tier3Top }}
                  role="menu"
                  aria-label={`${activeOrchSub.label} thinking effort`}
                >
                  <div className="iua-v2-sub-head iua-v2-sub-head-effort">
                    <span>Thinking effort</span>
                    <span className="iua-v2-info-icon" title="控制主控模型的思考深度与推理预算">
                      <Info size={13} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                  </div>
                  {activeOrchSub.efforts.map(level => {
                    const subEffectiveEffort = resolveEffectiveEffort(orchestratorEnabled && currentModel === activeOrchSub.id, activeOrchSub.defaultEffort, activeOrchSub.efforts);
                    const effortSelected = subEffectiveEffort === level;
                    const meta = EFFORT_LABELS[level];
                    return (
                      <button
                        key={level}
                        type="button"
                        role="menuitemradio"
                        aria-checked={effortSelected}
                        disabled={modelSaving}
                        title={meta?.desc}
                        className={`iua-v2-sub-row is-effort${effortSelected ? ' is-selected' : ''}`}
                        onClick={() => onSelectModel(activeOrchSub.id, level, true)}
                      >
                        <span className="iua-v2-sub-effort-label">{meta?.label || formatEffortLabel(level)}</span>
                        {effortSelected && <Check size={14} className="iua-v2-sub-check" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="iua-v2-sub-head iua-v2-sub-head-effort">
                <span>Thinking effort</span>
                <span className="iua-v2-info-icon" title="控制模型的思考深度与推理预算">
                  <Info size={13} strokeWidth={1.7} aria-hidden="true" />
                </span>
              </div>
              {activeHoverRow.efforts.map(level => {
                const rowEffectiveEffort = resolveEffectiveEffort(!orchestratorEnabled && currentModel === activeHoverRow.id, activeHoverRow.defaultEffort, activeHoverRow.efforts);
                const selected = rowEffectiveEffort === level;
                const meta = EFFORT_LABELS[level];
                return (
                  <button
                    key={level}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    disabled={modelSaving}
                    title={meta?.desc}
                    className={`iua-v2-sub-row is-effort${selected ? ' is-selected' : ''}`}
                    onClick={() => onSelectModel(activeHoverRow.id, level, false)}
                  >
                    <span className="iua-v2-sub-effort-label">{meta?.label || formatEffortLabel(level)}</span>
                    {selected && <Check size={14} className="iua-v2-sub-check" aria-hidden="true" />}
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
