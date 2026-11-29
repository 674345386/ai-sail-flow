import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { Check, Download, RotateCcw, Search, SlidersHorizontal, Upload } from 'lucide-react';
import ComponentPreviewBoundary from '../ComponentPreviewBoundary';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { comparisonCatalogs, createComparisonTypes, matchesComparisonSearch, type ComparisonCatalog, type ComparisonType } from './catalogs';
import {
  comparisonStorageKey,
  comparisonStyles,
  decodeComparisonSelection,
  isComparisonStyle,
  notifyComparisonSelectionChanged,
  resolveEffectiveCatalog,
  type ComparisonSelection,
  type ComparisonStyle,
} from './preferences';
import '@openuidev/react-ui/components.css';
import '../shadcn.css';
import './shadcn.css';
import './comparison.css';

const emptySelection: ComparisonSelection = { version: 1, defaultCatalog: 'intelligent', selections: {} };

function storedSelection(types: readonly ComparisonType[]) {
  try {
    return decodeComparisonSelection(localStorage.getItem(comparisonStorageKey), types);
  } catch {
    return null;
  }
}

function catalogLabel(catalogId: string | undefined) {
  if (!catalogId) return '未指定';
  return comparisonCatalogs.find(catalog => catalog.id === catalogId)?.label ?? catalogId;
}

function ComparisonPreview({
  catalog,
  type,
  status,
  style,
  onSelectOverride,
}: {
  catalog: ComparisonCatalog;
  type: ComparisonType;
  status: 'override' | 'default' | 'none';
  style: ComparisonStyle;
  onSelectOverride: () => void;
}) {
  const [action, setAction] = useState('');
  const variant = type.variants[catalog.id];
  const { Surface } = catalog;
  const active = status !== 'none';

  function onAction(event: ActionEvent) {
    const local = runLibraryAction(event);
    if (local) {
      void local.then(ok => setAction(ok ? '已复制到剪贴板' : '复制未成功'));
      return;
    }
    setAction(`演示操作：${event.humanFriendlyMessage || event.type}`);
  }

  return (
    <section
      className="lab-compare-preview"
      data-selected={active || undefined}
      data-selection-source={status !== 'none' ? status : undefined}
      aria-label={`${catalog.label} · ${type.label}`}
    >
      <header className="lab-compare-preview-head">
        <div>
          <h4>{catalog.label}</h4>
          <p>{catalog.packageLabel} · {Object.keys(catalog.library.components).length} 个组件</p>
        </div>
        {status === 'override' ? (
          <span className="lab-compare-chosen is-override"><Check size={14} aria-hidden />细项覆盖</span>
        ) : status === 'default' ? (
          <span className="lab-compare-chosen is-default"><Check size={14} aria-hidden />跟随全局</span>
        ) : variant ? (
          <button type="button" className="lab-compare-pick-btn" onClick={onSelectOverride}>设为首选</button>
        ) : null}
      </header>
      {variant?.source ? (
        <ComponentPreviewBoundary>
          <div className="lab-compare-surface">
            <Surface style={style}>
              <Renderer response={variant.source} library={catalog.library} toolProvider={demoTools} onAction={onAction} />
            </Surface>
          </div>
        </ComponentPreviewBoundary>
      ) : (
        <div className="lab-compare-missing">
          <strong>{variant ? '已登记组件' : '暂无同类组件'}</strong>
          <p>{variant ? '该组件等待补充可运行示例。' : '新增实现后可在组件注册表中关联到此类型。'}</p>
        </div>
      )}
      {action && <p className="lab-compare-action" role="status">{action}</p>}
      {variant && (
        <footer className="lab-compare-preview-footer">
          <div className="lab-compare-components" aria-label="相关组件">
            {variant.components.map(name => <code key={name}>{name}</code>)}
          </div>
          {variant.source && <details><summary>查看示例源码</summary><pre>{variant.source}</pre></details>}
        </footer>
      )}
    </section>
  );
}

export default function ComponentComparison() {
  const types = useMemo(() => createComparisonTypes(window.location.origin), []);
  const groups = useMemo(() => [...new Set(types.map(type => type.group))], [types]);
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [onlyOverrides, setOnlyOverrides] = useState(false);
  const [selection, setSelection] = useState<ComparisonSelection>(() => {
    const loaded = storedSelection(types);
    return loaded ? { ...emptySelection, ...loaded } : emptySelection;
  });
  const [notice, setNotice] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const defaultCatalog = selection.defaultCatalog || 'intelligent';
  const overrideIds = useMemo(() => new Set(Object.keys(selection.selections)), [selection.selections]);
  const visible = types.filter(type =>
    matchesComparisonSearch(type, query) && (!onlyOverrides || overrideIds.has(type.id)),
  );
  const active = visible.find(type => type.id === typeId) ?? visible[0];
  const activeResolution = active ? resolveEffectiveCatalog({ ...selection, defaultCatalog }, active) : { catalogId: '', source: 'unset' as const };
  const activeOverride = active ? selection.selections[active.id] ?? '' : '';
  const style = active ? selection.styles?.[active.id] ?? 'original' : 'original';

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === comparisonStorageKey) {
        const loaded = decodeComparisonSelection(event.newValue, types);
        setSelection(loaded ? { ...emptySelection, ...loaded } : emptySelection);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [types]);

  function save(next: ComparisonSelection, feedback = '') {
    setSelection(next);
    try {
      localStorage.setItem(comparisonStorageKey, JSON.stringify(next));
      notifyComparisonSelectionChanged();
      setNotice(feedback);
    } catch {
      setNotice('此浏览器无法保存。可以导出当前配置。');
    }
  }

  function chooseDefaultCatalog(catalogId: string) {
    const current = storedSelection(types) ?? selection;
    save({ ...current, defaultCatalog: catalogId }, `已将全局默认套系切换为「${catalogLabel(catalogId)}」，工作台实时生效。`);
  }

  function choose(type: ComparisonType, catalogId: string) {
    const current = storedSelection(types) ?? selection;
    const selections = { ...current.selections };
    if (catalogId && Object.hasOwn(type.variants, catalogId)) {
      if (catalogId === (current.defaultCatalog || 'intelligent')) {
        delete selections[type.id];
        save({ ...current, selections }, `「${type.label}」与全局默认一致，已恢复跟随全局。`);
        return;
      }
      selections[type.id] = catalogId;
      save({ ...current, selections }, `已将「${type.label}」细项覆盖为「${catalogLabel(catalogId)}」。`);
    } else {
      delete selections[type.id];
      save({ ...current, selections }, `「${type.label}」已恢复跟随全局默认。`);
    }
  }

  function clearAllOverrides() {
    const current = storedSelection(types) ?? selection;
    save({ ...current, selections: {} }, '已清除全部细项覆盖，所有组件跟随全局默认套系。');
  }

  function chooseStyle(type: ComparisonType, value: string) {
    if (!isComparisonStyle(value)) return;
    const current = storedSelection(types) ?? selection;
    const styles = { ...current.styles };
    if (value === 'original') delete styles[type.id];
    else styles[type.id] = value;
    save({ ...current, styles }, '已保存此组件类型的预览样式。');
  }

  function exportSelection() {
    const payload: ComparisonSelection = { ...selection, defaultCatalog };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'component-library-selection.json';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importSelection(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!input) return;
    try {
      const imported = decodeComparisonSelection(await input.text(), types);
      const count = imported ? Object.keys(imported.selections).length + Object.keys(imported.styles ?? {}).length + (imported.defaultCatalog ? 1 : 0) : 0;
      if (!imported || !count) {
        setNotice('文件中没有可用选型。请选择从组件实验室导出的 JSON。');
        return;
      }
      const current = storedSelection(types) ?? selection;
      save({
        version: 1,
        defaultCatalog: imported.defaultCatalog ?? current.defaultCatalog ?? 'intelligent',
        selections: { ...current.selections, ...imported.selections },
        styles: { ...current.styles, ...imported.styles },
      }, `已导入配置（全局默认：${catalogLabel(imported.defaultCatalog ?? current.defaultCatalog ?? 'intelligent')}，细项覆盖 ${Object.keys(imported.selections).length} 项）。`);
    } catch {
      setNotice('读取配置失败，请重新选择 JSON 文件。');
    }
  }

  return (
    <main className="lab-compare" aria-labelledby="component-comparison-heading">
      <header className="lab-compare-header">
        <div>
          <h2 id="component-comparison-heading">组件对照与配置中心</h2>
          <p>{comparisonCatalogs.length} 套组件库（含 shadcn/ui） · {types.length} 类组件 · 全局默认可被细项覆盖</p>
        </div>
        <div className="lab-compare-config">
          <span>细项覆盖 {overrideIds.size} 类</span>
          {overrideIds.size > 0 && (
            <button type="button" className="lab-compare-control" onClick={clearAllOverrides}>
              <RotateCcw size={14} aria-hidden />清除覆盖
            </button>
          )}
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={importSelection} />
          <button type="button" className="lab-compare-control" onClick={() => file.current?.click()}><Upload size={15} aria-hidden />导入</button>
          <button type="button" className="lab-compare-control" onClick={exportSelection}><Download size={15} aria-hidden />导出 JSON</button>
        </div>
      </header>

      <section className="lab-compare-center" aria-label="全局默认组件套系配置">
        <div className="lab-compare-center-title">
          <SlidersHorizontal size={15} aria-hidden />
          <div>
            <strong>全局默认套系</strong>
            <span>决定工作台整体默认渲染哪一套组件；任意细项可在下方单独设为首选覆盖。</span>
          </div>
        </div>
        <div className="lab-compare-kit-pills" role="radiogroup" aria-label="选择全局默认组件套系">
          {comparisonCatalogs.map(catalog => {
            const activeKit = defaultCatalog === catalog.id;
            return (
              <button
                key={catalog.id}
                type="button"
                role="radio"
                aria-checked={activeKit}
                className={`lab-compare-kit-pill${activeKit ? ' is-active' : ''}`}
                onClick={() => chooseDefaultCatalog(catalog.id)}
              >
                {activeKit && <Check size={14} aria-hidden />}
                <span>{catalog.label}</span>
                <small>{catalog.id === 'shadcn' ? 'Zinc 现代风' : catalog.id === 'intelligent' ? '默认内置' : '对照参考'}</small>
              </button>
            );
          })}
        </div>
      </section>

      {notice && <p className="lab-compare-notice" role="status">{notice}</p>}

      <div className="lab-compare-layout">
        <aside className="lab-compare-nav">
          <label className="lab-compare-search">
            <Search size={16} aria-hidden />
            <input value={query} onChange={event => setQuery(event.target.value)} aria-label="搜索组件类型" placeholder="搜索名称、类型或用途" />
          </label>
          <div className="lab-compare-filter-row">
            <button
              type="button"
              className={`lab-compare-filter-chip${!onlyOverrides ? ' is-active' : ''}`}
              onClick={() => setOnlyOverrides(false)}
            >
              全部 ({types.length})
            </button>
            <button
              type="button"
              className={`lab-compare-filter-chip${onlyOverrides ? ' is-active' : ''}`}
              onClick={() => setOnlyOverrides(true)}
            >
              仅看覆盖 ({overrideIds.size})
            </button>
          </div>
          <nav aria-label="组件类型">
            {groups.map(group => {
              const entries = visible.filter(type => type.group === group);
              if (!entries.length) return null;
              return (
                <div className="lab-compare-nav-group" key={group}>
                  <h3>{group}</h3>
                  {entries.map(type => {
                    const overrideId = selection.selections[type.id];
                    return (
                      <button type="button" key={type.id} aria-current={active?.id === type.id ? 'true' : undefined} onClick={() => setTypeId(type.id)}>
                        <span>{type.label}</span>
                        {overrideId && (
                          <span className="lab-compare-override-dot" title={`细项覆盖：${catalogLabel(overrideId)}`}>
                            {overrideId === 'shadcn' ? 'shadcn' : overrideId === 'native' ? '原生' : '默认'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </aside>

        {active ? (
          <section className="lab-compare-detail" aria-labelledby="component-type-heading">
            <div className="lab-compare-type-header">
              <div>
                <h3 id="component-type-heading">{active.label}</h3>
                <p>
                  当前生效：<strong>{catalogLabel(activeResolution.catalogId)}</strong>
                  {activeResolution.source === 'override' ? '（细项首选覆盖）' : activeResolution.source === 'default' ? '（继承全局默认）' : '（该套系暂无对应实现）'}
                </p>
              </div>
              <div className="lab-compare-config">
                <label className="lab-compare-select">
                  <span>细项覆盖</span>
                  <select value={activeOverride} onChange={event => choose(active, event.target.value)}>
                    <option value="">跟随全局（{catalogLabel(defaultCatalog)}）</option>
                    {comparisonCatalogs
                      .filter(catalog => Object.hasOwn(active.variants, catalog.id))
                      .map(catalog => <option key={catalog.id} value={catalog.id}>覆盖为 {catalog.label}</option>)}
                  </select>
                </label>
                <label className="lab-compare-select">
                  <span>预览样式</span>
                  <select value={style} onChange={event => chooseStyle(active, event.target.value)}>
                    {Object.entries(comparisonStyles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              </div>
            </div>

            <div className="lab-compare-previews">
              {comparisonCatalogs
                .filter(catalog => active.group !== '创作流程' || Object.hasOwn(active.variants, catalog.id))
                .map(catalog => {
                  const status = activeResolution.catalogId === catalog.id
                    ? activeResolution.source === 'override' ? 'override' : 'default'
                    : 'none';
                  return (
                    <ComparisonPreview
                      key={`${active.id}:${catalog.id}`}
                      catalog={catalog}
                      type={active}
                      status={status}
                      style={style}
                      onSelectOverride={() => choose(active, catalog.id)}
                    />
                  );
                })}
            </div>
          </section>
        ) : <p className="lab-compare-empty" role="status">{onlyOverrides ? '当前没有细项覆盖，所有组件均跟随全局默认套系。' : '没有匹配的组件。试试「发音」「表格」或 Button。'}</p>}
      </div>
    </main>
  );
}
