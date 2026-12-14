import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, CheckCircle2, Copy, ExternalLink, RefreshCw, Search, Settings2, Terminal, Wrench, Sparkles } from 'lucide-react';
import type { LangfuseConfigStatus, LangfuseDevDashboard, LangfuseSpan, LangfuseTrace } from '../shared/langfuse';
import { computeCacheHitRate, estimateTokenCostUsd, formatCacheHitRate, formatCompactTokens, formatUsd } from '../shared/token-usage';
import { api } from './api';
import './langfuse.css';

function fmtMs(ms?: number) {
  if (ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function LangfuseDevConsole({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<LangfuseDevDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'completed' | 'failed'>('all');
  const [selectedTraceId, setSelectedTraceId] = useState('');
  const [selectedSpanId, setSelectedSpanId] = useState('');
  const [payloadTab, setPayloadTab] = useState<'structured' | 'json'>('structured');
  const [configOpen, setConfigOpen] = useState(false);

  const [baseUrl, setBaseUrl] = useState('https://cloud.langfuse.com');
  const [publicKey, setPublicKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [configNotice, setConfigNotice] = useState('');
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<LangfuseDevDashboard>('/api/langfuse/dashboard');
      setData(res);
      setBaseUrl(res.langfuse.baseUrl || 'https://cloud.langfuse.com');
      setSyncEnabled(res.langfuse.enabled);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 Langfuse 开发者监控数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredTraces = useMemo(() => {
    const list = data?.traces || [];
    const q = query.trim().toLowerCase();
    return list.filter((trace) => {
      if (statusFilter !== 'all' && trace.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${trace.name} ${trace.projectTitle} ${trace.model || ''} ${trace.toolsUsed.join(' ')} ${trace.loadedSkills.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, query, statusFilter]);

  const activeTrace: LangfuseTrace | undefined = useMemo(
    () => filteredTraces.find((t) => t.id === selectedTraceId) || filteredTraces[0],
    [filteredTraces, selectedTraceId],
  );

  const activeSpan: LangfuseSpan | undefined = useMemo(
    () => activeTrace?.spans.find((s) => s.id === selectedSpanId) || activeTrace?.spans[0],
    [activeTrace, selectedSpanId],
  );

  const traceBounds = useMemo(() => {
    if (!activeTrace || !activeTrace.spans.length) return { start: 0, total: 1000 };
    const starts = activeTrace.spans.map((s) => Date.parse(s.startedAt)).filter(Number.isFinite);
    const ends = activeTrace.spans.map((s) => Date.parse(s.endedAt || s.startedAt) + (s.durationMs || 0)).filter(Number.isFinite);
    const start = Math.min(...starts);
    const end = Math.max(...ends, start + 100);
    return { start, total: Math.max(100, end - start) };
  }, [activeTrace]);

  const saveConfig = async () => {
    setConfigNotice('');
    try {
      const updated = await api<LangfuseConfigStatus>('/api/langfuse/config', {
        method: 'POST',
        body: JSON.stringify({
          baseUrl: baseUrl.trim(),
          ...(publicKey.trim() ? { publicKey: publicKey.trim() } : {}),
          ...(secretKey.trim() ? { secretKey: secretKey.trim() } : {}),
          enabled: syncEnabled,
        }),
      });
      setData((prev) => (prev ? { ...prev, langfuse: updated } : prev));
      setSecretKey('');
      setConfigNotice('Langfuse 配置已保存。');
    } catch (err) {
      setConfigNotice(err instanceof Error ? err.message : '保存失败');
    }
  };

  const runTest = async () => {
    setTesting(true);
    setConfigNotice('');
    try {
      const res = await api<{ ok: boolean; message: string }>('/api/langfuse/test', { method: 'POST' });
      setConfigNotice(res.message);
    } catch (err) {
      setConfigNotice(err instanceof Error ? err.message : '连接测试失败');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="lf-dev-console" aria-label="Langfuse 开发者监控后台">
      <header className="lf-dev-header">
        <div className="lf-user-title">
          <button type="button" className="lf-icon-btn" onClick={onBack}>
            <ArrowLeft size={13} /><span>返回工作台</span>
          </button>
          <Terminal size={17} />
          <strong style={{ fontSize: 15 }}>Langfuse 开发者监控后台</strong>
          <span className={`lf-pill ${data?.langfuse.configured && data.langfuse.enabled ? 'is-ok' : 'is-warn'}`}>
            {data?.langfuse.configured && data.langfuse.enabled ? '外部 Langfuse 同步中' : '本地原生追踪模式'}
          </span>
        </div>
        <div className="lf-head-actions">
          <button type="button" className="lf-icon-btn" onClick={() => setConfigOpen((v) => !v)}>
            <Settings2 size={13} /><span>Langfuse 接入配置</span>
          </button>
          {data?.langfuse.baseUrl && (
            <a href={data.langfuse.baseUrl} target="_blank" rel="noreferrer" className="lf-icon-btn">
              <ExternalLink size={13} /><span>打开外部 Langfuse</span>
            </a>
          )}
          <button type="button" className="lf-icon-btn" onClick={() => void load()}>
            <RefreshCw size={13} /><span>刷新</span>
          </button>
        </div>
      </header>

      {configOpen && (
        <div className="lf-dev-config">
          <label>
            Langfuse Base URL
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://cloud.langfuse.com" />
          </label>
          <label>
            Public Key {data?.langfuse.publicKeyMasked ? `(当前: ${data.langfuse.publicKeyMasked})` : ''}
            <input value={publicKey} onChange={(e) => setPublicKey(e.target.value)} placeholder="pk-lf-..." />
          </label>
          <label>
            Secret Key {data?.langfuse.hasSecretKey ? '(已配置，留空保持不变)' : ''}
            <input type="password" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder="sk-lf-..." />
          </label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 32 }}>
            <input type="checkbox" checked={syncEnabled} onChange={(e) => setSyncEnabled(e.target.checked)} style={{ width: 16, height: 16 }} />
            <span>启用自动异步上报</span>
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="lf-icon-btn" onClick={() => void saveConfig()}>保存配置</button>
            <button type="button" className="lf-icon-btn" disabled={testing} onClick={() => void runTest()}>
              {testing ? '测试中…' : '测试连接'}
            </button>
          </div>
          {configNotice && <div style={{ gridColumn: '1 / -1', fontSize: 12, opacity: 0.9 }}>{configNotice}</div>}
        </div>
      )}

      {data && (
        <div className="lf-dev-stats">
          <div className="lf-stat-card"><span>Traces 总数</span><strong>{data.stats.totalTraces}</strong></div>
          <div className="lf-stat-card"><span>Spans 总数</span><strong>{data.stats.totalSpans}</strong></div>
          <div className="lf-stat-card"><span>执行中</span><strong>{data.stats.runningTraces}</strong></div>
          <div className="lf-stat-card"><span>失败</span><strong>{data.stats.failedTraces}</strong></div>
          <div className="lf-stat-card"><span>平均耗时</span><strong>{fmtMs(data.stats.avgDurationMs)}</strong></div>
          <div className="lf-stat-card"><span>已同步外部 Langfuse</span><strong>{data.stats.syncedTraces}</strong></div>
          <div className="lf-stat-card"><span>总 Input Tokens</span><strong>{data.stats.trackedTokenTraces > 0 ? formatCompactTokens(data.stats.totalInputTokens) : '—'}</strong></div>
          <div className="lf-stat-card"><span>平均缓存命中率</span><strong>{data.stats.trackedTokenTraces > 0 ? formatCacheHitRate(data.stats.cacheHitRate) : '—'}</strong></div>
          <div className="lf-stat-card"><span>总 Output Tokens</span><strong>{data.stats.trackedTokenTraces > 0 ? formatCompactTokens(data.stats.totalOutputTokens) : '—'}</strong></div>
          <div className="lf-stat-card"><span>预估总费用</span><strong>{data.stats.trackedTokenTraces > 0 ? formatUsd(data.stats.estimatedCostUsd) : '—'}</strong></div>
        </div>
      )}

      {error && <p className="lf-pill is-err" style={{ margin: '10px 20px' }}>{error}</p>}

      <div className="lf-dev-grid">
        {/* Column 1: Traces list */}
        <div className="lf-dev-pane">
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={13} style={{ position: 'absolute', left: 9, top: 9, opacity: 0.6 }} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选项目、Skill、Tool、模型…"
                style={{ width: '100%', height: 30, paddingLeft: 28, paddingRight: 8, borderRadius: 7, border: '1px solid rgba(148,163,184,0.24)', background: 'transparent', color: 'inherit', fontSize: 12 }}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              style={{ height: 30, borderRadius: 7, border: '1px solid rgba(148,163,184,0.24)', background: 'transparent', color: 'inherit', fontSize: 11.5, padding: '0 6px' }}
            >
              <option value="all">全部</option>
              <option value="running">运行中</option>
              <option value="completed">已完成</option>
              <option value="failed">失败</option>
            </select>
          </div>

          {loading && !data ? (
            <p className="lf-empty">正在加载 Trace 列表…</p>
          ) : !filteredTraces.length ? (
            <p className="lf-empty">没有匹配的 Trace 记录。</p>
          ) : (
            filteredTraces.map((trace) => (
              <button
                key={trace.id}
                type="button"
                className={`lf-step-card${activeTrace?.id === trace.id ? ' is-selected' : ''}`}
                onClick={() => {
                  setSelectedTraceId(trace.id);
                  setSelectedSpanId('');
                }}
              >
                <div className="lf-step-top">
                  <strong title={trace.name}>{trace.projectTitle}</strong>
                  <span className={`lf-pill ${trace.status === 'failed' ? 'is-err' : trace.status === 'running' ? 'is-run' : 'is-ok'}`}>
                    {fmtMs(trace.durationMs)}
                  </span>
                </div>
                <p className="lf-skill-summary" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {trace.name}
                </p>
                <div className="lf-step-badges">
                  {trace.model && <span className="lf-chip is-model">{trace.model}</span>}
                  <span className="lf-chip">{trace.spans.length} spans</span>
                  {trace.tokenUsage && trace.tokenUsage.inputTokens > 0 && (() => {
                    const rate = computeCacheHitRate(trace.tokenUsage.inputTokens, trace.tokenUsage.cachedInputTokens);
                    const missWarn = trace.tokenUsage.inputTokens >= 20_000 && trace.tokenUsage.cachedInputTokens === 0;
                    return (
                      <span className={`lf-chip is-usage${missWarn ? ' is-cache-miss' : ''}`}>
                        {formatCompactTokens(trace.tokenUsage.inputTokens)} in · {formatCacheHitRate(rate)} cache · {formatCompactTokens(trace.tokenUsage.outputTokens)} out
                      </span>
                    );
                  })()}
                  {trace.externalSynced && <span className="lf-chip is-ok"><CheckCircle2 size={9} />synced</span>}
                  {trace.instructionsVersion && <span className="lf-chip">v:{trace.instructionsVersion.slice(0, 6)}</span>}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Column 2: Span Waterfall */}
        <div className="lf-dev-pane">
          {!activeTrace ? (
            <p className="lf-empty">从左侧选择一条 Trace 查看 Span 瀑布流。</p>
          ) : (
            <>
              <div className="lf-user-head">
                <div>
                  <strong style={{ fontSize: 14 }}>{activeTrace.projectTitle} · Span Waterfall</strong>
                  <div className="lf-step-badges" style={{ marginTop: 4 }}>
                    <span className="lf-chip">Trace: {activeTrace.id.slice(0, 12)}</span>
                    {activeTrace.tokenUsage && activeTrace.tokenUsage.inputTokens > 0 && (() => {
                      const u = activeTrace.tokenUsage;
                      const rate = computeCacheHitRate(u.inputTokens, u.cachedInputTokens);
                      const cost = typeof u.estimatedCostUsd === 'number' ? u.estimatedCostUsd : estimateTokenCostUsd(u, activeTrace.model);
                      const missWarn = u.inputTokens >= 20_000 && u.cachedInputTokens === 0;
                      return (
                        <>
                          <span className={`lf-chip is-usage${missWarn ? ' is-cache-miss' : ''}`}>
                            Input {formatCompactTokens(u.inputTokens)} · Cache {formatCompactTokens(u.cachedInputTokens)} ({formatCacheHitRate(rate)})
                          </span>
                          <span className="lf-chip is-usage">
                            Output {formatCompactTokens(u.outputTokens)} · {formatUsd(cost)}
                          </span>
                        </>
                      );
                    })()}
                    {activeTrace.loadedSkills.map((s) => <span key={s} className="lf-chip is-skill"><Sparkles size={9} />{s}</span>)}
                    {activeTrace.externalUrl && (
                      <a href={activeTrace.externalUrl} target="_blank" rel="noreferrer" className="lf-chip is-tool">
                        外部 Trace <ExternalLink size={9} />
                      </a>
                    )}
                  </div>
                </div>
                <Activity size={16} opacity={0.6} />
              </div>

              {activeTrace.spans.map((span) => {
                const startMs = Math.max(0, Date.parse(span.startedAt) - traceBounds.start);
                const leftPct = Math.min(96, (startMs / traceBounds.total) * 100);
                const widthPct = Math.max(2, Math.min(100 - leftPct, ((span.durationMs || 80) / traceBounds.total) * 100));
                return (
                  <button
                    key={span.id}
                    type="button"
                    className={`lf-waterfall-row${activeSpan?.id === span.id ? ' is-selected' : ''}`}
                    onClick={() => setSelectedSpanId(span.id)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{span.name}</div>
                      <div className="lf-step-badges" style={{ marginTop: 2 }}>
                        {span.skillId && <span className="lf-chip is-skill">{span.skillId}</span>}
                        {span.toolName && <span className="lf-chip is-tool"><Wrench size={9} />{span.toolName}</span>}
                      </div>
                    </div>
                    <div className="lf-waterfall-bar-track">
                      <div className="lf-waterfall-bar" data-lane={span.lane} style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
                    </div>
                    <span style={{ fontSize: 11, textAlign: 'right', fontFamily: 'ui-monospace, monospace', opacity: 0.75 }}>{fmtMs(span.durationMs)}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Column 3: Payload Inspector */}
        <div className="lf-dev-pane">
          <div className="lf-user-head">
            <strong>Payload Inspector</strong>
            <div className="lf-head-actions">
              <button type="button" className="lf-icon-btn" aria-pressed={payloadTab === 'structured'} onClick={() => setPayloadTab('structured')}>结构化</button>
              <button type="button" className="lf-icon-btn" aria-pressed={payloadTab === 'json'} onClick={() => setPayloadTab('json')}>Raw JSON</button>
              {activeSpan && (
                <button
                  type="button"
                  className="lf-icon-btn"
                  title="复制 JSON"
                  onClick={() => void navigator.clipboard?.writeText(JSON.stringify(activeSpan, null, 2))}
                >
                  <Copy size={12} />
                </button>
              )}
            </div>
          </div>

          {!activeSpan ? (
            <p className="lf-empty">选择一个 Span 查看完整输入/输出与元数据。</p>
          ) : payloadTab === 'json' ? (
            <pre className="lf-detail-pre" style={{ maxHeight: 'none', flex: 1 }}>
              {JSON.stringify(activeSpan, null, 2)}
            </pre>
          ) : (
            <>
              <div className="lf-step-badges">
                <span className="lf-chip">lane: {activeSpan.lane}</span>
                <span className="lf-chip">kind: {activeSpan.kind}</span>
                {activeSpan.skillId && <span className="lf-chip is-skill">skill: {activeSpan.skillId}</span>}
                {activeSpan.toolName && <span className="lf-chip is-tool">tool: {activeSpan.toolName}</span>}
                {activeSpan.model && <span className="lf-chip is-model">{activeSpan.model}</span>}
                {activeSpan.resolution && <span className="lf-chip">{activeSpan.resolution}</span>}
              </div>
              {activeSpan.prompt && (
                <div className="lf-detail-block">
                  <h4>Prompt</h4>
                  <pre className="lf-detail-pre">{activeSpan.prompt}</pre>
                </div>
              )}
              {activeSpan.input !== undefined && (
                <div className="lf-detail-block">
                  <h4>Input</h4>
                  <pre className="lf-detail-pre">{typeof activeSpan.input === 'string' ? activeSpan.input : JSON.stringify(activeSpan.input, null, 2)}</pre>
                </div>
              )}
              {activeSpan.output !== undefined && (
                <div className="lf-detail-block">
                  <h4>Output</h4>
                  <pre className="lf-detail-pre">{typeof activeSpan.output === 'string' ? activeSpan.output : JSON.stringify(activeSpan.output, null, 2)}</pre>
                </div>
              )}
              {activeSpan.metadata && (
                <div className="lf-detail-block">
                  <h4>Metadata</h4>
                  <pre className="lf-detail-pre">{JSON.stringify(activeSpan.metadata, null, 2)}</pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
