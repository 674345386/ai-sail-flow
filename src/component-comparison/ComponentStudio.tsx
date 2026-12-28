import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { ArrowLeft, Columns3, Copy, Download, PackageCheck, Search, Sparkles } from 'lucide-react';
import { INTELLIGENT_UI_SCHEMES } from '../../shared/agent-presentation';
import { readStoredAdminToken, useUIScheme } from '../useUIScheme';
import { SchemeContext, SchemeHeader } from './SchemeHeader';
import ComponentPreviewBoundary from '../ComponentPreviewBoundary';
import { returnFromComponentLibrary } from '../useUrlSync';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { compositionPrograms } from '../intelligent-ui/gallery/composition-programs';
import { programs } from '../intelligent-ui/gallery/programs';
import { toolPrograms } from '../intelligent-ui/gallery/tool-programs';
import { createComparisonTypes } from './catalogs';
import { atomicA2uiExample } from './a2ui-examples';
import { comparisonStyles, legacyPreferenceBackup, type ComparisonStyle } from './preferences';
import { officialShadcnInventory } from './shadcn-inventory';
import { openUIRuntime } from './openui-runtime';
import 'katex/dist/katex.min.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../shadcn.css';
import './shadcn.css';
import '../intelligent-ui/components/theme.css';
import '../intelligent-ui/components/components.css';
import '../intelligent-ui/components/map/map.css';
import './studio.css';
import './assistant.css';

const A2uiPreview = lazy(() => import('./A2uiPreview'));
const ComponentComparison = lazy(() => import('./ComponentComparison'));

type StudioView = 'playground' | 'comparison' | 'inventory' | 'reference';
const previewModes = [
  { id: 'all', label: '全部对比' },
  ...INTELLIGENT_UI_SCHEMES,
  { id: 'split', label: '双栏对比' },
  { id: 'code', label: '源码' },
] as const;
type PlaygroundDisplay = typeof previewModes[number]['id'];

const programGroups = [
  { label: '完整交互应用（多组件组合）', items: toolPrograms },
  { label: '组合式回答示例', items: compositionPrograms },
  { label: '基础能力演示', items: programs },
] as const;

const allPrograms = [...toolPrograms, ...compositionPrograms, ...programs];

export default function ComponentStudio({ workspaceHref, isAdmin }: { workspaceHref: string; isAdmin: boolean }) {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const allTypes = useMemo(() => createComparisonTypes(window.location.origin), []);
  const types = useMemo(() => allTypes.filter(type =>
    type.variants.intelligent || type.variants.shadcn || type.variants['assistant-ui'] || atomicA2uiExample(type),
  ), [allTypes]);
  const nativeTypes = useMemo(() => allTypes.filter(type => type.variants.native), [allTypes]);
  const [view, setView] = useState<StudioView>(params.get('preview') === 'atomic' ? 'comparison' : 'playground');
  const [initialType, setInitialType] = useState<string>();
  const [backup] = useState(legacyPreferenceBackup);
  const admin = useUIScheme(isAdmin || readStoredAdminToken() ? 'preview' : 'off');
  const fromAdmin = params.get('from') === 'admin' && !!admin.config;
  const resources = view === 'inventory' || view === 'reference';
  const [previewTheme, setPreviewTheme] = useState<ComparisonStyle>('original');
  const [toast, setToast] = useState('');
  const [programId, setProgramId] = useState(toolPrograms.find(p => p.id === 'bill')?.id ?? allPrograms[0].id);
  const [programQuery, setProgramQuery] = useState('');
  const [playgroundDisplay, setPlaygroundDisplay] = useState<PlaygroundDisplay>(() => {
    const mode = params.get('preview');
    return previewModes.find(item => item.id === mode)?.id ?? 'all';
  });
  const [invQuery, setInvQuery] = useState('');
  const [invFilter, setInvFilter] = useState<'all' | 'wired' | 'ready'>('all');
  const [actionMsg, setActionMsg] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  const showTheme = view !== 'inventory' && (view !== 'playground' || playgroundDisplay !== 'code');
  const visibleSchemes = INTELLIGENT_UI_SCHEMES.filter(({ id }) =>
    playgroundDisplay === 'all' || (playgroundDisplay === 'split' && (id === 'openui' || id === 'shadcn')) || playgroundDisplay === id,
  );

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function exportBackup() {
    if (!backup) return;
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'component-library-selection.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const currentProgram = allPrograms.find(p => p.id === programId) ?? allPrograms[0];
  const handleAction = (event: ActionEvent) => {
    const local = runLibraryAction(event);
    if (local) {
      void local.then(ok => setActionMsg(ok ? '已复制到剪贴板' : '复制失败'));
      return;
    }
    setActionMsg(`演示交互：${event.humanFriendlyMessage || event.type}`);
  };

  const resolvedThemeAttr = previewTheme === 'original' ? 'light' : previewTheme;
  const darkClass = previewTheme === 'dark' ? ' dark' : '';

  const wiredCount = officialShadcnInventory.filter(item => item.openuiNames?.length).length;
  const filteredInventory = officialShadcnInventory.filter(item => {
    if (invFilter === 'wired' && !item.openuiNames?.length) return false;
    if (invFilter === 'ready' && item.openuiNames?.length) return false;
    const q = invQuery.trim().toLowerCase();
    if (!q) return true;
    return [item.name, item.id, item.category, item.note, ...(item.openuiNames ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const a2uiPreview = (
    <ComponentPreviewBoundary key={currentProgram.id}>
      <Suspense fallback={<div className="studio-preview-note" role="status">正在加载 A2UI…</div>}>
        <A2uiPreview
          example={currentProgram}
          mode={playgroundDisplay === 'code' ? 'code' : 'page'}
          theme={previewTheme}
          onShowBill={() => setProgramId('bill')}
        />
      </Suspense>
    </ComponentPreviewBoundary>
  );

  return (
    <div className="studio-shell">
      <header className="studio-topbar">
        <div className="studio-topbar-inner">
          <div className="studio-brand">
            <div className="studio-brand-mark" aria-hidden>UI</div>
            <div>
              <h1>组件实验室</h1>
              <p>{admin.config ? '全站默认方案从下一轮回答起生效' : 'Intelligent UI 方案预览'}</p>
            </div>
          </div>

          <nav className="studio-tabs" aria-label="实验室视图">
            <button
              type="button"
              className={`studio-tab${view === 'playground' ? ' is-active' : ''}`}
              onClick={() => setView('playground')}
            >
              <Sparkles size={15} aria-hidden />
              <span>整页预览</span>
            </button>
            <button
              type="button"
              className={`studio-tab${view === 'comparison' ? ' is-active' : ''}`}
              onClick={() => setView('comparison')}
            >
              <Columns3 size={15} aria-hidden />
              <span>组件对照</span>
              <span className="studio-tab-badge">{types.length}</span>
            </button>
            <button
              type="button"
              className={`studio-tab${resources ? ' is-active' : ''}`}
              onClick={() => setView('inventory')}
            >
              <PackageCheck size={15} aria-hidden />
              <span>组件资料</span>
            </button>
          </nav>

          <div className="studio-config-group">
            {showTheme && (
              <label className="studio-theme-picker">
                预览主题
                <select value={previewTheme} onChange={event => setPreviewTheme(event.target.value as ComparisonStyle)}>
                  {Object.entries(comparisonStyles).map(([key, label]) =>
                    <option key={key} value={key}>{label}</option>,
                  )}
                </select>
              </label>
            )}
            <a className="studio-back-link" href={fromAdmin ? '/admin/flags' : workspaceHref} onClick={fromAdmin ? undefined : returnFromComponentLibrary}>
              <ArrowLeft size={14} aria-hidden />
              <span>{fromAdmin ? '返回后台' : '返回工作区'}</span>
            </a>
          </div>
        </div>
      </header>

      {admin.error && <div className="studio-scheme-error" role="alert">{admin.error}</div>}
      {toast && <div className="studio-save-notice" role="status">{toast}</div>}

      <SchemeContext.Provider value={admin}>
      <main className={`studio-main${view === 'comparison' || (view === 'playground' && playgroundDisplay === 'all') ? ' is-all' : ''}`}>
        {view === 'playground' && (
          <div className="studio-playground">
            <aside className="studio-sidebar">
              <label className="studio-search">
                <Search size={14} aria-hidden />
                <input
                  value={programQuery}
                  onChange={e => setProgramQuery(e.target.value)}
                  placeholder="搜索整页示例"
                  aria-label="搜索整页示例"
                />
              </label>
              <div className="studio-nav-scroll">
                {programGroups.map(group => {
                  const q = programQuery.trim().toLowerCase();
                  const items = group.items.filter(item =>
                    !q || `${item.title} ${item.note} ${item.id}`.toLowerCase().includes(q),
                  );
                  if (!items.length) return null;
                  return (
                    <div className="studio-nav-group" key={group.label}>
                      <h3>{group.label}</h3>
                      {items.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          className={`studio-nav-item${currentProgram.id === item.id ? ' is-active' : ''}`}
                          onClick={() => { setProgramId(item.id); setActionMsg(''); }}
                        >
                          <span>{item.title}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </aside>

            <section className="studio-stage" aria-label={currentProgram.title}>
              <div className="studio-stage-head">
                <div className="studio-stage-head-top">
                  <div>
                    <h2>{currentProgram.title}</h2>
                    <p>{currentProgram.note}</p>
                  </div>
                  <label className="studio-theme-picker">
                    预览方式
                    <select
                      value={playgroundDisplay}
                      onChange={event => {
                        setPlaygroundDisplay(event.target.value as PlaygroundDisplay);
                        setActionMsg('');
                      }}
                    >
                      {previewModes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {actionMsg && (
                <div className="studio-toast" style={{ borderRadius: 8, border: '1px solid #dcfce7' }} role="status">
                  {actionMsg}
                </div>
              )}

              {playgroundDisplay === 'code' ? (
                <div className="studio-stage-grid is-split">
                  <div className="studio-canvas-card">
                    <div className="studio-canvas-bar">
                      <strong>{INTELLIGENT_UI_SCHEMES.filter(({ id }) => id !== 'a2ui').map(item => item.label).join(' / ')}</strong>
                      <button
                        type="button"
                        className="studio-action-btn"
                        onClick={() => {
                          void navigator.clipboard?.writeText(currentProgram.code).then(() => showToast('已复制 OpenUI 源码。'));
                        }}
                      >
                        <Copy size={13} aria-hidden />
                        复制源码
                      </button>
                    </div>
                    <pre className="studio-code-pre">{currentProgram.code}</pre>
                  </div>
                  {a2uiPreview}
                </div>
              ) : (
                <div className={`studio-stage-grid is-${playgroundDisplay}`}>
                  {visibleSchemes.map(({ id, label }) => {
                    if (id === 'a2ui') return a2uiPreview;
                    const shadcn = id === 'shadcn';
                    return (
                      <section key={id} className="studio-canvas-card" aria-label={label}>
                        <SchemeHeader id={id} />
                        <div
                          className={`studio-canvas-body intelligent-ui-surface${shadcn ? ' lab-compare-shadcn' + darkClass : ''}`}
                          data-ui-kit={id === 'openui' ? undefined : id}
                          data-no-i18n
                          data-theme={resolvedThemeAttr}
                        >
                          <ComponentPreviewBoundary key={currentProgram.id}>
                            <Renderer
                              response={currentProgram.code}
                              library={openUIRuntime(id)}
                              toolProvider={demoTools}
                              onAction={handleAction}
                            />
                          </ComponentPreviewBoundary>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {resources && (
          <div className="studio-inventory-head">
            <div className="studio-kit-switch">
              <button type="button" className={`studio-kit-btn${view === 'inventory' ? ' is-active' : ''}`} onClick={() => setView('inventory')}>
                shadcn/ui 组件清单
              </button>
              <button type="button" className={`studio-kit-btn${view === 'reference' ? ' is-active' : ''}`} onClick={() => setView('reference')}>
                原生 OpenUI 参考
              </button>
            </div>
            {backup && <button type="button" className="studio-action-btn" onClick={exportBackup}>
              <Download size={13} aria-hidden />导出旧版偏好
            </button>}
          </div>
        )}

        {(view === 'comparison' || view === 'reference') && (
          <Suspense fallback={<p role="status">正在加载组件…</p>}>
            <ComponentComparison
              key={view}
              types={view === 'reference' ? nativeTypes : types}
              reference={view === 'reference'}
              initialType={initialType}
              previewTheme={previewTheme}
            />
          </Suspense>
        )}

        {view === 'inventory' && (
          <section aria-label="官方 shadcn/ui 资产库">
            <div className="studio-inventory-head">
              <div>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>官方 shadcn/ui 资产库（base-nova）</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#52525b' }}>
                  共 {officialShadcnInventory.length} 个官方组件源码位于 <code>src/components/ui/</code>，其中 <strong>{wiredCount}</strong> 个已接入 OpenUI 运行时，其余 <strong>{officialShadcnInventory.length - wiredCount}</strong> 个已安装就绪可随时扩展。
                </p>
              </div>
              <div className="studio-config-group">
                <label className="studio-search" style={{ width: 240 }}>
                  <Search size={14} aria-hidden />
                  <input
                    value={invQuery}
                    onChange={e => setInvQuery(e.target.value)}
                    placeholder="搜索组件名、分类或用途"
                    aria-label="搜索官方 shadcn/ui 组件"
                  />
                </label>
                <div className="studio-kit-switch">
                  <button type="button" className={`studio-kit-btn${invFilter === 'all' ? ' is-active' : ''}`} onClick={() => setInvFilter('all')}>
                    全部 ({officialShadcnInventory.length})
                  </button>
                  <button type="button" className={`studio-kit-btn${invFilter === 'wired' ? ' is-active' : ''}`} onClick={() => setInvFilter('wired')}>
                    已接入 ({wiredCount})
                  </button>
                  <button type="button" className={`studio-kit-btn${invFilter === 'ready' ? ' is-active' : ''}`} onClick={() => setInvFilter('ready')}>
                    待扩展 ({officialShadcnInventory.length - wiredCount})
                  </button>
                </div>
              </div>
            </div>

            <div className="studio-inventory-grid">
              {filteredInventory.map(item => {
                const wired = Boolean(item.openuiNames?.length);
                return (
                  <article key={item.id} className={`studio-inv-card${wired ? ' is-wired' : ''}`}>
                    <div className="studio-inv-card-top">
                      <h4>{item.name}</h4>
                      <span className={`studio-inv-badge ${wired ? 'is-wired' : 'is-ready'}`}>
                        {wired ? '已接入运行时' : item.category}
                      </span>
                    </div>
                    <p>{item.note}</p>
                    {wired && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {item.openuiNames!.map(name => (
                          <code key={name} style={{ fontSize: 11, padding: '1px 6px', borderRadius: 4, background: '#ecfdf5', color: '#065f46' }}>
                            OpenUI: {name}
                          </code>
                        ))}
                      </div>
                    )}
                    <div className="studio-inv-meta">
                      <code>{item.file.replace('src/components/ui/', '')}</code>
                      {wired && (
                        <button
                          type="button"
                          className="studio-inv-jump"
                          onClick={() => { setInitialType(item.compareTypeId); setView('comparison'); }}
                        >
                          查看对照
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>
      </SchemeContext.Provider>
    </div>
  );
}
