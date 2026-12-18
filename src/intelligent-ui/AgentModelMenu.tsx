import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight, Info, Workflow } from 'lucide-react';
import { effortsForAgentModel } from '../../shared/agent-models';
import { ProviderModelIcon } from './AgentComposerIcons';

export type ServerModelOption = {
  model: string;
  label: string;
  provider?: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
};

type CuratedModelEntry = {
  id: string;
  label: string;
  provider: 'gemini' | 'claude' | 'deepseek' | 'openai' | 'other';
  defaultEffort: string;
  efforts: string[];
  isNew?: boolean;
  info: string;
  isOrchestrator?: boolean;
};

const THINKING_EFFORTS = ['low', 'medium', 'high'] as const;

const CURATED_MODELS: CuratedModelEntry[] = [
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    isNew: true,
    info: '旗舰多模态与高速推理模型，适合复杂创作编排与高精视觉任务。',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '均衡性能与深度分析能力，适合长上下文规划与脚本迭代。',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '超低延迟轻量模型，适合快速问答、草稿润色与即时修改。',
  },
  {
    id: 'orchestrator',
    label: 'Orchestrator',
    provider: 'gemini',
    defaultEffort: 'high',
    efforts: [...THINKING_EFFORTS],
    isNew: true,
    isOrchestrator: true,
    info: '多模型智能编排器：自动路由子任务，由主控模型统筹全局规划与质量验证。',
  },
  {
    id: 'claude-opus-5.5',
    label: 'Claude Opus 5.5',
    provider: 'claude',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '深度架构设计与长文本精细写作模型。',
  },
  {
    id: 'claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5',
    provider: 'claude',
    defaultEffort: 'medium',
    efforts: [...THINKING_EFFORTS],
    info: '高性价比日常编码、分镜撰写与多轮交互模型。',
  },
];

const ORCHESTRATOR_SUBMODELS = [
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'gemini' as const, defaultEffort: 'high' },
  { id: 'deepseek-flash', label: 'DeepSeek-V4.1-Flash-1017', provider: 'deepseek' as const, defaultEffort: 'high' },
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
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const [hoveredOrchSubId, setHoveredOrchSubId] = useState<string | null>(null);
  const [submenuTop, setSubmenuTop] = useState<number>(126);
  const [tier3Top, setTier3Top] = useState<number>(0);
  const [coords, setCoords] = useState<{ left: number; bottom: number; flipLeft: boolean; flipTier3Left: boolean }>({
    left: 16,
    bottom: 72,
    flipLeft: false,
    flipTier3Left: false,
  });

  useEffect(() => {
    if (!open) return;
    setHoveredRowId(orchestratorEnabled ? 'orchestrator' : currentModel);
    setHoveredOrchSubId(
      orchestratorEnabled && ORCHESTRATOR_SUBMODELS.some(sub => sub.id === currentModel)
        ? currentModel
        : null,
    );
    setTier3Top(0);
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
      if (live.model === currentModel || live.model === 'deepseek-flash') {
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
    () => ORCHESTRATOR_SUBMODELS.map(sub => {
      const live = serverById.get(sub.id);
      const efforts = resolveModelEfforts(sub.id, live, THINKING_EFFORTS);
      return {
        ...sub,
        label: live?.label || sub.label,
        efforts,
        defaultEffort: efforts.includes(sub.defaultEffort) ? sub.defaultEffort : (efforts[0] || sub.defaultEffort),
      };
    }),
    [serverById],
  );

  useLayoutEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const menuWidth = popoverRef.current?.offsetWidth || 312;
      const submenuWidth = 268;
      const tier3Width = 184;
      const left = Math.max(12, Math.min(rect.left - 8, window.innerWidth - menuWidth - 12));
      const menuHeight = popoverRef.current?.offsetHeight ?? 0;
      const above = window.innerHeight - rect.top + 8;
      const below = window.innerHeight - rect.bottom - 8 - menuHeight;
      const bottom = Math.max(12, Math.min(window.innerHeight - menuHeight - 12,
        rect.top < menuHeight + 20 && below >= 12 ? below : above));
      const flipLeft = left + menuWidth + submenuWidth + 16 > window.innerWidth;
      const flipTier3Left = flipLeft || left + menuWidth + submenuWidth + tier3Width + 24 > window.innerWidth;
      setCoords({ left, bottom, flipLeft, flipTier3Left });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl]);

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

  const handleRowHover = (rowId: string, el: HTMLButtonElement | null) => {
    setHoveredRowId(rowId);
    if (rowId !== 'orchestrator') {
      setHoveredOrchSubId(null);
    }
    if (el && popoverRef.current) {
      const rowRect = el.getBoundingClientRect();
      const popRect = popoverRef.current.getBoundingClientRect();
      setSubmenuTop(Math.max(16, rowRect.top - popRect.top - 6));
    }
  };

  const handleOrchSubHover = (subId: string, el: HTMLButtonElement | null) => {
    setHoveredOrchSubId(subId);
    if (el && submenuRef.current) {
      const rowRect = el.getBoundingClientRect();
      const subRect = submenuRef.current.getBoundingClientRect();
      setTier3Top(Math.max(0, rowRect.top - subRect.top - 6));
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
                type="button"
                role="menuitem"
                disabled={modelSaving}
                className={`iua-v2-model-row${isOrch ? ' is-orchestrator' : ''}${isHovered ? ' is-hovered' : ''}${isCurrent ? ' is-selected' : ''}`}
                onMouseEnter={e => handleRowHover(row.id, e.currentTarget)}
                onFocus={e => handleRowHover(row.id, e.currentTarget)}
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
                    type="button"
                    role="menuitem"
                    disabled={modelSaving}
                    className={`iua-v2-sub-row${isSubHovered ? ' is-hovered' : ''}${selected ? ' is-selected' : ''}`}
                    onMouseEnter={e => handleOrchSubHover(sub.id, e.currentTarget)}
                    onFocus={e => handleOrchSubHover(sub.id, e.currentTarget)}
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
                  className={`iua-v2-submenu iua-v2-submenu-effort iua-v2-submenu-tier3${coords.flipTier3Left ? ' is-flip-left' : ''}`}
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
