import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Clock,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  LayoutGrid,
  Maximize2,
  RefreshCw,
  Rows3,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ProjectLangfuseSnapshot,
  TrajectoryEntry,
  TrajectoryRole,
  VideoSkillItem,
} from '../shared/langfuse';
import {
  computeCacheHitRate,
  estimateTokenCostUsd,
  formatCacheHitRate,
  formatCompactTokens,
  formatUsd,
} from '../shared/token-usage';
import { api } from './api';
import './langfuse.css';

type TimelineMode = 'duration' | 'turns' | 'calls';
type InspectorTab = 'summary' | 'preview' | 'raw' | 'source';

const ROLE_LABELS: Record<TrajectoryRole, string> = {
  system: 'SYSTEM',
  context: 'CONTEXT',
  user: 'USER',
  assistant: 'ASSISTANT',
  tool: 'TOOL',
};

function formatDuration(ms?: number) {
  if (ms === undefined || !Number.isFinite(ms)) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

function statusLabel(status: string) {
  if (status === 'running') return 'Running';
  if (status === 'failed') return 'Failed';
  if (status === 'interrupted') return 'Interrupted';
  return 'Completed';
}

function statusClass(status: string) {
  if (status === 'running') return 'is-run';
  if (status === 'failed') return 'is-err';
  if (status === 'interrupted') return 'is-warn';
  return 'is-ok';
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const target = q.toLowerCase();
  const idx = lower.indexOf(target);
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="tj-mark">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function formatJsonSafe(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value ?? '');
  }
}

function TrajectoryInspector({
  entry,
  externalUrl,
  onClose,
}: {
  entry: TrajectoryEntry;
  externalUrl?: string;
  onClose: () => void;
}) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('summary');
  const [copied, setCopied] = useState(false);

  const rawPayload = useMemo(
    () =>
      formatJsonSafe(
        entry.raw ?? {
          id: entry.id,
          turnIndex: entry.turnIndex,
          role: entry.role,
          source: entry.source,
          status: entry.status,
          durationMs: entry.durationMs,
          toolName: entry.toolName,
          skillId: entry.skillId,
          model: entry.model,
          input: entry.input,
          output: entry.output,
          error: entry.error,
        },
      ),
    [entry],
  );

  const copyRaw = () => {
    void navigator.clipboard?.writeText(rawPayload).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const kindTag =
    entry.role === 'tool'
      ? 'Tool Call'
      : entry.role === 'system'
        ? 'System'
        : 'Message';

  return (
    <aside className="tj-inspector" aria-label="轨迹节点详情检查器">
      <header className="tj-inspector-head">
        <div className="tj-inspector-title">
          <span className={`tj-role-badge is-${entry.role}`}>{ROLE_LABELS[entry.role]}</span>
          <span className="tj-inspector-meta">
            {entry.turnIndex > 0 ? `Turn ${entry.turnIndex}` : 'Session'} · {kindTag}
          </span>
        </div>
        <button type="button" className="tj-icon-close" aria-label="关闭详情" onClick={onClose}>
          <X size={14} />
        </button>
      </header>

      <nav className="tj-inspector-tabs" role="tablist" aria-label="详情视图">
        {(['summary', 'preview', 'raw', 'source'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={inspectorTab === t}
            className={inspectorTab === t ? 'is-active' : ''}
            onClick={() => setInspectorTab(t)}
          >
            {t === 'summary' ? 'Summary' : t === 'preview' ? 'Preview' : t === 'raw' ? 'Raw' : 'Source'}
          </button>
        ))}
      </nav>

      <div className="tj-inspector-body">
        {inspectorTab === 'summary' && (
          <div className="tj-inspector-section">
            <dl className="tj-kv-list">
              <div>
                <dt>Source</dt>
                <dd>{entry.source}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={`lf-pill ${statusClass(entry.status)}`}>{statusLabel(entry.status)}</span>
                </dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(entry.durationMs)}</dd>
              </div>
              {entry.model && (
                <div>
                  <dt>Model</dt>
                  <dd>{entry.model}</dd>
                </div>
              )}
              {entry.toolName && (
                <div>
                  <dt>Tool</dt>
                  <dd>{entry.toolName}</dd>
                </div>
              )}
              {entry.skillId && (
                <div>
                  <dt>Skill</dt>
                  <dd>{entry.skillTitle ? `${entry.skillTitle} (${entry.skillId})` : entry.skillId}</dd>
                </div>
              )}
            </dl>

            {(entry.skillId || entry.toolName || entry.model || entry.qc) && (
              <div className="lf-step-badges">
                {entry.skillId && <span className="lf-chip is-skill"><Sparkles size={10} />{entry.skillId}</span>}
                {entry.toolName && <span className="lf-chip is-tool"><Wrench size={10} />{entry.toolName}</span>}
                {entry.model && <span className="lf-chip is-model"><Cpu size={10} />{entry.model}</span>}
                {entry.qc && (
                  <span className="lf-chip">
                    <ShieldCheck size={10} />
                    {entry.qc.verdict.toUpperCase()}
                    {entry.qc.score !== undefined ? ` · ${entry.qc.score}` : ''}
                  </span>
                )}
              </div>
            )}

            <div className="tj-preview-block">
              <div className="tj-block-label">Preview</div>
              <p className="tj-preview-text">{entry.preview || entry.title}</p>
            </div>

            {entry.mediaUrl && (
              <div className="tj-preview-block">
                <div className="tj-block-label">Artifact</div>
                {entry.mediaType === 'video' ? (
                  <video src={entry.mediaUrl} controls preload="metadata" className="tj-media-preview" />
                ) : (
                  <img src={entry.mediaUrl} alt={entry.title} className="tj-media-preview" />
                )}
              </div>
            )}

            {entry.error && (
              <div className="tj-preview-block">
                <div className="tj-block-label">Error</div>
                <pre className="lf-detail-pre" style={{ color: '#f87171' }}>{entry.error}</pre>
              </div>
            )}
          </div>
        )}

        {inspectorTab === 'preview' && (
          <div className="tj-inspector-section">
            <div className="tj-preview-block">
              <div className="tj-block-label">{entry.role === 'tool' ? 'Tool Input' : 'Content'}</div>
              <pre className="lf-detail-pre">
                {entry.preview || (entry.input !== undefined ? (typeof entry.input === 'string' ? entry.input : formatJsonSafe(entry.input)) : entry.title)}
              </pre>
            </div>
            {entry.output !== undefined && (
              <div className="tj-preview-block">
                <div className="tj-block-label">Output</div>
                <pre className="lf-detail-pre">
                  {typeof entry.output === 'string' ? entry.output : formatJsonSafe(entry.output)}
                </pre>
              </div>
            )}
            {!!entry.references?.length && (
              <div className="tj-preview-block">
                <div className="tj-block-label">References ({entry.references.length})</div>
                <div className="lf-ref-grid">
                  {entry.references.map((ref) => (
                    <div key={`${ref.id}:${ref.role || ''}`} className="lf-ref-thumb">
                      {ref.url && <img src={ref.url} alt={ref.name || ref.id} loading="lazy" />}
                      <span title={ref.name || ref.id}>{ref.role ? `[${ref.role}] ` : ''}{ref.name || ref.id}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {entry.mediaUrl && (
              <div className="tj-preview-block">
                <div className="tj-block-label">Generated Media</div>
                {entry.mediaType === 'video' ? (
                  <video src={entry.mediaUrl} controls preload="metadata" className="tj-media-preview" />
                ) : (
                  <img src={entry.mediaUrl} alt={entry.title} className="tj-media-preview" />
                )}
              </div>
            )}
          </div>
        )}

        {inspectorTab === 'raw' && (
          <div className="tj-inspector-section">
            <div className="tj-raw-toolbar">
              <span className="tj-block-label">Raw JSON</span>
              <button type="button" className="lf-icon-btn" onClick={copyRaw}>
                {copied ? <Check size={11} /> : <Copy size={11} />}
                <span>{copied ? '已复制' : '复制'}</span>
              </button>
            </div>
            <pre className="lf-detail-pre tj-raw-pre">{rawPayload}</pre>
          </div>
        )}

        {inspectorTab === 'source' && (
          <div className="tj-inspector-section">
            <dl className="tj-kv-list">
              <div>
                <dt>Origin</dt>
                <dd>{entry.source}</dd>
              </div>
              <div>
                <dt>Entry ID</dt>
                <dd className="tj-mono">{entry.id}</dd>
              </div>
              <div>
                <dt>Track</dt>
                <dd>{entry.track}</dd>
              </div>
              <div>
                <dt>Started</dt>
                <dd className="tj-mono">{new Date(entry.startedAt).toLocaleString()}</dd>
              </div>
              {entry.endedAt && (
                <div>
                  <dt>Ended</dt>
                  <dd className="tj-mono">{new Date(entry.endedAt).toLocaleString()}</dd>
                </div>
              )}
              {externalUrl && (
                <div>
                  <dt>Langfuse</dt>
                  <dd>
                    <a href={externalUrl} target="_blank" rel="noreferrer" className="tj-ext-link">
                      查看外部 Trace <ExternalLink size={11} />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>
    </aside>
  );
}

export default function LangfuseUserPanel({
  projectId,
  agentRunning,
  onOpenDevConsole,
  inline = false,
}: {
  projectId: string;
  agentRunning?: boolean;
  onOpenDevConsole: () => void;
  inline?: boolean;
}) {
  const [snapshot, setSnapshot] = useState<ProjectLangfuseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'trajectory' | 'tokens' | 'skills'>('trajectory');
  const [timelineMode, setTimelineMode] = useState<TimelineMode>('turns');
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState<string>('');
  const [collapsedTurns, setCollapsedTurns] = useState<Record<number, boolean>>({});
  const [busySkillId, setBusySkillId] = useState<string>('');
  const [editingSkillId, setEditingSkillId] = useState<string>('');
  const [skillDraft, setSkillDraft] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!projectId) return;
    if (silent && inFlightRef.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const data = await api<ProjectLangfuseSnapshot>(`/api/projects/${projectId}/langfuse`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setSnapshot(data);
      setError('');
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : '加载 Trajectory 轨迹数据失败');
    } finally {
      if (abortRef.current === controller) {
        inFlightRef.current = false;
        abortRef.current = null;
      }
      if (!silent && !controller.signal.aborted) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setSelectedEntryId('');
    setCollapsedTurns({});
    void load(false);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      inFlightRef.current = false;
    };
  }, [load]);

  useEffect(() => {
    if (!agentRunning && !expanded) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, agentRunning ? 3000 : 8000);
    return () => window.clearInterval(timer);
  }, [agentRunning, expanded, load]);

  const trajectory = snapshot?.trajectory;
  const allEntries = trajectory?.entries || [];

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter((entry) => {
      const haystack = `${entry.role} ${entry.title} ${entry.preview || ''} ${entry.source} ${entry.toolName || ''} ${entry.skillId || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allEntries, searchQuery]);

  const selectedEntry = useMemo(
    () => allEntries.find((entry) => entry.id === selectedEntryId),
    [allEntries, selectedEntryId],
  );

  const systemEntries = useMemo(
    () => filteredEntries.filter((entry) => entry.turnIndex === 0),
    [filteredEntries],
  );

  const turnGroups = useMemo(() => {
    const map = new Map<number, TrajectoryEntry[]>();
    for (const entry of filteredEntries) {
      if (entry.turnIndex <= 0) continue;
      const list = map.get(entry.turnIndex) || [];
      list.push(entry);
      map.set(entry.turnIndex, list);
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([turnIndex, entries]) => {
        const anchor = entries.find((e) => e.role === 'user') || entries[0]!;
        const rest = entries.filter((e) => e.id !== anchor.id);
        const toolCount = entries.filter((e) => e.role === 'tool').length;
        const stepCount = entries.filter((e) => e.role === 'assistant' || e.role === 'tool').length;
        return { turnIndex, anchor, rest, entries, toolCount, stepCount };
      });
  }, [filteredEntries]);

  const minimapBlocks = useMemo(() => {
    if (!allEntries.length) return [];
    const totalDur = Math.max(
      1,
      allEntries.reduce((sum, entry) => sum + Math.max(entry.durationMs || 0, 80), 0),
    );
    return allEntries.map((entry, index) => {
      const weight =
        timelineMode === 'duration'
          ? Math.max(entry.durationMs || 0, 80) / totalDur
          : 1 / allEntries.length;
      const prevTurn = index > 0 ? allEntries[index - 1]!.turnIndex : entry.turnIndex;
      const startsNewTurn = index > 0 && entry.turnIndex !== prevTurn && entry.turnIndex > 0;
      return { entry, flexGrow: Math.max(weight * 100, timelineMode === 'duration' ? 0.6 : 1), startsNewTurn };
    });
  }, [allEntries, timelineMode]);

  const selectEntry = (entry: TrajectoryEntry) => {
    setSelectedEntryId(entry.id);
    if (entry.turnIndex > 0) {
      setCollapsedTurns((prev) => ({ ...prev, [entry.turnIndex]: false }));
    }
  };

  const toggleTurn = (turnIndex: number) => {
    setCollapsedTurns((prev) => ({ ...prev, [turnIndex]: !(prev[turnIndex] ?? false) }));
  };

  const enabledCount = snapshot ? snapshot.skills.filter((s) => s.enabled).length : 0;
  const totalCount = snapshot ? snapshot.skills.length : 0;
  const externalTraceUrl = snapshot?.traces.find((t) => t.externalUrl)?.externalUrl;

  const tokenRows = useMemo(() => {
    const list = (snapshot?.traces || [])
      .filter((t) => t.source === 'live' && t.tokenUsage && (t.tokenUsage.inputTokens > 0 || t.tokenUsage.outputTokens > 0))
      .slice()
      .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    return list.map((trace, index) => {
      const u = trace.tokenUsage!;
      const hitRate = computeCacheHitRate(u.inputTokens, u.cachedInputTokens);
      const costUsd = typeof u.estimatedCostUsd === 'number' ? u.estimatedCostUsd : estimateTokenCostUsd(u, trace.model);
      const cacheMissWarn = u.inputTokens >= 20_000 && u.cachedInputTokens === 0;
      return { trace, turnNumber: index + 1, usage: u, hitRate, costUsd, cacheMissWarn };
    });
  }, [snapshot?.traces]);

  const toggleSkill = async (skill: VideoSkillItem) => {
    setBusySkillId(skill.id);
    setNotice('');
    try {
      const res = await api<{ skills: VideoSkillItem[] }>(`/api/video-skills/${encodeURIComponent(skill.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !skill.enabled }),
      });
      setSnapshot((prev) => (prev ? { ...prev, skills: res.skills } : prev));
      setNotice(`已${skill.enabled ? '停用' : '启用'}「${skill.title}」，下一轮对话立即生效。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换 Skill 状态失败');
    } finally {
      setBusySkillId('');
    }
  };

  const saveSkillContent = async (skill: VideoSkillItem) => {
    setBusySkillId(skill.id);
    setNotice('');
    try {
      const res = await api<{ skills: VideoSkillItem[] }>(`/api/video-skills/${encodeURIComponent(skill.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: skillDraft }),
      });
      setSnapshot((prev) => (prev ? { ...prev, skills: res.skills } : prev));
      setEditingSkillId('');
      setNotice(`已保存「${skill.title}」规则原文，下一轮对话热生效。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存 Skill 原文失败');
    } finally {
      setBusySkillId('');
    }
  };

  const renderSkillCards = (compact: boolean) => (
    <div className="lf-scroll">
      {notice && <div className="lf-pill is-ok" style={{ width: 'fit-content' }}><Check size={11} />{notice}</div>}
      {snapshot?.skills.map((skill) => {
        const isEditing = editingSkillId === skill.id;
        return (
          <div key={skill.id} className={`lf-skill-card${skill.enabled ? '' : ' is-disabled'}`}>
            <div className="lf-skill-row">
              <div>
                <strong>{skill.title}</strong>
                <div className="lf-step-badges" style={{ marginTop: 3 }}>
                  <span className="lf-chip is-skill">{skill.id}</span>
                  {!compact && skill.tools.slice(0, 3).map((t) => <span key={t} className="lf-chip is-tool">{t}</span>)}
                </div>
              </div>
              <label className="lf-switch" title={skill.enabled ? '点击停用（热生效）' : '点击启用（热生效）'}>
                <input
                  type="checkbox"
                  checked={skill.enabled}
                  disabled={busySkillId === skill.id}
                  onChange={() => void toggleSkill(skill)}
                />
                <span className="lf-switch-track" />
              </label>
            </div>
            <p className="lf-skill-summary">{skill.summary}</p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10.5, opacity: 0.65 }}>{skill.enabled ? '已采用 · 注入路由' : '已停用 · 不注入'}</span>
              <button
                type="button"
                className="lf-icon-btn"
                onClick={() => {
                  if (isEditing) {
                    setEditingSkillId('');
                  } else {
                    setEditingSkillId(skill.id);
                    setSkillDraft(skill.content);
                  }
                }}
              >
                <Code2 size={11} />
                <span>{isEditing ? '收起原文' : '查看 / 微调'}</span>
              </button>
            </div>
            {isEditing && (
              <div className="lf-skill-editor">
                <textarea value={skillDraft} onChange={(e) => setSkillDraft(e.target.value)} />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button type="button" className="lf-icon-btn" onClick={() => setEditingSkillId('')}>取消</button>
                  <button
                    type="button"
                    className="lf-icon-btn"
                    disabled={busySkillId === skill.id}
                    onClick={() => void saveSkillContent(skill)}
                  >
                    <Save size={11} /><span>保存并热生效</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {!!snapshot?.adoptedSkills.length && (
        <div className="lf-lane-group">
          <div className="lf-lane-header"><span>外部采用 Skill（{snapshot.adoptedSkills.length}）</span></div>
          {snapshot.adoptedSkills.map((ext) => (
            <div key={ext.id} className="lf-skill-card">
              <strong>{ext.name}</strong>
              <span className="lf-chip">{ext.releaseId.slice(0, 8)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderTokenUsageView = () => {
    const summary = snapshot?.tokenSummary;
    if (!tokenRows.length) {
      return (
        <p className="lf-empty">
          当前项目还没有记录到 Token 账单明细。完成一轮新对话后，这里会自动列出每轮的 Input、Cached、缓存命中率、Output 与预估费用。
        </p>
      );
    }
    return (
      <div className="tj-tokens-view">
        {summary && summary.turns > 0 && (
          <div className="tj-token-kpis">
            <div className="tj-token-kpi"><span>记录轮次</span><strong>{summary.turns}</strong></div>
            <div className="tj-token-kpi"><span>总 Input</span><strong>{formatCompactTokens(summary.totalInputTokens)}</strong></div>
            <div className="tj-token-kpi"><span>平均缓存命中</span><strong>{formatCacheHitRate(summary.cacheHitRate)}</strong></div>
            <div className="tj-token-kpi"><span>总 Output</span><strong>{formatCompactTokens(summary.totalOutputTokens)}</strong></div>
            <div className="tj-token-kpi"><span>预估总费用 (原价)</span><strong>{formatUsd(summary.estimatedCostUsd)}</strong></div>
          </div>
        )}
        <div className="tj-token-table-wrap">
          <table className="tj-token-table">
            <thead>
              <tr>
                <th>轮次</th>
                <th>时间</th>
                <th>模型</th>
                <th className="is-num">Input</th>
                <th className="is-num">Cached</th>
                <th className="is-num">命中率</th>
                <th className="is-num">Output</th>
                <th className="is-num">预估费用</th>
              </tr>
            </thead>
            <tbody>
              {tokenRows.map(({ trace, turnNumber, usage, hitRate, costUsd, cacheMissWarn }) => (
                <tr key={trace.id} title={trace.name}>
                  <td className="is-mono">#{turnNumber}</td>
                  <td className="is-mono">{new Date(trace.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                  <td className="tj-token-model" title={usage.model || trace.model || '—'}>{usage.model || trace.model || '—'}</td>
                  <td className="is-num">{usage.inputTokens.toLocaleString()}</td>
                  <td className="is-num">{usage.cachedInputTokens.toLocaleString()}</td>
                  <td className={`is-num${cacheMissWarn ? ' is-cache-miss' : ''}`}>{formatCacheHitRate(hitRate)}</td>
                  <td className="is-num">{usage.outputTokens.toLocaleString()}</td>
                  <td className="is-num">{formatUsd(costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderTrajectoryWorkspace = () => {
    if (!allEntries.length) {
      return (
        <p className="lf-empty">
          当前创意还没有执行轨迹。发送指令后，这里会按 Turn 实时记录 SYSTEM / CONTEXT / USER / ASSISTANT / TOOL 完整轨迹。
        </p>
      );
    }

    return (
      <div className="tj-shell">
        <div className="tj-toolbar">
          <div className="tj-mode-group" role="group" aria-label="轨迹时间轴模式">
            <button
              type="button"
              className={timelineMode === 'duration' ? 'is-active' : ''}
              aria-pressed={timelineMode === 'duration'}
              onClick={() => setTimelineMode('duration')}
            >
              <Clock size={12} /><span>Duration</span>
            </button>
            <button
              type="button"
              className={timelineMode === 'turns' ? 'is-active' : ''}
              aria-pressed={timelineMode === 'turns'}
              onClick={() => setTimelineMode('turns')}
            >
              <Rows3 size={12} /><span>Turns</span>
            </button>
            <button
              type="button"
              className={timelineMode === 'calls' ? 'is-active' : ''}
              aria-pressed={timelineMode === 'calls'}
              onClick={() => setTimelineMode('calls')}
            >
              <LayoutGrid size={12} /><span>Calls</span>
            </button>
          </div>

          <label className="tj-search-box">
            <Search size={12} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search trajectory…"
              aria-label="搜索轨迹内容"
            />
            {searchQuery && (
              <button type="button" className="tj-search-clear" aria-label="清除搜索" onClick={() => setSearchQuery('')}>
                <X size={11} />
              </button>
            )}
          </label>
        </div>

        <div className={`tj-minimap is-${timelineMode}`} aria-label="Input / Model / Tools 三轨轨迹微缩图">
          {(['input', 'model', 'tools'] as const).map((track) => (
            <div key={track} className="tj-minimap-row">
              <span className="tj-minimap-label">
                {track === 'input' ? 'Input' : track === 'model' ? 'Model' : 'Tools'}
              </span>
              <div className="tj-minimap-track">
                {minimapBlocks.map(({ entry, flexGrow, startsNewTurn }) => {
                  const activeInTrack = entry.track === track;
                  const isSelected = selectedEntry?.id === entry.id;
                  return (
                    <div
                      key={`${track}:${entry.id}`}
                      className={`tj-minimap-slot${startsNewTurn && timelineMode === 'turns' ? ' has-turn-gap' : ''}`}
                      style={{ flexGrow }}
                    >
                      {activeInTrack && (
                        <button
                          type="button"
                          className={`tj-minimap-bar is-${entry.role}${isSelected ? ' is-selected' : ''}`}
                          title={`${ROLE_LABELS[entry.role]} · ${entry.title} (${formatDuration(entry.durationMs)})`}
                          onClick={() => selectEntry(entry)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className={`tj-split${selectedEntry ? ' has-inspector' : ''}`}>
          <div className="tj-feed" role="list" aria-label="Trajectory 执行序列">
            {systemEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="listitem"
                className={`tj-row${selectedEntry?.id === entry.id ? ' is-selected' : ''}`}
                onClick={() => selectEntry(entry)}
              >
                <span className="tj-turn-gutter" />
                <span className={`tj-role-badge is-${entry.role}`}>{ROLE_LABELS[entry.role]}</span>
                <span className="tj-row-text">
                  <HighlightText text={entry.title} query={searchQuery} />
                </span>
                <span className="tj-row-dur">{formatDuration(entry.durationMs)}</span>
              </button>
            ))}

            {turnGroups.map((group, groupIndex) => {
              const isLatestTurn = groupIndex === turnGroups.length - 1;
              const isSearching = Boolean(searchQuery.trim());
              const defaultCollapsed = !isLatestTurn && !isSearching && group.rest.length > 0;
              const isCollapsed = isSearching ? false : (collapsedTurns[group.turnIndex] ?? defaultCollapsed);
              const groupSelected = group.entries.some((e) => e.id === selectedEntry?.id);

              return (
                <div key={group.turnIndex} className={`tj-turn-group${groupSelected ? ' is-active-turn' : ''}`}>
                  <button
                    type="button"
                    role="listitem"
                    className={`tj-row is-turn-anchor${selectedEntry?.id === group.anchor.id ? ' is-selected' : ''}`}
                    onClick={() => selectEntry(group.anchor)}
                  >
                    <span className="tj-turn-gutter">
                      <span className="tj-turn-tag">Turn {group.turnIndex}</span>
                    </span>
                    <span className={`tj-role-badge is-${group.anchor.role}`}>{ROLE_LABELS[group.anchor.role]}</span>
                    <span className="tj-row-text">
                      <HighlightText text={group.anchor.title} query={searchQuery} />
                    </span>
                    <span className="tj-row-dur">{formatDuration(group.anchor.durationMs)}</span>
                  </button>

                  {group.rest.length > 0 && isCollapsed && (
                    <button
                      type="button"
                      className="tj-turn-collapse-bar"
                      onClick={() => toggleTurn(group.turnIndex)}
                    >
                      <span className="tj-turn-gutter" />
                      <span className="tj-collapse-dots">…</span>
                      <span>
                        {group.stepCount || group.rest.length} steps
                        {group.toolCount > 0 ? ` · ${group.toolCount} tool calls` : ''}
                      </span>
                    </button>
                  )}

                  {group.rest.length > 0 && !isCollapsed && (
                    <>
                      {group.rest.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          role="listitem"
                          className={`tj-row${selectedEntry?.id === entry.id ? ' is-selected' : ''}${entry.status === 'failed' ? ' is-failed' : ''}`}
                          onClick={() => selectEntry(entry)}
                        >
                          <span className="tj-turn-gutter">
                            {entry.role === 'assistant' && <span className="tj-step-dot" aria-hidden="true" />}
                          </span>
                          <span className={`tj-role-badge is-${entry.role}`}>{ROLE_LABELS[entry.role]}</span>
                          <span className={`tj-row-text${entry.role === 'tool' ? ' is-mono' : ''}`}>
                            <HighlightText text={entry.title} query={searchQuery} />
                          </span>
                          <span className="tj-row-dur">{formatDuration(entry.durationMs)}</span>
                        </button>
                      ))}
                      {!isSearching && (
                        <button
                          type="button"
                          className="tj-turn-collapse-bar is-collapse"
                          onClick={() => toggleTurn(group.turnIndex)}
                        >
                          <span className="tj-turn-gutter" />
                          <span>收起 Turn {group.turnIndex}（{group.rest.length} 条记录）</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}

            {!systemEntries.length && !turnGroups.length && (
              <p className="lf-empty">没有匹配「{searchQuery}」的轨迹记录。</p>
            )}
          </div>

          {selectedEntry && (
            <TrajectoryInspector
              entry={selectedEntry}
              externalUrl={externalTraceUrl}
              onClose={() => setSelectedEntryId('')}
            />
          )}
        </div>

        <footer className="tj-footer">
          <span>{trajectory?.turnCount || 0} turns · {trajectory?.stepCount || 0} steps</span>
          <span>{trajectory?.toolCallCount || 0} tool calls</span>
          <span>Total {formatDuration(trajectory?.totalDurationMs)}</span>
          {snapshot?.tokenSummary && snapshot.tokenSummary.turns > 0 && (
            <span>
              Tokens {formatCompactTokens(snapshot.tokenSummary.totalInputTokens)} in · Cache {formatCacheHitRate(snapshot.tokenSummary.cacheHitRate)} · {formatUsd(snapshot.tokenSummary.estimatedCostUsd)}
            </span>
          )}
          {snapshot?.model && <span className="tj-footer-model">{snapshot.model}</span>}
        </footer>
      </div>
    );
  };

  return (
    <section className={`lf-user-panel${inline ? ' is-inline' : ''}`} aria-label="Trajectory 轨迹与 Skill 热插拔面板">
      <header className="lf-user-head">
        <div className="lf-user-title">
          <Activity size={15} aria-hidden="true" />
          <strong>Trajectory</strong>
          {snapshot?.model && <span className="lf-pill">{snapshot.model}</span>}
          <span className={`lf-pill ${agentRunning ? 'is-run' : 'is-ok'}`}>
            已启用 {enabledCount}/{totalCount} Skill
          </span>
        </div>
        <div className="lf-head-actions">
          <div className="lf-subtabs is-compact" role="tablist" aria-label="可观测面板视图">
            <button type="button" aria-pressed={tab === 'trajectory'} onClick={() => setTab('trajectory')}>
              <Activity size={12} /><span>Trajectory ({allEntries.length})</span>
            </button>
            <button type="button" aria-pressed={tab === 'tokens'} onClick={() => setTab('tokens')}>
              <Cpu size={12} /><span>Tokens{tokenRows.length ? ` (${tokenRows.length})` : ''}</span>
            </button>
            <button type="button" aria-pressed={tab === 'skills'} onClick={() => setTab('skills')}>
              <Sliders size={12} /><span>Skill 开关</span>
            </button>
          </div>
          <button type="button" className="lf-icon-btn" title="刷新轨迹" onClick={() => void load(false)}>
            <RefreshCw size={12} />
          </button>
          <button type="button" className="lf-icon-btn" title="全屏放大查看" onClick={() => setExpanded(true)}>
            <Maximize2 size={12} /><span>全屏</span>
          </button>
          <button type="button" className="lf-icon-btn" onClick={onOpenDevConsole}>
            <Terminal size={12} /><span>开发者后台</span>
          </button>
          {snapshot?.langfuse.configured && (
            <a
              href={snapshot.langfuse.baseUrl}
              target="_blank"
              rel="noreferrer"
              className="lf-icon-btn"
              title="打开外部 Langfuse 控制台"
            >
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      </header>

      {error && <p className="lf-pill is-err" style={{ margin: '6px 14px 0', width: 'fit-content' }}>{error}</p>}

      {loading && !snapshot ? (
        <p className="lf-empty">正在读取本轮 Trajectory 轨迹与 Skill 状态…</p>
      ) : tab === 'skills' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: inline ? '12px 16px' : 0 }}>
          {renderSkillCards(!inline)}
        </div>
      ) : tab === 'tokens' ? (
        renderTokenUsageView()
      ) : (
        renderTrajectoryWorkspace()
      )}

      {expanded && (
        <div className="lf-modal-backdrop" role="dialog" aria-modal="true" aria-label="Trajectory 全屏透视视图" onClick={() => setExpanded(false)}>
          <div className="lf-modal" onClick={(e) => e.stopPropagation()}>
            <header className="lf-modal-header">
              <div className="lf-user-title">
                <Activity size={17} />
                <strong style={{ fontSize: 15 }}>Trajectory · {snapshot?.projectTitle || '当前创意'}</strong>
                {snapshot?.model && <span className="lf-pill">{snapshot.model}</span>}
                <span className="lf-pill is-ok">已启用 {enabledCount}/{totalCount} Skill</span>
              </div>
              <div className="lf-head-actions">
                <div className="lf-subtabs is-compact" role="tablist" aria-label="全屏面板视图">
                  <button type="button" aria-pressed={tab === 'trajectory'} onClick={() => setTab('trajectory')}>
                    <Activity size={12} /><span>Trajectory</span>
                  </button>
                  <button type="button" aria-pressed={tab === 'tokens'} onClick={() => setTab('tokens')}>
                    <Cpu size={12} /><span>Tokens{tokenRows.length ? ` (${tokenRows.length})` : ''}</span>
                  </button>
                  <button type="button" aria-pressed={tab === 'skills'} onClick={() => setTab('skills')}>
                    <Sliders size={12} /><span>Skill 开关</span>
                  </button>
                </div>
                <button type="button" className="lf-icon-btn" onClick={() => { setExpanded(false); onOpenDevConsole(); }}>
                  <Terminal size={12} /><span>开发者后台</span>
                </button>
                <button type="button" className="lf-icon-btn" aria-label="关闭放大视图" onClick={() => setExpanded(false)}>
                  <X size={14} />
                </button>
              </div>
            </header>

            {tab === 'skills' ? (
              <div style={{ flex: 1, minHeight: 0, padding: 18, overflowY: 'auto' }}>
                {renderSkillCards(false)}
              </div>
            ) : tab === 'tokens' ? (
              renderTokenUsageView()
            ) : (
              renderTrajectoryWorkspace()
            )}
          </div>
        </div>
      )}
    </section>
  );
}
