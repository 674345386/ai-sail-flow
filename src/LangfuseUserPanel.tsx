import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Check, Code2, Cpu, ExternalLink, Maximize2, RefreshCw, Save, ShieldCheck, Sliders, Sparkles, Terminal, Wrench, X } from 'lucide-react';
import type { LangfuseSpan, LangfuseSwimlaneLane, ProjectLangfuseSnapshot, VideoSkillItem } from '../shared/langfuse';
import { api } from './api';
import './langfuse.css';

const LANE_META: { id: LangfuseSwimlaneLane; title: string; subtitle: string }[] = [
  { id: 'input', title: '用户输入', subtitle: '指令与上下文' },
  { id: 'skill', title: 'Skill 加载', subtitle: '热插拔策略' },
  { id: 'tool', title: '工具调用', subtitle: 'MCP / 分析' },
  { id: 'generation', title: '模型生成', subtitle: '图片 · H3 视频' },
  { id: 'qc', title: '质检 & 合成', subtitle: 'VLM 质检 · 导出' },
];

function formatDuration(ms?: number) {
  if (ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function statusClass(status: string) {
  if (status === 'running') return 'is-run';
  if (status === 'failed') return 'is-err';
  if (status === 'interrupted') return 'is-warn';
  return 'is-ok';
}

function statusLabel(status: string) {
  if (status === 'running') return '执行中';
  if (status === 'failed') return '失败';
  if (status === 'interrupted') return '已中断';
  return '完成';
}

function SpanDetailView({ span }: { span?: LangfuseSpan }) {
  if (!span) {
    return <p className="lf-empty">点击左侧泳道中的任意步骤节点，查看该节点使用的 Skill、Tool、完整 Prompt、分辨率与参考图详情。</p>;
  }
  return (
    <>
      <div className="lf-user-head">
        <strong style={{ fontSize: 13.5 }}>{span.name}</strong>
        <span className={`lf-pill ${statusClass(span.status)}`}>{statusLabel(span.status)} · {formatDuration(span.durationMs)}</span>
      </div>
      <div className="lf-step-badges">
        {span.skillId && <span className="lf-chip is-skill"><Sparkles size={10} />Skill: {span.skillTitle || span.skillId}</span>}
        {span.toolName && <span className="lf-chip is-tool"><Wrench size={10} />Tool: {span.toolName}</span>}
        {span.model && <span className="lf-chip is-model"><Cpu size={10} />{span.model}{span.mode ? ` · ${span.mode}` : ''}</span>}
        {span.resolution && <span className="lf-chip">{span.resolution}</span>}
        {span.aspectRatio && <span className="lf-chip">{span.aspectRatio}</span>}
        {span.width && span.height && <span className="lf-chip">{span.width}×{span.height}</span>}
      </div>

      {span.prompt && (
        <div className="lf-detail-block">
          <h4>最终 Prompt</h4>
          <pre className="lf-detail-pre">{span.prompt}</pre>
        </div>
      )}

      {!!span.references?.length && (
        <div className="lf-detail-block">
          <h4>传入参考图（{span.references.length} 张）</h4>
          <div className="lf-ref-grid">
            {span.references.map((ref) => (
              <div key={`${ref.id}:${ref.role || ''}`} className="lf-ref-thumb">
                {ref.url && <img src={ref.url} alt={ref.name || ref.id} loading="lazy" />}
                <span title={ref.name || ref.id}>{ref.role ? `[${ref.role}] ` : ''}{ref.name || ref.id}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {span.mediaUrl && (
        <div className="lf-detail-block">
          <h4>生成产物预览</h4>
          {span.mediaType === 'video' ? (
            <video src={span.mediaUrl} controls preload="metadata" style={{ width: '100%', borderRadius: 8, maxHeight: 200 }} />
          ) : (
            <img src={span.mediaUrl} alt={span.name} style={{ width: '100%', borderRadius: 8, maxHeight: 220, objectFit: 'contain' }} />
          )}
        </div>
      )}

      {span.qc && (
        <div className="lf-detail-block">
          <h4>VLM 质检结论</h4>
          <div className="lf-step-badges">
            <span className={`lf-pill ${span.qc.verdict === 'pass' ? 'is-ok' : span.qc.verdict === 'warn' ? 'is-warn' : 'is-err'}`}>
              {span.qc.verdict.toUpperCase()}{span.qc.score !== undefined ? ` · ${span.qc.score}/100` : ''}
            </span>
          </div>
          {!!span.qc.issues?.length && <pre className="lf-detail-pre">{span.qc.issues.join('\n')}</pre>}
          {span.qc.suggestion && <p className="lf-skill-summary">修复建议：{span.qc.suggestion}</p>}
        </div>
      )}

      {span.input !== undefined && !span.prompt && (
        <div className="lf-detail-block">
          <h4>节点输入</h4>
          <pre className="lf-detail-pre">{typeof span.input === 'string' ? span.input : JSON.stringify(span.input, null, 2)}</pre>
        </div>
      )}

      {span.output !== undefined && (
        <div className="lf-detail-block">
          <h4>节点输出</h4>
          <pre className="lf-detail-pre">{typeof span.output === 'string' ? span.output : JSON.stringify(span.output, null, 2)}</pre>
        </div>
      )}

      {span.error && (
        <div className="lf-detail-block">
          <h4>错误信息</h4>
          <pre className="lf-detail-pre" style={{ color: '#f87171' }}>{span.error}</pre>
        </div>
      )}
    </>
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
  const [tab, setTab] = useState<'lanes' | 'skills'>('lanes');
  const [expanded, setExpanded] = useState(false);
  const [selectedSpanId, setSelectedSpanId] = useState<string>('');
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
      setError(err instanceof Error ? err.message : '加载 Langfuse 透视数据失败');
    } finally {
      if (abortRef.current === controller) {
        inFlightRef.current = false;
        abortRef.current = null;
      }
      if (!silent && !controller.signal.aborted) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setSelectedSpanId('');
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

  const activeTrace = snapshot?.traces[0];
  const allSpans = activeTrace?.spans || [];
  const selectedSpan = useMemo(
    () => allSpans.find((s) => s.id === selectedSpanId) || allSpans.at(-1),
    [allSpans, selectedSpanId],
  );

  const spansByLane = useMemo(() => {
    const map = new Map<LangfuseSwimlaneLane, LangfuseSpan[]>();
    for (const lane of LANE_META) map.set(lane.id, []);
    for (const span of allSpans) {
      const list = map.get(span.lane) || map.get('tool')!;
      list.push(span);
    }
    return map;
  }, [allSpans]);

  const enabledCount = snapshot ? snapshot.skills.filter((s) => s.enabled).length : 0;
  const totalCount = snapshot ? snapshot.skills.length : 0;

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

  const renderWideSwimlanes = () => (
    <div className="lf-modal-body">
      <div className="lf-swimlane-board">
        {!allSpans.length ? (
          <p className="lf-empty">当前创意还没有执行轨迹。发送指令后，这里会按泳道实时展示每个节点用到的 Skill、Tool 与生成参数。</p>
        ) : LANE_META.map((lane) => {
          const items = spansByLane.get(lane.id) || [];
          return (
            <div key={lane.id} className="lf-swimlane-row">
              <div className="lf-swimlane-label">
                <strong><span className="lf-lane-dot" data-lane={lane.id} />{lane.title}</strong>
                <small>{lane.subtitle} · {items.length}</small>
              </div>
              <div className="lf-swimlane-track">
                {!items.length ? (
                  <span style={{ fontSize: 11.5, opacity: 0.45, padding: '6px 2px' }}>本泳道暂无步骤</span>
                ) : items.map((span) => (
                  <button
                    key={span.id}
                    type="button"
                    className={`lf-step-card${selectedSpan?.id === span.id ? ' is-selected' : ''}`}
                    onClick={() => setSelectedSpanId(span.id)}
                  >
                    <div className="lf-step-top">
                      <strong title={span.name}>{span.name}</strong>
                      <span className={`lf-pill ${statusClass(span.status)}`}>{formatDuration(span.durationMs)}</span>
                    </div>
                    <div className="lf-step-badges">
                      {span.skillId && <span className="lf-chip is-skill">Skill: {span.skillId}</span>}
                      {span.toolName && <span className="lf-chip is-tool">Tool: {span.toolName}</span>}
                      {span.model && <span className="lf-chip is-model">{span.model}</span>}
                      {span.resolution && <span className="lf-chip">{span.resolution}</span>}
                      {span.qc && <span className="lf-chip"><ShieldCheck size={9} />{span.qc.verdict}</span>}
                    </div>
                    {span.prompt && (
                      <p className="lf-skill-summary" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {span.prompt}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <aside className="lf-detail-pane" aria-label="步骤节点详情">
        <SpanDetailView span={selectedSpan} />
      </aside>
    </div>
  );

  return (
    <section className={`lf-user-panel${inline ? ' is-inline' : ''}`} aria-label="Langfuse 用户透视与 Skill 热插拔面板">
      <header className="lf-user-head">
        <div className="lf-user-title">
          <Activity size={15} aria-hidden="true" />
          <strong>Langfuse 透视与 Skill 热插拔</strong>
          {snapshot?.model && <span className="lf-pill">{snapshot.model}</span>}
          <span className={`lf-pill ${agentRunning ? 'is-run' : 'is-ok'}`}>
            已启用 {enabledCount}/{totalCount} Skill
          </span>
        </div>
        <div className="lf-head-actions">
          <div className="lf-subtabs is-compact" role="tablist" aria-label="用户透视视图">
            <button type="button" aria-pressed={tab === 'lanes'} onClick={() => setTab('lanes')}>
              <Activity size={12} /><span>执行泳道 ({allSpans.length})</span>
            </button>
            <button type="button" aria-pressed={tab === 'skills'} onClick={() => setTab('skills')}>
              <Sliders size={12} /><span>Skill 开关</span>
            </button>
          </div>
          <button type="button" className="lf-icon-btn" title="刷新透视" onClick={() => void load(false)}>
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

      {error && <p className="lf-pill is-err">{error}</p>}

      {loading && !snapshot ? (
        <p className="lf-empty">正在读取本轮透视与 Skill 状态…</p>
      ) : tab === 'skills' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: inline ? '12px 16px' : 0 }}>
          {renderSkillCards(!inline)}
        </div>
      ) : inline ? (
        renderWideSwimlanes()
      ) : (
        <div className="lf-scroll">
          {!allSpans.length ? (
            <p className="lf-empty">当前创意还没有执行轨迹。发送指令后，这里会按泳道实时展示每个节点用到的 Skill、Tool 与生成参数。</p>
          ) : (
            LANE_META.map((lane) => {
              const items = spansByLane.get(lane.id) || [];
              if (!items.length) return null;
              return (
                <div key={lane.id} className="lf-lane-group">
                  <div className="lf-lane-header">
                    <span><span className="lf-lane-dot" data-lane={lane.id} />{lane.title}</span>
                    <span>{items.length}</span>
                  </div>
                  {items.map((span) => (
                    <button
                      key={span.id}
                      type="button"
                      className={`lf-step-card${selectedSpan?.id === span.id ? ' is-selected' : ''}`}
                      onClick={() => {
                        setSelectedSpanId(span.id);
                        setExpanded(true);
                      }}
                    >
                      <div className="lf-step-top">
                        <strong title={span.name}>{span.name}</strong>
                        <span className={`lf-pill ${statusClass(span.status)}`}>{formatDuration(span.durationMs)}</span>
                      </div>
                      <div className="lf-step-badges">
                        {span.skillId && <span className="lf-chip is-skill">{span.skillId}</span>}
                        {span.toolName && <span className="lf-chip is-tool">{span.toolName}</span>}
                        {span.resolution && <span className="lf-chip is-model">{span.resolution}</span>}
                        {span.qc && <span className="lf-chip"><ShieldCheck size={9} />{span.qc.verdict}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}

      {expanded && (
        <div className="lf-modal-backdrop" role="dialog" aria-modal="true" aria-label="Langfuse 用户透视放大视图" onClick={() => setExpanded(false)}>
          <div className="lf-modal" onClick={(e) => e.stopPropagation()}>
            <header className="lf-modal-header">
              <div className="lf-user-title">
                <Activity size={17} />
                <strong style={{ fontSize: 15 }}>Langfuse 用户透视 · {snapshot?.projectTitle || '当前创意'}</strong>
                {snapshot?.model && <span className="lf-pill">{snapshot.model}</span>}
                <span className="lf-pill is-ok">已启用 {enabledCount}/{totalCount} Skill</span>
              </div>
              <div className="lf-head-actions">
                <button type="button" className="lf-icon-btn" onClick={() => setTab(tab === 'lanes' ? 'skills' : 'lanes')}>
                  {tab === 'lanes' ? <><Sliders size={12} /><span>切换 Skill 热插拔</span></> : <><Activity size={12} /><span>切换执行泳道</span></>}
                </button>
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
            ) : (
              <div className="lf-modal-body">
                <div className="lf-swimlane-board">
                  {LANE_META.map((lane) => {
                    const items = spansByLane.get(lane.id) || [];
                    return (
                      <div key={lane.id} className="lf-swimlane-row">
                        <div className="lf-swimlane-label">
                          <strong><span className="lf-lane-dot" data-lane={lane.id} />{lane.title}</strong>
                          <small>{lane.subtitle} · {items.length}</small>
                        </div>
                        <div className="lf-swimlane-track">
                          {!items.length ? (
                            <span style={{ fontSize: 11.5, opacity: 0.45, padding: '6px 2px' }}>本泳道暂无步骤</span>
                          ) : items.map((span) => (
                            <button
                              key={span.id}
                              type="button"
                              className={`lf-step-card${selectedSpan?.id === span.id ? ' is-selected' : ''}`}
                              onClick={() => setSelectedSpanId(span.id)}
                            >
                              <div className="lf-step-top">
                                <strong title={span.name}>{span.name}</strong>
                                <span className={`lf-pill ${statusClass(span.status)}`}>{formatDuration(span.durationMs)}</span>
                              </div>
                              <div className="lf-step-badges">
                                {span.skillId && <span className="lf-chip is-skill">Skill: {span.skillId}</span>}
                                {span.toolName && <span className="lf-chip is-tool">Tool: {span.toolName}</span>}
                                {span.model && <span className="lf-chip is-model">{span.model}</span>}
                                {span.resolution && <span className="lf-chip">{span.resolution}</span>}
                              </div>
                              {span.prompt && (
                                <p className="lf-skill-summary" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                  {span.prompt}
                                </p>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <aside className="lf-detail-pane" aria-label="步骤节点详情">
                  <SpanDetailView span={selectedSpan} />
                </aside>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
