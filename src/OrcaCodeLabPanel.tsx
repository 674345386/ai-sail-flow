import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Copy,
  Cpu,
  Eye,
  GitBranch,
  GitCompare,
  LoaderCircle,
  Maximize2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AGENT_HARNESS_LABELS,
  type AgentHarnessId,
  type OrcaAgentState,
  type OrcaBudgetSnapshot,
  type OrcaCodingArtifact,
  type OrcaCodingTier,
  type OrcaHarnessDescriptor,
  type OrcaRouteProposal,
} from '../shared/orca';
import { AGENT_MODELS, effortsForAgentModel, modelChoiceKey } from '../shared/agent-models';
import { api } from './api';
import { codePreviewHtml } from './experiment-code-runs';
import './orca-code-lab.css';

interface OrcaOverviewResponse {
  activeHarness: AgentHarnessId;
  harnesses: OrcaHarnessDescriptor[];
  codingRuns: OrcaCodingArtifact[];
  activeCompareRunIds: string[];
  lastBakeoffId?: string;
  lastPipelineId?: string;
  budget?: OrcaBudgetSnapshot;
}

interface ModelOption {
  model: string;
  label: string;
  provider?: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
}

type CompareDimensionMode = 'approach' | 'model' | 'matrix';

interface ApproachDraft {
  id: string;
  title: string;
  summary: string;
  approach: string;
  selected: boolean;
  recommended?: boolean;
}

interface GeneratedChannel {
  key: string;
  harness: AgentHarnessId;
  model: string;
  modelLabel: string;
  effort: string;
  approach: string;
  title: string;
}

const MAX_COMPARE_CHANNELS = 6;

const DEFAULT_CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://fonts.googleapis.com; img-src data: blob: https:; font-src data: https://fonts.gstatic.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; connect-src https:;">`;

function buildSandboxedDocument(html: string, runId: string): string {
  const safeRunId = JSON.stringify(runId);
  const errorBridge = `<script>
(function(){
  var runId = ${safeRunId};
  function report(msg){
    try { window.parent.postMessage({ type: 'orca-runtime-error', runId: runId, message: String(msg || 'Unknown runtime error').slice(0, 500) }, '*'); } catch (_) {}
  }
  window.addEventListener('error', function(e){
    var loc = e.filename ? (' @ ' + e.filename + ':' + e.lineno) : '';
    report((e.message || 'Script error') + loc);
  });
  window.addEventListener('unhandledrejection', function(e){
    var reason = e.reason && e.reason.message ? e.reason.message : String(e.reason || 'Unhandled promise rejection');
    report('UnhandledRejection: ' + reason);
  });
})();
</script>`;
  const trimmed = html.trim();
  const hasCsp = /http-equiv\s*=\s*["']content-security-policy["']/i.test(trimmed);
  const headInjection = `${hasCsp ? '' : DEFAULT_CSP_META}\n${errorBridge}`;
  if (/<head[\s>]/i.test(trimmed)) {
    return trimmed.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}`);
  }
  if (/<html[\s>]/i.test(trimmed)) {
    return trimmed.replace(/<html([^>]*)>/i, `<html$1><head>${headInjection}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8" />${headInjection}</head><body>${trimmed}</body></html>`;
}

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function OrcaLiveFrame({ artifact, reloadKey }: { artifact: OrcaCodingArtifact; reloadKey: number }) {
  const srcDoc = useMemo(() => {
    const raw = codePreviewHtml(artifact);
    if (!raw.trim()) return '';
    return buildSandboxedDocument(raw, artifact.runId);
  }, [artifact.html, artifact.files, artifact.entryPath, artifact.runId]);

  if (artifact.status === 'running' && !srcDoc) {
    return (
      <div className="orca-empty">
        <LoaderCircle size={22} className="spin" />
        <p>正在隔离工作区运行 <strong>{artifact.model}</strong> 生成代码与预览…</p>
      </div>
    );
  }

  if (!srcDoc) {
    return (
      <div className="orca-empty">
        <Code2 size={22} />
        <p>{artifact.error || '当前运行产物暂未包含可渲染的 HTML 入口文件。'}</p>
      </div>
    );
  }

  return (
    <iframe
      key={`${artifact.runId}:${reloadKey}`}
      className="orca-iframe"
      title={`Code Lab 预览：${artifact.title}`}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
    />
  );
}

export default function OrcaCodeLabPanel({
  projectId,
  defaultTitle,
  defaultPrompt,
  orca,
  modelOptions,
  currentModel,
  currentEffort,
  disabled = false,
  active,
  openRequest,
  onOrcaChange,
  onDraft,
  onSendPrompt,
}: {
  projectId: string;
  defaultTitle?: string;
  defaultPrompt?: string;
  orca?: OrcaAgentState;
  modelOptions: ModelOption[];
  currentModel: string;
  currentEffort: string;
  disabled?: boolean;
  active: boolean;
  openRequest?: { runId: string };
  onOrcaChange?: (next: OrcaAgentState) => void;
  onDraft: (text: string) => void;
  onSendPrompt: (text: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'single' | 'compare' | 'bakeoff'>('single');
  const [fullscreenCompareRunId, setFullscreenCompareRunId] = useState<string | null>(null);
  const [stageMode, setStageMode] = useState<'preview' | 'split' | 'code'>('preview');
  useEffect(() => {
    if (viewMode !== 'compare') setFullscreenCompareRunId(null);
  }, [viewMode]);
  useEffect(() => {
    if (!fullscreenCompareRunId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreenCompareRunId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenCompareRunId]);
  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const [judgeOpen, setJudgeOpen] = useState(false);
  const runMenuRef = useRef<HTMLDivElement | null>(null);
  const judgeMenuRef = useRef<HTMLDivElement | null>(null);
  const [harnesses, setHarnesses] = useState<OrcaHarnessDescriptor[]>([
    {
      id: 'codex',
      label: AGENT_HARNESS_LABELS.codex,
      available: true,
      primary: true,
      supportsParallelRuns: true,
      description: '主力 Codex App Server 执行引擎',
    },
    {
      id: 'claude-sdk',
      label: AGENT_HARNESS_LABELS['claude-sdk'],
      available: false,
      primary: false,
      supportsParallelRuns: true,
      description: '预留横向扩展槽位',
    },
    {
      id: 'antigravity-sdk',
      label: AGENT_HARNESS_LABELS['antigravity-sdk'],
      available: false,
      primary: false,
      supportsParallelRuns: true,
      description: '预留横向扩展槽位',
    },
    {
      id: 'deepseek-harness',
      label: AGENT_HARNESS_LABELS['deepseek-harness'],
      available: false,
      primary: false,
      supportsParallelRuns: true,
      description: '预留横向扩展槽位',
    },
  ]);
  const [budget, setBudget] = useState<OrcaBudgetSnapshot | undefined>(undefined);
  const [localRuns, setLocalRuns] = useState<OrcaCodingArtifact[]>(() => orca?.codingRuns || []);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [compareIds, setCompareIds] = useState<string[]>(() => orca?.activeCompareRunIds || []);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyAction, setBusyAction] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [bannerInfo, setBannerInfo] = useState('');
  const [copied, setCopied] = useState(false);

  // Dismiss floating popovers on outside click or Escape
  useEffect(() => {
    if (!runMenuOpen && !judgeOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (runMenuOpen && runMenuRef.current && target && !runMenuRef.current.contains(target)) {
        setRunMenuOpen(false);
      }
      if (judgeOpen && judgeMenuRef.current && target && !judgeMenuRef.current.contains(target)) {
        setJudgeOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setRunMenuOpen(false);
        setJudgeOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [runMenuOpen, judgeOpen]);

  // Sync from live SSE agent.orca state
  useEffect(() => {
    if (!orca) return;
    setLocalRuns(orca.codingRuns || []);
    if (orca.activeCompareRunIds?.length) {
      setCompareIds(current => current.length ? current : orca.activeCompareRunIds!.slice(0, 4));
    }
  }, [orca]);

  const runs = localRuns;

  // Fetch Orca overview when tab activates
  const refreshOverview = useCallback(async () => {
    try {
      const overview = await api<OrcaOverviewResponse>(`/api/projects/${projectId}/agent/orca`);
      setHarnesses(overview.harnesses);
      setBudget(overview.budget);
      setLocalRuns(overview.codingRuns || []);
      onOrcaChange?.({
        activeHarness: overview.activeHarness,
        codingRuns: overview.codingRuns || [],
        activeCompareRunIds: overview.activeCompareRunIds,
        lastBakeoffId: overview.lastBakeoffId,
        lastPipelineId: overview.lastPipelineId,
      });
    } catch {
      /* SSE keeps state synchronized even if overview fetch fails transiently. */
    }
  }, [projectId, onOrcaChange]);

  useEffect(() => {
    if (active) void refreshOverview();
  }, [active, refreshOverview]);

  // A fresh request also reopens the same result after the user switched to compare/code.
  useLayoutEffect(() => {
    if (!openRequest) return;
    setSelectedRunId(openRequest.runId);
    setViewMode('single');
    setStageMode('preview');
    setRunMenuOpen(false);
    setJudgeOpen(false);
  }, [openRequest]);

  // Keep selectedRunId valid
  useEffect(() => {
    if (!runs.length) {
      setSelectedRunId('');
      return;
    }
    if (!selectedRunId || !runs.some(run => run.runId === selectedRunId)) {
      setSelectedRunId(runs[runs.length - 1].runId);
    }
  }, [runs, selectedRunId]);

  const selectedRun = useMemo(
    () => runs.find(run => run.runId === selectedRunId) || runs[runs.length - 1],
    [runs, selectedRunId],
  );

  // Keep selectedFilePath valid for selectedRun
  useEffect(() => {
    if (!selectedRun) {
      setSelectedFilePath('');
      return;
    }
    if (!selectedFilePath || !selectedRun.files.some(file => file.path === selectedFilePath)) {
      setSelectedFilePath(selectedRun.files[0]?.path || selectedRun.entryPath || 'index.html');
    }
  }, [selectedRun, selectedFilePath]);

  const defaultCompareIds = useMemo(
    () => runs.slice(-Math.min(4, runs.length)).map(run => run.runId),
    [runs],
  );

  // Keep compareIds valid (1–4 selected runs, ordered consistently with runs)
  const effectiveCompareIds = useMemo(() => {
    const validSet = new Set(compareIds.filter(id => runs.some(run => run.runId === id)));
    if (validSet.size > 0) {
      return runs.filter(run => validSet.has(run.runId)).map(run => run.runId).slice(0, 4);
    }
    return defaultCompareIds;
  }, [compareIds, runs, defaultCompareIds]);

  const allDefaultCompared = defaultCompareIds.length > 0
    && effectiveCompareIds.length === defaultCompareIds.length
    && defaultCompareIds.every(id => effectiveCompareIds.includes(id));

  // Listen for iframe runtime errors and report them to Objective Judge
  const runtimeBufferRef = useRef<Map<string, Set<string>>>(new Map());
  const runtimeTimerRef = useRef<Map<string, number>>(new Map());

  const upsertRun = useCallback((updated: OrcaCodingArtifact) => {
    setLocalRuns(prev => {
      const next = prev.some(item => item.runId === updated.runId)
        ? prev.map(item => (item.runId === updated.runId ? updated : item))
        : [...prev, updated];
      onOrcaChange?.({
        activeHarness: orca?.activeHarness || 'codex',
        codingRuns: next,
        activeCompareRunIds: orca?.activeCompareRunIds,
        lastBakeoffId: orca?.lastBakeoffId,
        lastPipelineId: orca?.lastPipelineId,
      });
      return next;
    });
  }, [onOrcaChange, orca?.activeHarness, orca?.activeCompareRunIds, orca?.lastBakeoffId, orca?.lastPipelineId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; runId?: string; message?: string } | null;
      if (!payload || payload.type !== 'orca-runtime-error' || !payload.runId || !payload.message) return;
      const runId = payload.runId;
      if (!runs.some(run => run.runId === runId)) return;
      const set = runtimeBufferRef.current.get(runId) || new Set<string>();
      if (set.has(payload.message)) return;
      set.add(payload.message);
      runtimeBufferRef.current.set(runId, set);

      const existingTimer = runtimeTimerRef.current.get(runId);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timer = window.setTimeout(() => {
        const errors = Array.from(runtimeBufferRef.current.get(runId) || []);
        if (!errors.length) return;
        void api<OrcaCodingArtifact>(`/api/projects/${projectId}/agent/orca/runs/${encodeURIComponent(runId)}/runtime-errors`, {
          method: 'POST',
          body: JSON.stringify({ errors }),
        }).then(upsertRun).catch(() => {});
      }, 500);
      runtimeTimerRef.current.set(runId, timer);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      for (const timer of runtimeTimerRef.current.values()) window.clearTimeout(timer);
      runtimeTimerRef.current.clear();
    };
  }, [projectId, runs, upsertRun]);

  // Selectable models
  const selectableModels = useMemo(() => {
    const map = new Map<string, { model: string; label: string; provider?: string }>();
    for (const option of modelOptions) {
      map.set(modelChoiceKey(option.model), { model: option.model, label: option.label || option.model, provider: option.provider });
    }
    for (const builtin of AGENT_MODELS) {
      if (builtin.provider === 'token-plan') continue; // Only offer enabled channels from modelOptions.
      const key = modelChoiceKey(builtin.id);
      if (!map.has(key)) map.set(key, { model: builtin.id, label: builtin.label });
    }
    return Array.from(map.values());
  }, [modelOptions]);

  // Unified Comparison Dimension Configurator state
  const [bakeoffTier, setBakeoffTier] = useState<'auto' | OrcaCodingTier>('auto');
  const [bakeoffMountMcp, setBakeoffMountMcp] = useState(true);
  const [bakeoffRunLlmReview] = useState(false);
  const [compareDim, setCompareDim] = useState<CompareDimensionMode>('approach');
  const [singleModel, setSingleModel] = useState<string>(currentModel);
  const [selectedModels, setSelectedModels] = useState<string[]>(() => {
    const second = selectableModels.find(m => m.model !== currentModel)?.model;
    return second ? [currentModel, second] : [currentModel];
  });
  const [compareEffort, setCompareEffort] = useState<string>('low');
  const compareEffortOptions = useMemo(() => {
    const activeModels = compareDim === 'approach'
      ? [singleModel]
      : (selectedModels.length ? selectedModels : [currentModel]);
    const optionMap = new Map(modelOptions.map(item => [item.model, item]));
    const perModel = activeModels.map(modelId => {
      const live = optionMap.get(modelId)?.supportedReasoningEfforts?.map(e => e.reasoningEffort).filter(Boolean);
      return live?.length ? live : [...effortsForAgentModel(modelId)];
    });
    const common = perModel.reduce((acc, list) => acc.filter(item => list.includes(item)));
    return common.length ? common : perModel[0] || ['low', 'high'];
  }, [compareDim, singleModel, selectedModels, currentModel, modelOptions]);
  useEffect(() => {
    if (!compareEffortOptions.includes(compareEffort)) {
      setCompareEffort(compareEffortOptions.includes('low') ? 'low' : compareEffortOptions[0] || 'high');
    }
  }, [compareEffortOptions, compareEffort]);
  const [singleApproach, setSingleApproach] = useState<string>('同一路线：高质量交互原型实现');
  const [approaches, setApproaches] = useState<ApproachDraft[]>([
    {
      id: 'route-a',
      title: '路线 A：极简高交互原理解构',
      summary: '纯 Canvas 2D / 原生 DOM，优先保证低延迟交互、参数可调与结构清晰。',
      approach: '极简高交互原理解构：纯 Canvas 2D / 原生 DOM，强调低延迟交互控制面板与清晰视觉层级。',
      selected: true,
      recommended: true,
    },
    {
      id: 'route-b',
      title: '路线 B：视觉表现力与动效优先',
      summary: '强化光影层次、物理缓动微动效与沉浸式画廊氛围。',
      approach: '视觉表现力与动效优先：强化光影层次、细腻微动效、景深与沉浸式画廊质感。',
      selected: true,
      recommended: true,
    },
    {
      id: 'route-c',
      title: '路线 C：实验性架构与差异化表达',
      summary: '采用程序化构图、多视图联动或参数化实验画布做差异化探索。',
      approach: '实验性架构与差异化表达：尝试程序化视觉、多视图联动或数据驱动参数化构图。',
      selected: false,
      recommended: false,
    },
  ]);
  const [routeProposalSource, setRouteProposalSource] = useState<'default' | 'ai' | 'fallback'>('default');

  const resolvedTitle = useMemo(
    () => defaultTitle?.trim() || defaultPrompt?.trim().slice(0, 24) || '编码对比实验',
    [defaultTitle, defaultPrompt],
  );
  const resolvedPrompt = useMemo(
    () => defaultPrompt?.trim()
      || (defaultTitle?.trim()
        ? `请围绕当前创意「${defaultTitle.trim()}」构建一个可交互、视觉精致且可直接运行的 HTML5 前端原型。`
        : '请构建一个可交互、视觉精致且可直接运行的 HTML5 前端原型。'),
    [defaultPrompt, defaultTitle],
  );

  const modelLabelMap = useMemo(
    () => new Map(selectableModels.map(item => [item.model, item.label])),
    [selectableModels],
  );

  const checkedApproaches = useMemo(
    () => approaches.filter(item => item.selected),
    [approaches],
  );

  // Compute generated channels ONLY from checked routes x selected models
  const generatedChannels = useMemo<GeneratedChannel[]>(() => {
    const activeModels = compareDim === 'approach'
      ? [singleModel]
      : (selectedModels.length ? selectedModels : [currentModel]);
    const activeApproaches = compareDim === 'model'
      ? [{ title: singleApproach.trim() || '默认统一路线', approach: singleApproach.trim() || '默认统一路线' }]
      : checkedApproaches.map((item, idx) => ({
          title: item.title.trim() || `路线 ${String.fromCharCode(65 + idx)}`,
          approach: item.approach.trim() || item.summary.trim() || item.title.trim() || `路线 ${String.fromCharCode(65 + idx)}`,
        }));

    const baseTitle = resolvedTitle;
    const channels: GeneratedChannel[] = [];
    for (const item of activeApproaches) {
      for (const model of activeModels) {
        const modelLabel = modelLabelMap.get(model) || model;
        const title = compareDim === 'approach'
          ? item.title
          : compareDim === 'model'
            ? `${baseTitle} · ${modelLabel}`
            : `${item.title} × ${modelLabel}`;
        channels.push({
          key: `${model}::${item.title}::${channels.length}`,
          harness: 'codex',
          model,
          modelLabel,
          effort: compareEffort,
          approach: item.approach,
          title: title.slice(0, 120),
        });
      }
    }
    return channels;
  }, [compareDim, singleModel, selectedModels, currentModel, singleApproach, checkedApproaches, resolvedTitle, modelLabelMap, compareEffort]);

  const channelDimensionSummary = useMemo(() => {
    if (compareDim === 'approach') return `1 模型 × ${checkedApproaches.length} 路线`;
    if (compareDim === 'model') return `${Math.max(1, selectedModels.length)} 模型 × 1 路线`;
    return `${checkedApproaches.length} 路线 × ${Math.max(1, selectedModels.length)} 模型`;
  }, [compareDim, checkedApproaches.length, selectedModels.length]);

  const handleProposeRoutes = async () => {
    setBusyAction('propose-routes');
    setBannerError('');
    setBannerInfo('');
    try {
      const targetModel = (compareDim === 'approach' ? singleModel : selectedModels[0]) || currentModel;
      const res = await api<{ routes: OrcaRouteProposal[]; model: string; source: 'ai' | 'fallback' }>(
        `/api/projects/${projectId}/agent/orca/propose-routes`,
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: resolvedPrompt,
            model: targetModel,
            count: 3,
          }),
        },
      );
      const recommendedCount = res.routes.filter(r => r.recommended).length;
      setApproaches(res.routes.map((route, idx) => ({
        id: route.id || `route-${idx + 1}`,
        title: route.title,
        summary: route.summary,
        approach: route.approach,
        selected: recommendedCount >= 1 ? Boolean(route.recommended) : idx < 2,
        recommended: route.recommended,
      })));
      setRouteProposalSource(res.source);
      setBannerInfo(
        res.source === 'ai'
          ? `已根据当前需求生成 ${res.routes.length} 条差异化候选路线，请勾选要对比的路线后点击「开始执行」。`
          : `已生成 ${res.routes.length} 条默认候选路线，可勾选或编辑后点击「开始执行」。`,
      );
    } catch (failure) {
      setBannerError(failure instanceof Error ? failure.message : '生成候选路线失败');
    } finally {
      setBusyAction('');
    }
  };

  const toggleSelectedModel = (modelId: string) => {
    setSelectedModels(prev => {
      if (prev.includes(modelId)) {
        if (prev.length <= 1) return prev;
        return prev.filter(item => item !== modelId);
      }
      return [...prev, modelId];
    });
  };

  const handleRerunJudge = async (run: OrcaCodingArtifact) => {
    setBusyAction(`judge:${run.runId}`);
    setBannerError('');
    setBannerInfo('');
    try {
      const updated = await api<OrcaCodingArtifact>(`/api/projects/${projectId}/agent/orca/runs/${encodeURIComponent(run.runId)}/judge`, {
        method: 'POST',
      });
      upsertRun(updated);
      setBannerInfo(`已完成裁判校验：${updated.judge?.score ?? 0} 分（${updated.judge?.status || 'done'}）`);
    } catch (failure) {
      setBannerError(failure instanceof Error ? failure.message : '重跑裁判失败');
    } finally {
      setBusyAction('');
    }
  };


  const handleAdopt = async (run: OrcaCodingArtifact) => {
    setBusyAction(`adopt:${run.runId}`);
    setBannerError('');
    setBannerInfo('');
    try {
      const result = await api<{ artifact: OrcaCodingArtifact; copiedFiles: string[] }>(`/api/projects/${projectId}/agent/orca/runs/${encodeURIComponent(run.runId)}/adopt`, {
        method: 'POST',
      });
      setLocalRuns(prev => prev.map(item => ({
        ...item,
        adopted: item.runId === result.artifact.runId,
      })));
      setBannerInfo(`已采纳「${run.title}」，并将 ${result.copiedFiles.length} 个文件合并到主工作区。`);
    } catch (failure) {
      setBannerError(failure instanceof Error ? failure.message : '采纳方案失败');
    } finally {
      setBusyAction('');
    }
  };

  const handleSendFixToAgent = (run: OrcaCodingArtifact) => {
    const failedChecks = (run.judge?.checks || [])
      .filter(check => check.status !== 'pass')
      .map(check => `- [${check.status.toUpperCase()}] ${check.name}: ${check.summary}${check.details ? `\n  ${check.details}` : ''}`);
    const runtimeErrs = (run.judge?.runtimeErrors || []).map(err => `- RuntimeError: ${err}`);
    const reviewIssues = (run.llmReview?.suggestions || []).map(s => `- LLM 评审建议: ${s}`);
    const diagnostic = [...failedChecks, ...runtimeErrs, ...reviewIssues].join('\n') || '请优化交互细节与视觉质感。';
    const prompt = `请修复 Code Lab 运行「${run.title}」(runId: ${run.runId}) 的以下问题，并重新调用 publish_coding_preview 发布更新后的预览：\n${diagnostic}`;
    onSendPrompt(prompt);
  };

  const handleCopyCode = async () => {
    const activeFile = selectedRun?.files.find(file => file.path === selectedFilePath);
    const content = activeFile?.content || selectedRun?.html || '';
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setBannerError('复制代码失败，请手动选中复制。');
    }
  };

  const handleLaunchBakeoff = async () => {
    if (generatedChannels.length < 1 || generatedChannels.length > MAX_COMPARE_CHANNELS) return;
    setBusyAction('bakeoff');
    setBannerError('');
    setBannerInfo('');
    try {
      const response = await api<{ bakeoffId: string; runs: OrcaCodingArtifact[] }>(`/api/projects/${projectId}/agent/orca/bakeoff`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: resolvedPrompt,
          title: resolvedTitle,
          tier: bakeoffTier === 'auto' ? undefined : bakeoffTier,
          mountMcp: bakeoffMountMcp,
          runLlmReview: bakeoffRunLlmReview,
          reviewerModel: bakeoffRunLlmReview ? currentModel : undefined,
          contenders: generatedChannels.map(channel => ({
            harness: channel.harness,
            model: channel.model,
            effort: channel.effort || undefined,
            approach: channel.approach,
            title: channel.title,
          })),
        }),
      });
      const newRunIds = response.runs.map(run => run.runId);
      setLocalRuns(prev => {
        const existing = new Set(prev.map(item => item.runId));
        return [...prev, ...response.runs.filter(run => !existing.has(run.runId))];
      });
      setCompareIds(newRunIds.slice(0, 4));
      setViewMode(newRunIds.length >= 2 ? 'compare' : 'single');
      if (newRunIds[0]) setSelectedRunId(newRunIds[0]);
      void refreshOverview();
      setBannerInfo(`已通过 RunMatrix 并行启动 ${response.runs.length} 个隔离通道（${channelDimensionSummary}），结果将实时回流。`);
    } catch (failure) {
      setBannerError(failure instanceof Error ? failure.message : '启动对比实验失败');
    } finally {
      setBusyAction('');
    }
  };

  const toggleCompareRun = (runId: string) => {
    const current = effectiveCompareIds;
    if (current.includes(runId)) {
      if (current.length <= 1) return;
      setCompareIds(current.filter(id => id !== runId));
      return;
    }
    setCompareIds(current.length >= 4 ? [...current.slice(1), runId] : [...current, runId]);
  };

  const activeCodeContent = useMemo(() => {
    if (!selectedRun) return '';
    return selectedRun.files.find(file => file.path === selectedFilePath)?.content || selectedRun.html || '';
  }, [selectedRun, selectedFilePath]);

  const judgeDetailsText = useMemo(() => {
    if (!selectedRun?.judge) return '';
    const lines: string[] = [];
    for (const check of selectedRun.judge.checks) {
      if (check.status !== 'pass' && check.details) {
        lines.push(`[${check.name}] ${check.details}`);
      }
    }
    for (const err of selectedRun.judge.runtimeErrors || []) {
      lines.push(`[Browser Runtime] ${err}`);
    }
    return lines.join('\n');
  }, [selectedRun]);

  const tooManyChannels = generatedChannels.length > MAX_COMPARE_CHANNELS;
  const selectedRunIndex = selectedRun ? runs.findIndex(item => item.runId === selectedRun.runId) : -1;
  const hasJudgeIssue = Boolean(
    selectedRun && (
      (selectedRun.judge && selectedRun.judge.status !== 'pass')
      || (selectedRun.judge?.runtimeErrors && selectedRun.judge.runtimeErrors.length > 0)
      || (selectedRun.llmReview && selectedRun.llmReview.status !== 'pass')
    ),
  );
  const activeHarness = harnesses.find(item => item.available) || harnesses[0];

  return (
    <section className="orca-lab" aria-label="Code Lab 编码实验台">
      <header className="orca-bar">
        <div className="orca-bar-left">
          <div className="orca-mode-tabs" role="tablist" aria-label="Code Lab 视图模式">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'single'}
              className={viewMode === 'single' ? 'is-active' : ''}
              onClick={() => setViewMode('single')}
            >
              <Eye size={13} aria-hidden="true" />
              <span>预览</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'compare'}
              className={viewMode === 'compare' ? 'is-active' : ''}
              onClick={() => setViewMode('compare')}
            >
              <GitCompare size={13} aria-hidden="true" />
              <span>对比{runs.length >= 2 ? ` (${runs.length})` : ''}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'bakeoff'}
              className={viewMode === 'bakeoff' ? 'is-active' : ''}
              onClick={() => setViewMode('bakeoff')}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>实验配置</span>
            </button>
          </div>

          {viewMode === 'single' && selectedRun && (
            <div className="orca-popover-anchor" ref={runMenuRef}>
              <button
                type="button"
                className={`orca-run-switcher${runMenuOpen ? ' is-open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={runMenuOpen}
                title={`${selectedRun.title} (${selectedRun.model})`}
                onClick={() => {
                  setJudgeOpen(false);
                  setRunMenuOpen(open => !open);
                }}
              >
                {selectedRun.status === 'running' && <LoaderCircle size={12} className="spin" />}
                {runs.length > 1 && <span className="orca-run-index">v{selectedRunIndex + 1}</span>}
                <span className="orca-run-switcher-title">{selectedRun.title}</span>
                {runs.length > 1 && <span className="orca-run-count">{runs.length}</span>}
                <ChevronDown size={13} className="orca-chevron" aria-hidden="true" />
              </button>

              {runMenuOpen && (
                <div className="orca-popover orca-run-popover" role="listbox" aria-label="切换运行版本">
                  <div className="orca-popover-head">
                    <strong>运行版本 ({runs.length})</strong>
                    <span>点击切换预览</span>
                  </div>
                  <div className="orca-run-popover-list">
                    {runs.map((run, idx) => {
                      const activeItem = selectedRun.runId === run.runId;
                      return (
                        <button
                          key={run.runId}
                          type="button"
                          role="option"
                          aria-selected={activeItem}
                          className={`orca-run-option${activeItem ? ' is-selected' : ''}`}
                          onClick={() => {
                            setSelectedRunId(run.runId);
                            setRunMenuOpen(false);
                          }}
                        >
                          <span className="orca-run-index">v{idx + 1}</span>
                          <span className="orca-run-option-main">
                            <strong>{run.title}</strong>
                            <small>
                              {run.model}
                              {run.durationMs ? ` · ${formatDuration(run.durationMs)}` : ''}
                            </small>
                          </span>
                          <span className="orca-run-option-badges">
                            {run.adopted && <span className="orca-adopted-tag"><Check size={10} /> 已采纳</span>}
                            {run.judge && <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {viewMode === 'single' && selectedRun && (
          <div className="orca-bar-right">
            <div className="orca-stage-tabs" role="tablist" aria-label="预览与源码视图">
              <button
                type="button"
                role="tab"
                aria-selected={stageMode === 'preview'}
                className={stageMode === 'preview' ? 'is-active' : ''}
                onClick={() => setStageMode('preview')}
              >
                <Eye size={12} aria-hidden="true" />
                <span>预览</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stageMode === 'split'}
                className={stageMode === 'split' ? 'is-active' : ''}
                onClick={() => setStageMode('split')}
              >
                <Columns2 size={12} aria-hidden="true" />
                <span>分栏</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stageMode === 'code'}
                className={stageMode === 'code' ? 'is-active' : ''}
                onClick={() => setStageMode('code')}
              >
                <Code2 size={12} aria-hidden="true" />
                <span>源码</span>
              </button>
            </div>

            <div className="orca-icon-actions">
              <button
                type="button"
                className="orca-icon-btn"
                title="重新加载预览"
                aria-label="重新加载预览"
                onClick={() => setReloadKey(key => key + 1)}
              >
                <RefreshCw size={13} />
              </button>
              <button
                type="button"
                className="orca-icon-btn"
                title={copied ? '已复制源码' : '复制当前文件源码'}
                aria-label="复制当前文件源码"
                onClick={() => { void handleCopyCode(); }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>

            {selectedRun.judge && (
              <div className="orca-popover-anchor" ref={judgeMenuRef}>
                <button
                  type="button"
                  className={`orca-judge-trigger is-${selectedRun.judge.status}${judgeOpen ? ' is-open' : ''}`}
                  aria-expanded={judgeOpen}
                  aria-haspopup="dialog"
                  title="查看检验详情与运行信息"
                  onClick={() => {
                    setRunMenuOpen(false);
                    setJudgeOpen(open => !open);
                  }}
                >
                  {selectedRun.judge.status === 'pass' ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                  <span>{selectedRun.judge.score}</span>
                  <ChevronDown size={11} className="orca-chevron" aria-hidden="true" />
                </button>

                {judgeOpen && (
                  <div className="orca-popover orca-judge-popover" role="dialog" aria-label="检验详情与运行信息">
                    <div className="orca-popover-head">
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className={`orca-score-badge is-${selectedRun.judge.status}`}>
                          {selectedRun.judge.score}/100 · {selectedRun.judge.status.toUpperCase()}
                        </span>
                        <strong>自动检验</strong>
                      </div>
                      <button
                        type="button"
                        className="orca-text-btn"
                        disabled={disabled || busyAction === `judge:${selectedRun.runId}`}
                        onClick={() => { void handleRerunJudge(selectedRun); }}
                      >
                        {busyAction === `judge:${selectedRun.runId}` ? <LoaderCircle size={11} className="spin" /> : <RefreshCw size={11} />}
                        <span>重新校验</span>
                      </button>
                    </div>

                    <p className="orca-judge-popover-summary">{selectedRun.judge.summary}</p>

                    <div className="orca-judge-popover-checks">
                      {selectedRun.judge.checks.map(check => (
                        <div key={`${check.kind}:${check.name}`} className={`orca-judge-check-row is-${check.status}`}>
                          <span className="orca-judge-check-dot" aria-hidden="true" />
                          <div>
                            <strong>{check.name}</strong>
                            <span>{check.summary}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {judgeDetailsText && <div className="orca-judge-details">{judgeDetailsText}</div>}

                    {selectedRun.llmReview && (
                      <div className="orca-judge-popover-section">
                        <div className="orca-popover-subhead">
                          <span>LLM 评审</span>
                          <span className={`orca-score-badge is-${selectedRun.llmReview.status}`}>
                            {selectedRun.llmReview.score}/100
                          </span>
                        </div>
                        <p className="orca-judge-popover-summary">{selectedRun.llmReview.summary}</p>
                      </div>
                    )}

                    <div className="orca-judge-popover-meta">
                      <span>{selectedRun.harness} / {selectedRun.model}</span>
                      {selectedRun.mcpMounted && <span>MCP</span>}
                      {selectedRun.workspaceRelPath && <code>{selectedRun.workspaceRelPath}</code>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {hasJudgeIssue && (
              <button
                type="button"
                className="orca-btn is-danger"
                disabled={disabled}
                onClick={() => handleSendFixToAgent(selectedRun)}
              >
                <Wrench size={12} />
                <span>发回修复</span>
              </button>
            )}

            <button
              type="button"
              className={`orca-cta-pill${selectedRun.adopted ? ' is-adopted' : ''}`}
              disabled={disabled || selectedRun.status === 'running' || busyAction === `adopt:${selectedRun.runId}`}
              onClick={() => { void handleAdopt(selectedRun); }}
            >
              {busyAction === `adopt:${selectedRun.runId}` ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />}
              <span>{selectedRun.adopted ? '已采纳' : '采纳此方案'}</span>
            </button>
          </div>
        )}
      </header>

      {bannerError && (
        <div className="orca-banner-error" role="alert">
          <span>{bannerError}</span>
          <button type="button" className="orca-icon-btn" onClick={() => setBannerError('')}><X size={12} /></button>
        </div>
      )}
      {bannerInfo && (
        <div className="orca-banner-info" role="status">
          <span>{bannerInfo}</span>
          <button type="button" className="orca-icon-btn" onClick={() => setBannerInfo('')}><X size={12} /></button>
        </div>
      )}

      {viewMode === 'bakeoff' ? (
        <div className="orca-bakeoff">
          <div className="orca-bakeoff-status">
            <span className="orca-harness-pill is-active" title={activeHarness?.description}>
              <span className="orca-dot" aria-hidden="true" />
              <span>{activeHarness?.label || 'Codex App Server'}</span>
            </span>
            {budget && (
              <span
                className="orca-budget-pill"
                title={`全局并发 ${budget.activeGlobalRuns}/${budget.maxGlobalConcurrent} · 排队 ${budget.queuedRuns}`}
              >
                <Cpu size={11} aria-hidden="true" />
                <span>并发 {budget.activeProjectRuns}/{budget.maxProjectConcurrent}</span>
              </span>
            )}
          </div>
          <div className="orca-bakeoff-card">
            <div className="orca-field">
              <label htmlFor="orca-bakeoff-tier">运行层级（Dual-Engine Tier）</label>
              <select
                id="orca-bakeoff-tier"
                value={bakeoffTier}
                onChange={event => setBakeoffTier(event.target.value as 'auto' | OrcaCodingTier)}
              >
                <option value="auto">自动判定（前端原型走 Tier 1，脚本/后端走 Tier 2）</option>
                <option value="tier1-browser">Tier 1 · 浏览器零延迟沙箱预览</option>
                <option value="tier2-sandbox">Tier 2 · 隔离工作区代码与脚本执行</option>
              </select>
            </div>
            <div className="orca-inline-options">
              <label className="orca-checkbox">
                <input
                  type="checkbox"
                  checked={bakeoffMountMcp}
                  onChange={event => setBakeoffMountMcp(event.target.checked)}
                />
                <span>透传 platform_tools MCP</span>
              </label>
              <label className="orca-checkbox" style={{ opacity: 0.5, cursor: 'not-allowed' }} title="已默认关闭，仅保留零耗时的客观裁判校验">
                <input
                  type="checkbox"
                  checked={false}
                  disabled
                  readOnly
                />
                <span>对跑后自动执行 LLM 评审（已关闭）</span>
              </label>
            </div>
          </div>

          <div className="orca-bakeoff-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong>对比维度配置（方法 / 模型 / 方法 × 模型）</strong>
              <span style={{ fontSize: 11, color: 'var(--iui-muted)' }}>
                当前引擎：<strong>Codex App Server</strong>（自动按所选模型路由对应 LLM Provider）
              </span>
            </div>

            <div className="orca-dim-tabs" role="tablist" aria-label="对比维度选择">
              <button
                type="button"
                role="tab"
                aria-selected={compareDim === 'approach'}
                className={`orca-dim-tab${compareDim === 'approach' ? ' is-active' : ''}`}
                onClick={() => setCompareDim('approach')}
              >
                <span className="orca-dim-tab-title">方法 / 路线</span>
                <span className="orca-dim-tab-desc">单模型 · 多路线对比</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareDim === 'model'}
                className={`orca-dim-tab${compareDim === 'model' ? ' is-active' : ''}`}
                onClick={() => setCompareDim('model')}
              >
                <span className="orca-dim-tab-title">模型对比</span>
                <span className="orca-dim-tab-desc">同一路线 · 多模型对跑</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareDim === 'matrix'}
                className={`orca-dim-tab${compareDim === 'matrix' ? ' is-active' : ''}`}
                onClick={() => setCompareDim('matrix')}
              >
                <span className="orca-dim-tab-title">方法 × 模型</span>
                <span className="orca-dim-tab-desc">交叉矩阵 · 如 2×2=4 通道</span>
              </button>
              <button
                type="button"
                role="tab"
                disabled
                aria-disabled="true"
                className="orca-dim-tab"
                title="跨引擎对比（如 Codex 对比 Claude SDK）将在后续版本开放"
              >
                <span className="orca-dim-tab-title">引擎对比（以后）</span>
                <span className="orca-dim-tab-desc">Codex 对比 Claude SDK</span>
              </button>
            </div>

            {/* 模型配置区 */}
            <div className="orca-dim-section">
              <div className="orca-dim-section-head">
                <span>
                  {compareDim === 'approach' ? '1. 选择模型（单模型）' : `1. 勾选参与对比的模型（已选 ${selectedModels.length} 个）`}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--iui-muted)' }}>推理强度</span>
                  <select
                    aria-label="推理强度"
                    style={{ width: 'auto', padding: '3px 8px', fontSize: 11 }}
                    value={compareEffort}
                    onChange={event => setCompareEffort(event.target.value)}
                  >
                    {compareEffortOptions.map(level => (
                      <option key={level} value={level}>{level}</option>
                    ))}
                  </select>
                </div>
              </div>

              {compareDim === 'approach' ? (
                <select
                  aria-label="执行模型"
                  value={singleModel}
                  onChange={event => setSingleModel(event.target.value)}
                >
                  {selectableModels.map(option => (
                    <option key={option.model} value={option.model}>
                      {option.label}{option.provider ? ` (${option.provider})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="orca-model-chip-grid" role="group" aria-label="参与对比的模型">
                  {selectableModels.map(option => {
                    const checked = selectedModels.includes(option.model);
                    return (
                      <button
                        key={option.model}
                        type="button"
                        className={`orca-model-chip${checked ? ' is-selected' : ''}`}
                        onClick={() => toggleSelectedModel(option.model)}
                      >
                        {checked && <Check size={12} />}
                        <span>{option.label}</span>
                        {option.provider && <span className="orca-meta-chip">{option.provider}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 方法 / 路线提案与勾选区 */}
            <div className="orca-dim-section">
              <div className="orca-dim-section-head">
                <span>
                  {compareDim === 'model'
                    ? '2. 统一方法 / 路线约束（所有模型共用）'
                    : `2. 选择候选路线 / 方法（已勾选 ${checkedApproaches.length}/${approaches.length} 条${routeProposalSource === 'ai' ? ' · AI 已结合当前需求生成' : ''}）`}
                </span>
                {compareDim !== 'model' && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="orca-btn"
                      disabled={disabled || busyAction === 'propose-routes'}
                      onClick={() => { void handleProposeRoutes(); }}
                    >
                      {busyAction === 'propose-routes' ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}
                      <span>AI 生成候选路线</span>
                    </button>
                    <button
                      type="button"
                      className="orca-btn"
                      disabled={approaches.length >= 4}
                      onClick={() => setApproaches(prev => [
                        ...prev,
                        {
                          id: `r-${Date.now()}`,
                          title: `路线 ${String.fromCharCode(65 + prev.length)}：自定义探索方案`,
                          summary: '自定义实现约束与差异化方向。',
                          approach: `路线 ${String.fromCharCode(65 + prev.length)}：自定义探索方案`,
                          selected: true,
                        },
                      ])}
                    >
                      <Plus size={12} />
                      <span>添加路线</span>
                    </button>
                  </div>
                )}
              </div>

              {compareDim === 'model' ? (
                <input
                  type="text"
                  aria-label="统一方法或路线要求"
                  placeholder="可选：限定所有模型走同一方法/路线，例如“纯 Canvas 2D 物理模拟，极简瑞士风”"
                  value={singleApproach}
                  onChange={event => setSingleApproach(event.target.value)}
                />
              ) : (
                <div className="orca-route-card-list" role="group" aria-label="勾选要执行的候选路线">
                  {approaches.map((route, index) => (
                    <div
                      key={route.id}
                      className={`orca-route-card${route.selected ? ' is-selected' : ''}`}
                    >
                      <label className="orca-route-card-check" aria-label={`勾选 ${route.title}`}>
                        <input
                          type="checkbox"
                          checked={route.selected}
                          onChange={event => {
                            const checked = event.target.checked;
                            setApproaches(prev => prev.map(item => item.id === route.id ? { ...item, selected: checked } : item));
                          }}
                        />
                      </label>
                      <div className="orca-route-card-body">
                        <div className="orca-route-card-top">
                          <input
                            type="text"
                            className="orca-route-title-input"
                            aria-label={`路线 ${index + 1} 标题`}
                            placeholder="路线名称（如：纯 Canvas 2D 物理模拟）"
                            value={route.title}
                            onChange={event => {
                              const value = event.target.value;
                              setApproaches(prev => prev.map(item => item.id === route.id ? { ...item, title: value } : item));
                            }}
                          />
                          {route.recommended && <span className="orca-meta-chip is-mcp">推荐</span>}
                        </div>
                        <input
                          type="text"
                          className="orca-route-summary-input"
                          aria-label={`路线 ${index + 1} 实现策略`}
                          placeholder="描述该路线的技术选型、视觉风格或交互策略"
                          value={route.approach}
                          onChange={event => {
                            const value = event.target.value;
                            setApproaches(prev => prev.map(item => item.id === route.id ? { ...item, approach: value, summary: value } : item));
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        className="orca-btn"
                        aria-label="移除该路线"
                        disabled={approaches.length <= 1}
                        onClick={() => setApproaches(prev => prev.filter(item => item.id !== route.id))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 已选通道预览 */}
            <div className="orca-dim-section">
              <div className="orca-dim-section-head">
                <span>3. 待执行实验通道（{channelDimensionSummary} = {generatedChannels.length} 个通道）</span>
                {tooManyChannels && (
                  <span style={{ fontSize: 11, color: 'var(--iui-danger)' }}>
                    单次最多 {MAX_COMPARE_CHANNELS} 个通道，请取消部分路线或模型勾选
                  </span>
                )}
                {!tooManyChannels && generatedChannels.length === 0 && (
                  <span style={{ fontSize: 11, color: 'var(--iui-danger)' }}>
                    请至少勾选 1 条候选路线
                  </span>
                )}
              </div>
              <div className="orca-channel-preview">
                {generatedChannels.map((channel, idx) => (
                  <span key={channel.key} className="orca-channel-pill">
                    <span className="orca-channel-index">#{idx + 1}</span>
                    <span>{channel.modelLabel}</span>
                    <span style={{ color: 'var(--iui-muted)' }}>×</span>
                    <span>{channel.title}</span>
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="orca-btn is-primary"
                disabled={disabled || busyAction === 'bakeoff' || busyAction === 'propose-routes' || generatedChannels.length < 1 || tooManyChannels}
                onClick={() => { void handleLaunchBakeoff(); }}
              >
                {busyAction === 'bakeoff' ? <LoaderCircle size={14} className="spin" /> : <Play size={14} />}
                <span>开始执行（已选 {generatedChannels.length} 个通道 · {channelDimensionSummary}）</span>
              </button>
            </div>
          </div>
        </div>
      ) : !runs.length ? (
        <div className="orca-empty">
          <Code2 size={30} strokeWidth={1.6} />
          <h3>让代码灵感，先做一次隔离实验</h3>
          <p>
            在左侧对话中直接提出编码或交互原型需求（Agent 会自动通过 RunMatrix 发布到此处并运行客观裁判），或直接进入对比实验配置发起多路线 / 多模型对跑。
          </p>
          <div className="orca-empty-actions">
            <button type="button" className="orca-btn is-primary" onClick={() => setViewMode('bakeoff')}>
              <Sparkles size={13} />
              <span>配置对比实验（路线 / 模型）</span>
            </button>
            <button
              type="button"
              className="orca-btn"
              onClick={() => onDraft('请用 HTML/CSS/JS 构建一个可交互的粒子物理沙盘原型，并发布到 Code Lab 预览与客观裁判校验。')}
            >
              <Code2 size={13} />
              <span>填入示例编码提示词</span>
            </button>
          </div>
        </div>
      ) : viewMode === 'compare' ? (
        <div className="orca-compare-body">
          <div className="orca-compare-nav" role="region" aria-label="选择参与并排对比的运行结果（最多 4 路）">
            <nav className="orca-compare-nav-list" aria-label="对比方案筛选">
              <button
                type="button"
                className="orca-compare-pill"
                aria-pressed={allDefaultCompared}
                title={`选中最近 ${defaultCompareIds.length} 路进行对比`}
                onClick={() => setCompareIds(defaultCompareIds)}
              >
                <span>全部对比</span>
              </button>
              {runs.map(run => {
                const checked = effectiveCompareIds.includes(run.runId);
                const onlyOneLeft = checked && effectiveCompareIds.length <= 1;
                const tooltip = [
                  run.title,
                  run.model,
                  run.judge ? `质检 ${run.judge.score}` : '',
                  onlyOneLeft ? '至少保留 1 路对比' : '',
                ].filter(Boolean).join(' · ');
                return (
                  <button
                    key={run.runId}
                    type="button"
                    className={`orca-compare-pill${checked ? ' is-selected' : ''}`}
                    aria-pressed={checked}
                    title={tooltip}
                    onClick={() => toggleCompareRun(run.runId)}
                  >
                    {checked ? <Check size={13} aria-hidden="true" /> : <GitBranch size={13} aria-hidden="true" />}
                    <span className="orca-compare-pill-title">{run.title}</span>
                    {run.judge && <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}</span>}
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="orca-compare-grid" data-count={effectiveCompareIds.length}>
            {effectiveCompareIds.map(id => {
              const run = runs.find(item => item.runId === id);
              if (!run) return null;
              return (
                <article key={run.runId} className={`orca-compare-card${run.adopted ? ' is-adopted' : ''}`}>
                  <header className="orca-compare-card-head">
                    <div className="orca-compare-card-title">
                      <strong title={run.title}>{run.title}</strong>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        {run.adopted && <span className="orca-adopted-tag"><Check size={11} /> 已采纳</span>}
                        {run.status === 'running' ? (
                          <span className="orca-score-badge is-warn"><LoaderCircle size={11} className="spin" /> 运行中</span>
                        ) : run.judge ? (
                          <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}/100</span>
                        ) : null}
                        {run.llmReview && (
                          <span className={`orca-score-badge is-${run.llmReview.status}`}>LLM {run.llmReview.score}</span>
                        )}
                      </div>
                    </div>
                    <div className="orca-compare-meta">
                      <span>{run.harness}</span>
                      <span>·</span>
                      <code>{run.model}</code>
                      {run.mcpMounted && <span className="orca-meta-chip is-mcp">MCP</span>}
                      {run.durationMs ? <><span>·</span><span>{formatDuration(run.durationMs)}</span></> : null}
                    </div>
                    {run.approach && (
                      <p className="orca-compare-approach" title={run.approach}>{run.approach}</p>
                    )}
                  </header>
                  <div className="orca-compare-frame-wrap">
                    <OrcaLiveFrame artifact={run} reloadKey={reloadKey} />
                    <button
                      type="button"
                      className="orca-compare-fullscreen-btn"
                      title={`全屏预览 · ${run.title}`}
                      aria-label={`全屏预览 · ${run.title}`}
                      onClick={() => setFullscreenCompareRunId(run.runId)}
                    >
                      <Maximize2 size={13} aria-hidden="true" />
                      <span>全屏</span>
                    </button>
                  </div>
                  <footer className="orca-compare-card-foot">
                    <span style={{ fontSize: 11, color: 'var(--iui-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {run.llmReview?.summary || run.judge?.summary || (run.status === 'running' ? '正在执行并等待客观裁判…' : '等待裁判校验')}
                    </span>
                  </footer>
                </article>
              );
            })}
          </div>
          {(() => {
            const fullscreenRun = fullscreenCompareRunId ? runs.find(item => item.runId === fullscreenCompareRunId) : undefined;
            if (!fullscreenRun) return null;
            return (
              <div className="orca-compare-fullscreen-overlay" role="dialog" aria-modal="true" aria-label={`全屏预览：${fullscreenRun.title}`}>
                <header className="orca-compare-fullscreen-bar">
                  <button
                    type="button"
                    className="orca-compare-back-btn"
                    onClick={() => setFullscreenCompareRunId(null)}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>返回对比</span>
                  </button>
                  <div className="orca-compare-fullscreen-title">
                    <strong title={fullscreenRun.title}>{fullscreenRun.title}</strong>
                    <code>{fullscreenRun.model}</code>
                  </div>
                  <span className="orca-compare-fullscreen-hint">Esc 返回</span>
                </header>
                <div className="orca-compare-fullscreen-stage">
                  <OrcaLiveFrame artifact={fullscreenRun} reloadKey={reloadKey} />
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="orca-single-body">
          {selectedRun && (
            <>
              {hasJudgeIssue && (
                <div className="orca-issue-strip" role="status">
                  <div className="orca-issue-strip-text">
                    <ShieldAlert size={13} aria-hidden="true" />
                    <span>{selectedRun.judge?.summary || selectedRun.llmReview?.summary || '检测到运行或校验问题'}</span>
                  </div>
                  <div className="orca-issue-strip-actions">
                    <button type="button" className="orca-text-btn" onClick={() => setJudgeOpen(true)}>查看详情</button>
                    <button
                      type="button"
                      className="orca-btn is-danger"
                      disabled={disabled}
                      onClick={() => handleSendFixToAgent(selectedRun)}
                    >
                      <Wrench size={12} />
                      <span>发回 Agent 修复</span>
                    </button>
                  </div>
                </div>
              )}

              <div className={`orca-stage is-${stageMode}`}>
                {stageMode !== 'code' && (
                  <div className="orca-preview-pane">
                    <OrcaLiveFrame artifact={selectedRun} reloadKey={reloadKey} />
                  </div>
                )}
                {stageMode !== 'preview' && (
                  <div className="orca-code-pane">
                    <div className="orca-file-tabs" role="tablist" aria-label="产物源码文件">
                      {(selectedRun.files.length ? selectedRun.files : [{ path: selectedRun.entryPath || 'index.html', language: 'html', content: selectedRun.html || '' }]).map(file => (
                        <button
                          key={file.path}
                          type="button"
                          role="tab"
                          aria-selected={selectedFilePath === file.path}
                          className={`orca-file-tab${selectedFilePath === file.path ? ' is-active' : ''}`}
                          onClick={() => setSelectedFilePath(file.path)}
                        >
                          {file.path}
                        </button>
                      ))}
                    </div>
                    <pre className="orca-code-pre"><code>{activeCodeContent}</code></pre>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
