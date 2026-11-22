import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { Check, Download, Search, Upload } from 'lucide-react';
import ComponentPreviewBoundary from '../ComponentPreviewBoundary';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { comparisonCatalogs, createComparisonTypes, matchesComparisonSearch, type ComparisonCatalog, type ComparisonType } from './catalogs';
import { comparisonStorageKey, decodeComparisonSelection, type ComparisonSelection } from './preferences';
import '@openuidev/react-ui/components.css';
import './comparison.css';

const emptySelection: ComparisonSelection = { version: 1, selections: {} };

function storedSelection(types: readonly ComparisonType[]) {
  try {
    return decodeComparisonSelection(localStorage.getItem(comparisonStorageKey), types);
  } catch {
    return null;
  }
}

function ComparisonPreview({ catalog, type, selected }: { catalog: ComparisonCatalog; type: ComparisonType; selected: boolean }) {
  const [action, setAction] = useState('');
  const variant = type.variants[catalog.id];
  const { Surface } = catalog;

  function onAction(event: ActionEvent) {
    const local = runLibraryAction(event);
    if (local) {
      void local.then(ok => setAction(ok ? '已复制到剪贴板' : '复制未成功'));
      return;
    }
    setAction(`演示操作：${event.humanFriendlyMessage || event.type}`);
  }

  return (
    <section className="lab-compare-preview" data-selected={selected || undefined} aria-label={`${catalog.label} · ${type.label}`}>
      <header className="lab-compare-preview-head">
        <div>
          <h4>{catalog.label}</h4>
          <p>{catalog.packageLabel} · {Object.keys(catalog.library.components).length} 个组件</p>
        </div>
        {selected && <span className="lab-compare-chosen"><Check size={14} aria-hidden />已选</span>}
      </header>
      {variant?.source ? (
        <ComponentPreviewBoundary>
          <div className="lab-compare-surface">
            <Surface>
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
  const [selection, setSelection] = useState(() => storedSelection(types) ?? emptySelection);
  const [notice, setNotice] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const visible = types.filter(type => matchesComparisonSearch(type, query));
  const active = visible.find(type => type.id === typeId) ?? visible[0];
  const selected = active ? selection.selections[active.id] ?? '' : '';
  const selectedCount = Object.keys(selection.selections).length;

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === comparisonStorageKey) setSelection(decodeComparisonSelection(event.newValue, types) ?? emptySelection);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [types]);

  function save(next: ComparisonSelection, feedback = '') {
    setSelection(next);
    try {
      localStorage.setItem(comparisonStorageKey, JSON.stringify(next));
      setNotice(feedback);
    } catch {
      setNotice('此浏览器无法保存。可以导出当前配置。');
    }
  }

  function choose(type: ComparisonType, catalogId: string) {
    const selections = { ...(storedSelection(types) ?? selection).selections };
    if (Object.hasOwn(type.variants, catalogId)) selections[type.id] = catalogId;
    else delete selections[type.id];
    save({ version: 1, selections }, catalogId ? '已保存本地选型。' : '已清除此类型的选型。');
  }

  function exportSelection() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(selection, null, 2) + '\n'], { type: 'application/json' }));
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
      const count = Object.keys(imported?.selections ?? {}).length;
      if (!imported || !count) {
        setNotice('文件中没有可用选型。请选择从组件实验室导出的 JSON。');
        return;
      }
      const current = storedSelection(types) ?? selection;
      save({ version: 1, selections: { ...current.selections, ...imported.selections } }, `已导入 ${count} 类选型。`);
    } catch {
      setNotice('读取配置失败，请重新选择 JSON 文件。');
    }
  }

  return (
    <main className="lab-compare" aria-labelledby="component-comparison-heading">
      <header className="lab-compare-header">
        <div>
          <h2 id="component-comparison-heading">组件对照</h2>
          <p>{comparisonCatalogs.length} 套组件库 · {types.length} 类组件</p>
        </div>
        <div className="lab-compare-config">
          <span>本地选型 · 已配置 {selectedCount} 类</span>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={importSelection} />
          <button type="button" className="lab-compare-control" onClick={() => file.current?.click()}><Upload size={15} aria-hidden />导入</button>
          <button type="button" className="lab-compare-control" onClick={exportSelection}><Download size={15} aria-hidden />导出 JSON</button>
        </div>
      </header>
      {notice && <p className="lab-compare-notice" role="status">{notice}</p>}

      <div className="lab-compare-layout">
        <aside className="lab-compare-nav">
          <label className="lab-compare-search">
            <Search size={16} aria-hidden />
            <input value={query} onChange={event => setQuery(event.target.value)} aria-label="搜索组件类型" placeholder="搜索名称、类型或用途" />
          </label>
          <nav aria-label="组件类型">
            {groups.map(group => {
              const entries = visible.filter(type => type.group === group);
              if (!entries.length) return null;
              return (
                <div className="lab-compare-nav-group" key={group}>
                  <h3>{group}</h3>
                  {entries.map(type => (
                    <button type="button" key={type.id} aria-current={active?.id === type.id ? 'true' : undefined} onClick={() => setTypeId(type.id)}>
                      <span>{type.label}</span>
                      {Object.hasOwn(selection.selections, type.id) && <Check size={14} aria-label="已配置" />}
                    </button>
                  ))}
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
                <p>{comparisonCatalogs.every(catalog => active.variants[catalog.id]?.paired) ? '两侧使用相同内容。' : '按组件库显示可用实现。'}</p>
              </div>
              <label className="lab-compare-select">
                <span>选用组件库</span>
                <select value={selected} onChange={event => choose(active, event.target.value)}>
                  <option value="">未指定</option>
                  {comparisonCatalogs.filter(catalog => Object.hasOwn(active.variants, catalog.id)).map(catalog => <option key={catalog.id} value={catalog.id}>{catalog.label}</option>)}
                </select>
              </label>
            </div>

            <div className="lab-compare-previews">
              {comparisonCatalogs.map(catalog => <ComparisonPreview key={`${active.id}:${catalog.id}`} catalog={catalog} type={active} selected={selected === catalog.id} />)}
            </div>
          </section>
        ) : <p className="lab-compare-empty" role="status">没有匹配的组件。试试「发音」「表格」或 Button。</p>}
      </div>
    </main>
  );
}
