import { lazy, Suspense, useMemo, useState } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { Search } from 'lucide-react';
import { INTELLIGENT_UI_SCHEMES, type IntelligentUIEngine } from '../../shared/agent-presentation';
import ComponentPreviewBoundary from '../ComponentPreviewBoundary';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { atomicA2uiExample } from './a2ui-examples';
import { comparisonCatalogs, matchesComparisonSearch, type ComparisonType } from './catalogs';
import { SchemeHeader } from './SchemeHeader';
import type { ComparisonStyle } from './preferences';
import '@openuidev/react-ui/components.css';
import '../shadcn.css';
import './shadcn.css';
import './comparison.css';

const A2uiPreview = lazy(() => import('./A2uiPreview'));

function CatalogPreview({ id, type, style }: {
  id: Exclude<IntelligentUIEngine, 'a2ui'> | 'native';
  type: ComparisonType;
  style: ComparisonStyle;
}) {
  const [action, setAction] = useState('');
  const catalog = comparisonCatalogs.find(item => item.id === (id === 'openui' ? 'intelligent' : id))!;
  const variant = type.variants[catalog.id];
  const { Surface } = catalog;

  function onAction(event: ActionEvent) {
    const local = runLibraryAction(event);
    if (local) {
      void local.then(ok => setAction(ok ? '已复制到剪贴板' : '复制未成功'));
      return;
    }
    setAction(`演示操作 · ${event.humanFriendlyMessage || event.type}`);
  }

  return (
    <section className="lab-compare-preview" aria-label={`${catalog.label} · ${type.label}`}>
      {id === 'native'
        ? <header className="studio-scheme-head"><h3>{catalog.label}</h3><span>{catalog.packageLabel}</span></header>
        : <SchemeHeader id={id} />}
      {variant?.source ? (
        <ComponentPreviewBoundary>
          <div className="lab-compare-surface" data-no-i18n>
            <Surface style={style}>
              <Renderer response={variant.source} library={catalog.library} toolProvider={demoTools} onAction={onAction} />
            </Surface>
          </div>
        </ComponentPreviewBoundary>
      ) : <p className="lab-compare-empty">暂无对应示例</p>}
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

export default function ComponentComparison({ types, reference, initialType, previewTheme }: {
  types: readonly ComparisonType[];
  reference: boolean;
  initialType?: string;
  previewTheme: ComparisonStyle;
}) {
  const groups = useMemo(() => [...new Set(types.map(type => type.group))], [types]);
  const [typeId, setTypeId] = useState(initialType ?? types[0]?.id);
  const [query, setQuery] = useState('');
  const [sharedOnly, setSharedOnly] = useState(false);
  const shared = types.filter(type => INTELLIGENT_UI_SCHEMES.every(({ id }) =>
    id === 'a2ui' ? !!atomicA2uiExample(type) : !!type.variants[id === 'openui' ? 'intelligent' : id]?.source,
  ));
  const search = query.replace(/\ba2ui\b/ig, '').trim();
  const visible = (sharedOnly ? shared : types).filter(type =>
    matchesComparisonSearch(type, search) && (!/\ba2ui\b/i.test(query) || !!atomicA2uiExample(type)),
  );
  const active = visible.find(type => type.id === typeId) ?? visible[0];
  const a2ui = active && atomicA2uiExample(active);

  return (
    <section className="lab-compare" aria-label={reference ? '原生 OpenUI 参考' : '组件对照'}>
      <div className="lab-compare-layout">
        <aside className="lab-compare-nav">
          <label className="lab-compare-search">
            <Search size={16} aria-hidden />
            <input value={query} onChange={event => setQuery(event.target.value)} aria-label="搜索组件类型" placeholder="搜索组件" />
          </label>
          {!reference && (
            <div className="lab-compare-filter-row" role="group" aria-label="筛选组件类型">
              <button type="button" className="lab-compare-filter-chip" aria-pressed={!sharedOnly} onClick={() => setSharedOnly(false)}>全部 {types.length}</button>
              <button type="button" className="lab-compare-filter-chip" aria-pressed={sharedOnly} onClick={() => setSharedOnly(true)}>四套都有 {shared.length}</button>
            </div>
          )}
          <nav aria-label="组件类型">
            {groups.map(group => {
              const entries = visible.filter(type => type.group === group);
              return entries.length > 0 && (
                <div className="lab-compare-nav-group" key={group}>
                  <h3>{group}</h3>
                  {entries.map(type => (
                    <button type="button" key={type.id} aria-current={active?.id === type.id ? 'true' : undefined} onClick={() => setTypeId(type.id)}>
                      {type.label}
                    </button>
                  ))}
                </div>
              );
            })}
          </nav>
        </aside>

        {active ? (
          <section className="lab-compare-detail" aria-labelledby="component-type-heading">
            <h2 id="component-type-heading">{active.label}</h2>
            <div className="lab-compare-previews">
              {reference ? <CatalogPreview key={active.id} id="native" type={active} style={previewTheme} />
                : INTELLIGENT_UI_SCHEMES.map(({ id, label }) => id !== 'a2ui'
                  ? <CatalogPreview key={id + active.id} id={id} type={active} style={previewTheme} />
                  : a2ui ? (
                    <ComponentPreviewBoundary key={id + active.id}>
                      <Suspense fallback={<p role="status">正在加载 A2UI…</p>}>
                        <A2uiPreview example={a2ui} mode="atomic" theme={previewTheme} />
                      </Suspense>
                    </ComponentPreviewBoundary>
                  ) : (
                    <section className="lab-compare-preview" key={id} aria-label={label}>
                      <SchemeHeader id={id} />
                      <p className="lab-compare-empty">暂无对应示例</p>
                    </section>
                  ))}
            </div>
          </section>
        ) : <p className="lab-compare-empty" role="status">没有匹配的组件。</p>}
      </div>
    </section>
  );
}
