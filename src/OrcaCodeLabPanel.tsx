import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Eye,
  GitCompare,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AGENT_HARNESS_IDS,
  AGENT_HARNESS_LABELS,
  type AgentHarnessId,
  type OrcaAgentState,
  type OrcaCodingArtifact,
  type OrcaCodingTier,
  type OrcaHarnessDescriptor,
} from '../shared/orca';
import { AGENT_MODELS } from '../shared/agent-models';
import { api } from './api';
import './orca-code-lab.css';

interface OrcaOverviewResponse {
  activeHarness: AgentHarnessId;
  harnesses: OrcaHarnessDescriptor[];
  codingRuns: OrcaCodingArtifact[];
  activeCompareRunIds: string[];
  lastBakeoffId?: string;
}

interface ModelOption {
  model: string;
  label: string;
  provider?: string;
  supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
}

interface BakeoffContenderDraft {
  id: string;
  harness: AgentHarnessId;
  model: string;
  effort: string;
  approach: string;
}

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
    const raw = artifact.html || artifact.files.find(file => file.path === artifact.entryPath)?.content || artifact.files.find(file => file.path.endsWith('.html'))?.content || '';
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
  orca,
  modelOptions,
  currentModel,
  currentEffort,
  disabled = false,
  active,
  onOrcaChange,
  onDraft,
  onSendPrompt,
}: {
  projectId: string;
  orca?: OrcaAgentState;
  modelOptions: ModelOption[];
  currentModel: string;
  currentEffort: string;
  disabled?: boolean;
  active: boolean;
  onOrcaChange?: (next: OrcaAgentState) => void;
  onDraft: (text: string) => void;
  onSendPrompt: (text: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'single' | 'compare' | 'bakeoff'>('single');
  const [stageMode, setStageMode] = useState<'preview' | 'split' | 'code'>('split');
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
  const [localRuns, setLocalRuns] = useState<OrcaCodingArtifact[]>(() => orca?.codingRuns || []);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [compareIds, setCompareIds] = useState<string[]>(() => orca?.activeCompareRunIds || []);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyAction, setBusyAction] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [bannerInfo, setBannerInfo] = useState('');
  const [copied, setCopied] = useState(false);

  // Sync from live SSE agent.orca state
  useEffect(() => {
    if (!orca) return;
    setLocalRuns(orca.codingRuns || []);
    if (orca.activeCompareRunIds?.length) {
      setCompareIds(current => current.length ? current : orca.activeCompareRunIds!.slice(0, 3));
    }
  }, [orca]);

  const runs = localRuns;

  // Fetch Orca overview when tab activates
  const refreshOverview = useCallback(async () => {
    try {
      const overview = await api<OrcaOverviewResponse>(`/api/projects/${projectId}/agent/orca`);
      setHarnesses(overview.harnesses);
      setLocalRuns(overview.codingRuns || []);
      onOrcaChange?.({
        activeHarness: overview.activeHarness,
        codingRuns: overview.codingRuns || [],
        activeCompareRunIds: overview.activeCompareRunIds,
        lastBakeoffId: overview.lastBakeoffId,
      });
    } catch {
      /* SSE keeps state synchronized even if overview fetch fails transiently. */
    }
  }, [projectId, onOrcaChange]);

  useEffect(() => {
    if (active) void refreshOverview();
  }, [active, refreshOverview]);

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

  // Keep compareIds valid (up to 3)
  const effectiveCompareIds = useMemo(() => {
    const valid = compareIds.filter(id => runs.some(run => run.runId === id));
    if (valid.length >= 2) return valid.slice(0, 3);
    if (runs.length >= 2) return runs.slice(-2).map(run => run.runId);
    return runs.map(run => run.runId);
  }, [compareIds, runs]);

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
      });
      return next;
    });
  }, [onOrcaChange, orca?.activeHarness, orca?.activeCompareRunIds, orca?.lastBakeoffId]);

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

  // Bake-off form state
  const selectableModels = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of modelOptions) map.set(option.model, option.label || option.model);
    for (const builtin of AGENT_MODELS) {
      if (!map.has(builtin.id)) map.set(builtin.id, builtin.label);
    }
    return Array.from(map.entries()).map(([model, label]) => ({ model, label }));
  }, [modelOptions]);

  const [bakeoffPrompt, setBakeoffPrompt] = useState('');
  const [bakeoffTitle, setBakeoffTitle] = useState('');
  const [bakeoffTier, setBakeoffTier] = useState<'auto' | OrcaCodingTier>('auto');
  const [contenders, setContenders] = useState<BakeoffContenderDraft[]>(() => {
    const secondModel = AGENT_MODELS.find(m => m.id !== currentModel)?.id || currentModel;
    return [
      { id: 'c1', harness: 'codex', model: currentModel, effort: currentEffort, approach: '路线 A：极简高交互原理解构' },
      { id: 'c2', harness: 'codex', model: secondModel, effort: currentEffort, approach: '路线 B：视觉表现力与动效优先' },
    ];
  });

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
    const diagnostic = [...failedChecks, ...runtimeErrs].join('\n') || '请优化交互细节与视觉质感。';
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
    if (!bakeoffPrompt.trim() || contenders.length < 1) return;
    setBusyAction('bakeoff');
    setBannerError('');
    setBannerInfo('');
    try {
      const response = await api<{ bakeoffId: string; runs: OrcaCodingArtifact[] }>(`/api/projects/${projectId}/agent/orca/bakeoff`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: bakeoffPrompt.trim(),
          title: bakeoffTitle.trim() || undefined,
          tier: bakeoffTier === 'auto' ? undefined : bakeoffTier,
          contenders: contenders.map(item => ({
            harness: item.harness,
            model: item.model,
            effort: item.effort || undefined,
            approach: item.approach.trim() || undefined,
          })),
        }),
      });
      const newRunIds = response.runs.map(run => run.runId);
      setLocalRuns(prev => {
        const existing = new Set(prev.map(item => item.runId));
        return [...prev, ...response.runs.filter(run => !existing.has(run.runId))];
      });
      setCompareIds(newRunIds.slice(0, 3));
      setViewMode(newRunIds.length >= 2 ? 'compare' : 'single');
      if (newRunIds[0]) setSelectedRunId(newRunIds[0]);
      setBannerInfo(`已通过 Orca 并行启动 ${response.runs.length} 路隔离编码实验，结果将实时回流。`);
    } catch (failure) {
      setBannerError(failure instanceof Error ? failure.message : '启动多模型对比实验失败');
    } finally {
      setBusyAction('');
    }
  };

  const toggleCompareRun = (runId: string) => {
    setCompareIds(prev => {
      if (prev.includes(runId)) return prev.filter(id => id !== runId);
      if (prev.length >= 3) return [...prev.slice(1), runId];
      return [...prev, runId];
    });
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

  return (
    <section className="orca-lab" aria-label="Orca Code Lab 编码实验台">
      <header className="orca-header">
        <div className="orca-header-left">
          <span className="orca-brand">
            <Code2 size={15} aria-hidden="true" />
            <span>Orca Code Lab</span>
          </span>
          <div className="orca-harness-strip" aria-label="执行引擎状态">
            {harnesses.map(harness => (
              <span
                key={harness.id}
                className={`orca-harness-pill${harness.available ? ' is-active' : ''}`}
                title={harness.description}
              >
                <span className="orca-dot" aria-hidden="true" />
                <span>{harness.label}</span>
                {!harness.available && <span>(预留)</span>}
              </span>
            ))}
          </div>
        </div>
        <div className="orca-mode-tabs" role="tablist" aria-label="Code Lab 视图模式">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'single'}
            className={viewMode === 'single' ? 'is-active' : ''}
            onClick={() => setViewMode('single')}
          >
            <Eye size={13} aria-hidden="true" />
            <span>预览与检验{runs.length ? ` (${runs.length})` : ''}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'compare'}
            className={viewMode === 'compare' ? 'is-active' : ''}
            onClick={() => setViewMode('compare')}
          >
            <GitCompare size={13} aria-hidden="true" />
            <span>并排对比</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'bakeoff'}
            className={viewMode === 'bakeoff' ? 'is-active' : ''}
            onClick={() => setViewMode('bakeoff')}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>多模型实验</span>
          </button>
        </div>
      </header>

      {bannerError && (
        <div className="orca-banner-error" role="alert">
          <span>{bannerError}</span>
          <button type="button" className="orca-btn" onClick={() => setBannerError('')}><X size={12} /></button>
        </div>
      )}
      {bannerInfo && (
        <div className="orca-banner-info" role="status">
          <span>{bannerInfo}</span>
          <button type="button" className="orca-btn" onClick={() => setBannerInfo('')}><X size={12} /></button>
        </div>
      )}

      {viewMode === 'bakeoff' ? (
        <div className="orca-bakeoff">
          <div className="orca-bakeoff-card">
            <div className="orca-field">
              <label htmlFor="orca-bakeoff-title">实验标题（可选）</label>
              <input
                id="orca-bakeoff-title"
                type="text"
                placeholder="例如：交互式太阳系轨道模拟器 / 产品着陆页对比"
                value={bakeoffTitle}
                onChange={event => setBakeoffTitle(event.target.value)}
              />
            </div>
            <div className="orca-field">
              <label htmlFor="orca-bakeoff-prompt">编码实验任务描述</label>
              <textarea
                id="orca-bakeoff-prompt"
                placeholder="描述你想让多个模型 / 方案路线并行实现的交互应用、组件或可视化原型…"
                value={bakeoffPrompt}
                onChange={event => setBakeoffPrompt(event.target.value)}
              />
            </div>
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
          </div>

          <div className="orca-bakeoff-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <strong>2D 对照实验矩阵（Approach × Model / Harness）</strong>
              <button
                type="button"
                className="orca-btn"
                disabled={contenders.length >= 4}
                onClick={() => setContenders(prev => [
                  ...prev,
                  {
                    id: `c-${Date.now()}`,
                    harness: 'codex',
                    model: currentModel,
                    effort: currentEffort,
                    approach: `路线 ${String.fromCharCode(65 + prev.length)}：差异化探索方案`,
                  },
                ])}
              >
                <Plus size={13} />
                <span>添加对照路线 ({contenders.length}/4)</span>
              </button>
            </div>
            {contenders.map((contender, index) => (
              <div key={contender.id} className="orca-contender-row">
                <select
                  aria-label={`路线 ${index + 1} Harness`}
                  value={contender.harness}
                  onChange={event => {
                    const nextHarness = event.target.value as AgentHarnessId;
                    setContenders(prev => prev.map(item => item.id === contender.id ? { ...item, harness: nextHarness } : item));
                  }}
                >
                  {AGENT_HARNESS_IDS.map(harnessId => {
                    const descriptor = harnesses.find(h => h.id === harnessId);
                    const available = descriptor ? descriptor.available : harnessId === 'codex';
                    return (
                      <option key={harnessId} value={harnessId} disabled={!available}>
                        {AGENT_HARNESS_LABELS[harnessId]}{available ? '' : ' (预留)'}
                      </option>
                    );
                  })}
                </select>
                <select
                  aria-label={`路线 ${index + 1} 模型`}
                  value={contender.model}
                  onChange={event => {
                    const nextModel = event.target.value;
                    setContenders(prev => prev.map(item => item.id === contender.id ? { ...item, model: nextModel } : item));
                  }}
                >
                  {selectableModels.map(option => (
                    <option key={option.model} value={option.model}>{option.label}</option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label={`路线 ${index + 1} 风格或实现思路`}
                  placeholder="方案思路标签（如：极简瑞士风 / 动效优先）"
                  value={contender.approach}
                  onChange={event => {
                    const nextApproach = event.target.value;
                    setContenders(prev => prev.map(item => item.id === contender.id ? { ...item, approach: nextApproach } : item));
                  }}
                />
                <button
                  type="button"
                  className="orca-btn"
                  aria-label="移除该对照路线"
                  disabled={contenders.length <= 1}
                  onClick={() => setContenders(prev => prev.filter(item => item.id !== contender.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="orca-btn is-primary"
                disabled={disabled || busyAction === 'bakeoff' || !bakeoffPrompt.trim()}
                onClick={() => { void handleLaunchBakeoff(); }}
              >
                {busyAction === 'bakeoff' ? <LoaderCircle size={14} className="spin" /> : <Play size={14} />}
                <span>启动 {contenders.length} 路隔离并行编码实验</span>
              </button>
            </div>
          </div>
        </div>
      ) : !runs.length ? (
        <div className="orca-empty">
          <Code2 size={30} strokeWidth={1.6} />
          <h3>让代码灵感，先做一次隔离实验</h3>
          <p>
            在左侧对话中直接提出编码或交互原型需求（Agent 会自动通过 Orca 发布到此处并运行客观裁判），或直接发起多模型并排对照实验。
          </p>
          <div className="orca-empty-actions">
            <button type="button" className="orca-btn is-primary" onClick={() => setViewMode('bakeoff')}>
              <Sparkles size={13} />
              <span>发起多模型对比实验</span>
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
          <div className="orca-run-strip" aria-label="选择参与并排对比的运行结果（最多 3 个）">
            <span style={{ fontSize: 12, color: 'var(--iui-muted)', whiteSpace: 'nowrap' }}>选择对比项（2–3 路）：</span>
            {runs.map(run => {
              const checked = effectiveCompareIds.includes(run.runId);
              return (
                <button
                  key={run.runId}
                  type="button"
                  className={`orca-run-pill${checked ? ' is-selected' : ''}`}
                  onClick={() => toggleCompareRun(run.runId)}
                >
                  {checked && <Check size={12} />}
                  <span>{run.title}</span>
                  <span className="orca-run-pill-model">{run.model}</span>
                  {run.judge && <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}</span>}
                </button>
              );
            })}
          </div>
          <div className="orca-compare-grid">
            {effectiveCompareIds.map(id => {
              const run = runs.find(item => item.runId === id);
              if (!run) return null;
              return (
                <article key={run.runId} className={`orca-compare-card${run.adopted ? ' is-adopted' : ''}`}>
                  <header className="orca-compare-card-head">
                    <div className="orca-compare-card-title">
                      <strong title={run.title}>{run.title}</strong>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {run.adopted && <span className="orca-adopted-tag"><Check size={11} /> 已采纳</span>}
                        {run.status === 'running' ? (
                          <span className="orca-score-badge is-warn"><LoaderCircle size={11} className="spin" /> 运行中</span>
                        ) : run.judge ? (
                          <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}/100</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="orca-compare-meta">
                      <span>{run.harness}</span>
                      <span>·</span>
                      <code>{run.model}</code>
                      {run.approach && <><span>·</span><span>{run.approach}</span></>}
                      {run.durationMs ? <><span>·</span><span>{formatDuration(run.durationMs)}</span></> : null}
                    </div>
                  </header>
                  <div className="orca-compare-frame-wrap">
                    <OrcaLiveFrame artifact={run} reloadKey={reloadKey} />
                  </div>
                  <footer className="orca-compare-card-foot">
                    <span style={{ fontSize: 11, color: 'var(--iui-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {run.judge?.summary || (run.status === 'running' ? '正在执行并等待客观裁判…' : '等待裁判校验')}
                    </span>
                    <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="orca-btn"
                        onClick={() => { setSelectedRunId(run.runId); setViewMode('single'); }}
                      >
                        详情
                      </button>
                      <button
                        type="button"
                        className="orca-btn is-primary"
                        disabled={disabled || run.status === 'running' || busyAction === `adopt:${run.runId}`}
                        onClick={() => { void handleAdopt(run); }}
                      >
                        {run.adopted ? '已采纳' : '采纳胜出'}
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="orca-single-body">
          <div className="orca-run-strip" role="tablist" aria-label="编码实验运行列表">
            {runs.map(run => (
              <button
                key={run.runId}
                type="button"
                role="tab"
                aria-selected={selectedRun?.runId === run.runId}
                className={`orca-run-pill${selectedRun?.runId === run.runId ? ' is-selected' : ''}`}
                onClick={() => setSelectedRunId(run.runId)}
              >
                {run.status === 'running' && <LoaderCircle size={12} className="spin" />}
                <span>{run.title}</span>
                <span className="orca-run-pill-model">{run.model}</span>
                {run.judge && <span className={`orca-score-badge is-${run.judge.status}`}>{run.judge.score}</span>}
                {run.adopted && <span className="orca-adopted-tag"><Check size={10} /> 采纳</span>}
              </button>
            ))}
          </div>

          {selectedRun && (
            <>
              <div className="orca-toolbar">
                <div className="orca-toolbar-group">
                  <button
                    type="button"
                    className={`orca-btn${stageMode === 'preview' ? ' is-active' : ''}`}
                    onClick={() => setStageMode('preview')}
                  >
                    <Eye size={13} />
                    <span>预览</span>
                  </button>
                  <button
                    type="button"
                    className={`orca-btn${stageMode === 'split' ? ' is-active' : ''}`}
                    onClick={() => setStageMode('split')}
                  >
                    <Columns2 size={13} />
                    <span>分栏</span>
                  </button>
                  <button
                    type="button"
                    className={`orca-btn${stageMode === 'code' ? ' is-active' : ''}`}
                    onClick={() => setStageMode('code')}
                  >
                    <Code2 size={13} />
                    <span>源码 ({selectedRun.files.length || 1})</span>
                  </button>
                  <button
                    type="button"
                    className="orca-btn"
                    title="重新加载预览沙箱"
                    onClick={() => setReloadKey(key => key + 1)}
                  >
                    <RefreshCw size={13} />
                  </button>
                  <button
                    type="button"
                    className="orca-btn"
                    title="复制当前文件源码"
                    onClick={() => { void handleCopyCode(); }}
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copied ? '已复制' : '复制'}</span>
                  </button>
                </div>

                <div className="orca-toolbar-group">
                  <button
                    type="button"
                    className="orca-btn"
                    disabled={disabled || busyAction === `judge:${selectedRun.runId}`}
                    onClick={() => { void handleRerunJudge(selectedRun); }}
                  >
                    {busyAction === `judge:${selectedRun.runId}` ? <LoaderCircle size={13} className="spin" /> : <ShieldCheck size={13} />}
                    <span>重跑裁判</span>
                  </button>
                  {selectedRun.judge && selectedRun.judge.status !== 'pass' && (
                    <button
                      type="button"
                      className="orca-btn is-danger"
                      disabled={disabled}
                      onClick={() => handleSendFixToAgent(selectedRun)}
                    >
                      <Wrench size={13} />
                      <span>发回 Agent 修复</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="orca-btn is-primary"
                    disabled={disabled || selectedRun.status === 'running' || busyAction === `adopt:${selectedRun.runId}`}
                    onClick={() => { void handleAdopt(selectedRun); }}
                  >
                    {busyAction === `adopt:${selectedRun.runId}` ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />}
                    <span>{selectedRun.adopted ? '已采纳为主方案' : '采纳此方案'}</span>
                  </button>
                </div>
              </div>

              {selectedRun.judge && (
                <div className="orca-judge-bar" aria-label="Objective Judge 客观裁判报告">
                  <div className="orca-judge-summary-row">
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span className={`orca-score-badge is-${selectedRun.judge.status}`}>
                        Objective Judge · {selectedRun.judge.score}/100 ({selectedRun.judge.status.toUpperCase()})
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--iui-muted)' }}>{selectedRun.judge.summary}</span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--iui-muted)', fontFamily: 'var(--iui-mono)' }}>
                      {selectedRun.harness} / {selectedRun.model}
                      {selectedRun.workspaceRelPath ? ` · ${selectedRun.workspaceRelPath}` : ''}
                    </span>
                  </div>
                  <div className="orca-judge-checks">
                    {selectedRun.judge.checks.map(check => (
                      <span
                        key={`${check.kind}:${check.name}`}
                        className={`orca-judge-check is-${check.status}`}
                        title={check.details || check.summary}
                      >
                        <strong>{check.name}</strong>
                        <span>· {check.summary}</span>
                      </span>
                    ))}
                  </div>
                  {judgeDetailsText && <div className="orca-judge-details">{judgeDetailsText}</div>}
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
