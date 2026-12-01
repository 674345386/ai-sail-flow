import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import {
  ArrowLeft,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Layers,
  LayoutGrid,
  PackageCheck,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import ComponentPreviewBoundary from '../ComponentPreviewBoundary';
import { returnFromComponentLibrary } from '../useUrlSync';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { compositionPrograms } from '../intelligent-ui/gallery/composition-programs';
import { programs } from '../intelligent-ui/gallery/programs';
import { toolPrograms } from '../intelligent-ui/gallery/tool-programs';
import { baseComponents, library as defaultIntelligentLibrary } from '../intelligent-ui/library';
import { comparisonCatalogs, createComparisonTypes, type ComparisonType } from './catalogs';
import {
  comparisonChangeEvent,
  comparisonStorageKey,
  comparisonStyles,
  decodeComparisonSelection,
  notifyComparisonSelectionChanged,
  type ComparisonSelection,
  type ComparisonStyle,
} from './preferences';
import { comparisonSamples } from './samples';
import { officialShadcnInventory } from './shadcn-inventory';
import { buildMixedRuntimeLibrary, shadcnRuntimeLibrary } from './shadcn-kit';
import 'katex/dist/katex.min.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../shadcn.css';
import './shadcn.css';
import '../intelligent-ui/components/theme.css';
import '../intelligent-ui/components/components.css';
import '../intelligent-ui/components/map/map.css';
import './studio.css';

const ComponentComparison = lazy(() => import('./ComponentComparison'));

type StudioView = 'playground' | 'comparison' | 'inventory';
type PlaygroundDisplay = 'configured' | 'split' | 'code';

const defaultSelection: ComparisonSelection = {
  version: 1,
  defaultCatalog: 'intelligent',
  selections: {},
};

const programGroups = [
  { label: '完整交互应用（多组件组合）', items: toolPrograms },
  { label: '组合式回答示例', items: compositionPrograms },
  { label: '基础能力演示', items: programs },
] as const;

const allPrograms = [...toolPrograms, ...compositionPrograms, ...programs];

function readStoredSelection(types: readonly ComparisonType[]): ComparisonSelection {
  try {
    const loaded = decodeComparisonSelection(localStorage.getItem(comparisonStorageKey), types);
    return loaded ? { ...defaultSelection, ...loaded } : defaultSelection;
  } catch {
    return defaultSelection;
  }
}

function catalogLabel(id: string | undefined) {
  return comparisonCatalogs.find(c => c.id === id)?.label ?? 'Open Intelligent UI';
}

function extractComponentNames(source: string): string[] {
  const registered = new Set(baseComponents.map(c => c.name));
  const found = new Set<string>();
  for (const match of source.matchAll(/\b([A-Z]\w*)\s*\(/g)) {
    if (registered.has(match[1])) found.add(match[1]);
  }
  return [...found];
}

export default function ComponentStudio({ workspaceHref }: { workspaceHref: string }) {
  const types = useMemo(() => createComparisonTypes(window.location.origin), []);
  const [view, setView] = useState<StudioView>('playground');
  const [selection, setSelection] = useState<ComparisonSelection>(() => readStoredSelection(types));
  const [previewTheme, setPreviewTheme] = useState<ComparisonStyle>('original');
  const [toast, setToast] = useState('');
  const [programId, setProgramId] = useState(toolPrograms.find(p => p.id === 'bill')?.id ?? allPrograms[0].id);
  const [programQuery, setProgramQuery] = useState('');
  const [playgroundDisplay, setPlaygroundDisplay] = useState<PlaygroundDisplay>('configured');
  const [invQuery, setInvQuery] = useState('');
  const [invFilter, setInvFilter] = useState<'all' | 'wired' | 'ready'>('all');
  const [actionMsg, setActionMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const defaultCatalog = selection.defaultCatalog || 'intelligent';
  const overrideCount = Object.keys(selection.selections).length;

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => {
    const sync = () => setSelection(readStoredSelection(types));
    const onStorage = (event: StorageEvent) => {
      if (event.key === comparisonStorageKey) sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(comparisonChangeEvent, sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(comparisonChangeEvent, sync);
      window.clearTimeout(toastTimer.current);
    };
  }, [types]);

  function commitSelection(next: ComparisonSelection, message: string) {
    setSelection(next);
    try {
      localStorage.setItem(comparisonStorageKey, JSON.stringify(next));
      notifyComparisonSelectionChanged();
      showToast(message);
    } catch {
      showToast('本地存储不可用，请使用导出 JSON 保存配置。');
    }
  }

  function setGlobalCatalog(catalogId: string) {
    const current = readStoredSelection(types);
    commitSelection(
      { ...current, defaultCatalog: catalogId },
      `全局默认套系已切换为「${catalogLabel(catalogId)}」，主工作台与实验室已实时同步。`,
    );
  }

  function clearOverrides() {
    const current = readStoredSelection(types);
    commitSelection({ ...current, selections: {} }, '已清除全部细项覆盖，全部组件跟随全局默认套系。');
  }

  function exportJson() {
    const payload: ComparisonSelection = { ...selection, defaultCatalog };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'component-library-selection.json';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importJson(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!input) return;
    try {
      const imported = decodeComparisonSelection(await input.text(), types);
      if (!imported) {
        showToast('JSON 格式无效，请选择配置中心导出的配置文件。');
        return;
      }
      const current = readStoredSelection(types);
      commitSelection(
        {
          version: 1,
          defaultCatalog: imported.defaultCatalog ?? current.defaultCatalog ?? 'intelligent',
          selections: { ...current.selections, ...imported.selections },
          styles: { ...current.styles, ...imported.styles },
        },
        `已导入配置（全局默认：${catalogLabel(imported.defaultCatalog ?? current.defaultCatalog)}，细项覆盖 ${Object.keys(imported.selections).length} 项）。`,
      );
    } catch {
      showToast('读取 JSON 失败，请重试。');
    }
  }

  // Map component name -> comparison typeId for quick per-component override pills
  const componentToTypeId = useMemo(() => {
    const map = new Map<string, string>();
    for (const sample of comparisonSamples(window.location.origin)) {
      for (const name of sample.variants.intelligent?.components ?? []) {
        if (!map.has(name)) map.set(name, sample.id);
      }
    }
    for (const comp of baseComponents) {
      if (!map.has(comp.name)) map.set(comp.name, `component:${comp.name}`);
    }
    return map;
  }, []);

  const configuredLibrary = useMemo(() => {
    const typeToComponents = new Map<string, readonly string[]>();
    for (const sample of comparisonSamples(window.location.origin)) {
      const names = sample.variants.intelligent?.components ?? [];
      if (names.length) typeToComponents.set(sample.id, names);
    }
    const componentOverrides: Record<string, string> = {};
    for (const [typeId, catalogId] of Object.entries(selection.selections || {})) {
      const names = typeToComponents.get(typeId) ?? (typeId.startsWith('component:') ? [typeId.slice('component:'.length)] : []);
      for (const name of names) componentOverrides[name] = catalogId;
    }
    return {
      library: buildMixedRuntimeLibrary(defaultCatalog, componentOverrides),
      componentOverrides,
    };
  }, [defaultCatalog, selection.selections]);

  function toggleComponentOverride(compName: string) {
    const typeId = componentToTypeId.get(compName);
    if (!typeId) return;
    const current = readStoredSelection(types);
    const selections = { ...current.selections };
    const effectiveKit = configuredLibrary.componentOverrides[compName] ?? (defaultCatalog === 'shadcn' ? 'shadcn' : 'intelligent');
    const nextKit = effectiveKit === 'shadcn' ? 'intelligent' : 'shadcn';
    if (nextKit === (current.defaultCatalog || 'intelligent')) {
      delete selections[typeId];
      commitSelection({ ...current, selections }, `「${compName}」已恢复跟随全局默认（${catalogLabel(nextKit)}）。`);
    } else {
      selections[typeId] = nextKit;
      commitSelection({ ...current, selections }, `已将「${compName}」细项覆盖为「${catalogLabel(nextKit)}」。`);
    }
  }

  const currentProgram = allPrograms.find(p => p.id === programId) ?? allPrograms[0];
  const usedComponents = useMemo(() => extractComponentNames(currentProgram.code), [currentProgram.code]);
  const interactiveUsed = useMemo(
    () => usedComponents.filter(name => ['Card', 'Button', 'IconButton', 'Badge', 'Table', 'Input', 'TextArea', 'Select', 'Checkbox', 'RadioGroup', 'Slider', 'SegmentedControl', 'Divider', 'Chart', 'Map', 'Timer', 'Flashcard', 'Quote'].includes(name)),
    [usedComponents],
  );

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

  return (
    <div className="studio-shell">
      <header className="studio-topbar">
        <div className="studio-topbar-inner">
          <div className="studio-brand">
            <div className="studio-brand-mark" aria-hidden>UI</div>
            <div>
              <h1>组件实验室与配置中心</h1>
              <p>AI Creative Lab · 整页实景 · 3 套组件对照 · 63 个官方 shadcn/ui</p>
            </div>
          </div>

          <nav className="studio-tabs" aria-label="实验室视图">
            <button
              type="button"
              className={`studio-tab${view === 'playground' ? ' is-active' : ''}`}
              onClick={() => setView('playground')}
            >
              <Sparkles size={15} aria-hidden />
              <span>整页实景实验室</span>
            </button>
            <button
              type="button"
              className={`studio-tab${view === 'comparison' ? ' is-active' : ''}`}
              onClick={() => setView('comparison')}
            >
              <Columns2 size={15} aria-hidden />
              <span>原子对照与覆盖</span>
              <span className="studio-tab-badge">{types.length}</span>
            </button>
            <button
              type="button"
              className={`studio-tab${view === 'inventory' ? ' is-active' : ''}`}
              onClick={() => setView('inventory')}
            >
              <PackageCheck size={15} aria-hidden />
              <span>官方 shadcn/ui 库</span>
              <span className="studio-tab-badge">{officialShadcnInventory.length}</span>
            </button>
          </nav>

          <a className="studio-back-link" href={workspaceHref} onClick={returnFromComponentLibrary}>
            <ArrowLeft size={14} aria-hidden />
            <span>返回工作区</span>
          </a>
        </div>
      </header>

      <section className="studio-config-bar" aria-label="全局组件套系配置中心">
        <div className="studio-config-bar-inner">
          <div className="studio-config-group">
            <span className="studio-config-label">全局默认套系</span>
            <div className="studio-kit-switch" role="radiogroup" aria-label="全局默认套系">
              {comparisonCatalogs.map(catalog => {
                const active = defaultCatalog === catalog.id;
                return (
                  <button
                    key={catalog.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`studio-kit-btn${active ? ' is-active' : ''}`}
                    onClick={() => setGlobalCatalog(catalog.id)}
                  >
                    {active && <Check size={13} aria-hidden />}
                    <span>{catalog.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="studio-config-label" style={{ marginLeft: 8 }}>预览主题</span>
            <div className="studio-theme-switch" role="radiogroup" aria-label="预览主题">
              {(Object.entries(comparisonStyles) as [ComparisonStyle, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={previewTheme === key}
                  className={`studio-theme-btn${previewTheme === key ? ' is-active' : ''}`}
                  onClick={() => setPreviewTheme(key)}
                >
                  {label === '原库样式' ? '浅色' : label}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-config-actions">
            <span className={`studio-override-pill${overrideCount > 0 ? ' has-overrides' : ''}`}>
              <Layers size={13} aria-hidden />
              细项覆盖 {overrideCount} 类
            </span>
            {overrideCount > 0 && (
              <button type="button" className="studio-action-btn" onClick={clearOverrides}>
                <RotateCcw size={13} aria-hidden />
                清除覆盖
              </button>
            )}
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importJson} />
            <button type="button" className="studio-action-btn" onClick={() => fileRef.current?.click()}>
              <Upload size={13} aria-hidden />
              导入
            </button>
            <button type="button" className="studio-action-btn" onClick={exportJson}>
              <Download size={13} aria-hidden />
              导出 JSON
            </button>
          </div>
        </div>
        {toast && <div className="studio-toast" role="status">{toast}</div>}
      </section>

      <main className="studio-main">
        {view === 'playground' && (
          <div className="studio-playground">
            <aside className="studio-sidebar">
              <label className="studio-search">
                <Search size={14} aria-hidden />
                <input
                  value={programQuery}
                  onChange={e => setProgramQuery(e.target.value)}
                  placeholder="搜索整页示例（如 Split、Map）"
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
                  <div className="studio-kit-switch" role="tablist" aria-label="预览模式">
                    <button
                      type="button"
                      className={`studio-kit-btn${playgroundDisplay === 'configured' ? ' is-active' : ''}`}
                      onClick={() => setPlaygroundDisplay('configured')}
                    >
                      <LayoutGrid size={13} aria-hidden />
                      当前配置实景
                    </button>
                    <button
                      type="button"
                      className={`studio-kit-btn${playgroundDisplay === 'split' ? ' is-active' : ''}`}
                      onClick={() => setPlaygroundDisplay('split')}
                    >
                      <Columns2 size={13} aria-hidden />
                      双栏对比
                    </button>
                    <button
                      type="button"
                      className={`studio-kit-btn${playgroundDisplay === 'code' ? ' is-active' : ''}`}
                      onClick={() => setPlaygroundDisplay('code')}
                    >
                      <Code2 size={13} aria-hidden />
                      源码
                    </button>
                  </div>
                </div>

                {interactiveUsed.length > 0 && (
                  <div className="studio-stage-pills">
                    <span className="studio-stage-pills-label">本页核心组件（点击即时切换细项覆盖）：</span>
                    {interactiveUsed.map(name => {
                      const effective = configuredLibrary.componentOverrides[name] ?? (defaultCatalog === 'shadcn' ? 'shadcn' : 'intelligent');
                      const isOverridden = Object.hasOwn(configuredLibrary.componentOverrides, name);
                      return (
                        <button
                          key={name}
                          type="button"
                          className={`studio-comp-chip${effective === 'shadcn' ? ' is-shadcn' : ''}`}
                          onClick={() => toggleComponentOverride(name)}
                          title={`点击切换 ${name} 为 ${effective === 'shadcn' ? 'Open Intelligent UI' : 'shadcn/ui'}`}
                        >
                          <span>{name}</span>
                          <small>{effective === 'shadcn' ? 'shadcn' : 'IUI'}{isOverridden ? ' · 覆盖' : ''}</small>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {actionMsg && (
                <div className="studio-toast" style={{ borderRadius: 8, border: '1px solid #dcfce7' }} role="status">
                  {actionMsg}
                </div>
              )}

              {playgroundDisplay === 'code' ? (
                <div className="studio-canvas-card">
                  <div className="studio-canvas-bar">
                    <strong>OpenUI Lang 源码</strong>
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
              ) : playgroundDisplay === 'split' ? (
                <div className="studio-stage-grid is-split">
                  <div className="studio-canvas-card">
                    <div className="studio-canvas-bar">
                      <strong>Open Intelligent UI</strong>
                      <span>Creative Lab 默认组件库</span>
                    </div>
                    <div className={`studio-canvas-body intelligent-ui-surface`} data-theme={resolvedThemeAttr}>
                      <ComponentPreviewBoundary>
                        <Renderer
                          key={`iui:${currentProgram.id}`}
                          response={currentProgram.code}
                          library={defaultIntelligentLibrary}
                          toolProvider={demoTools}
                          onAction={handleAction}
                        />
                      </ComponentPreviewBoundary>
                    </div>
                  </div>
                  <div className="studio-canvas-card">
                    <div className="studio-canvas-bar">
                      <strong>shadcn/ui (base-nova)</strong>
                      <span>ui.shadcn.com 官方组件</span>
                    </div>
                    <div
                      className={`studio-canvas-body lab-compare-shadcn intelligent-ui-surface${darkClass}`}
                      data-ui-kit="shadcn"
                      data-theme={resolvedThemeAttr}
                    >
                      <ComponentPreviewBoundary>
                        <Renderer
                          key={`shadcn:${currentProgram.id}`}
                          response={currentProgram.code}
                          library={shadcnRuntimeLibrary}
                          toolProvider={demoTools}
                          onAction={handleAction}
                        />
                      </ComponentPreviewBoundary>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="studio-stage-grid">
                  <div className="studio-canvas-card">
                    <div className="studio-canvas-bar">
                      <strong>当前生效渲染 · 全局默认：{catalogLabel(defaultCatalog)}</strong>
                      <span>{overrideCount > 0 ? `已应用 ${overrideCount} 项细项覆盖（与主工作台完全一致）` : '全部组件跟随全局默认（与主工作台完全一致）'}</span>
                    </div>
                    <div
                      className={`studio-canvas-body intelligent-ui-surface${defaultCatalog === 'shadcn' ? ' lab-compare-shadcn' : ''}${darkClass}`}
                      data-ui-kit={defaultCatalog === 'shadcn' ? 'shadcn' : undefined}
                      data-theme={resolvedThemeAttr}
                    >
                      <ComponentPreviewBoundary>
                        <Renderer
                          key={`cfg:${currentProgram.id}:${defaultCatalog}:${JSON.stringify(selection.selections)}`}
                          response={currentProgram.code}
                          library={configuredLibrary.library}
                          toolProvider={demoTools}
                          onAction={handleAction}
                        />
                      </ComponentPreviewBoundary>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {view === 'comparison' && (
          <Suspense fallback={<div className="studio-canvas-card"><div className="studio-canvas-body">正在加载原子组件对照…</div></div>}>
            <ComponentComparison />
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
                          onClick={() => setView('comparison')}
                        >
                          去对照 / 覆盖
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
    </div>
  );
}
