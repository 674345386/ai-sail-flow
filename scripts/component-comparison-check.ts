import assert from 'node:assert/strict';
import { createParser, Renderer } from '@openuidev/react-lang';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { comparisonCatalogs, createComparisonTypes, matchesComparisonSearch } from '../src/component-comparison/catalogs';
import { decodeComparisonSelection } from '../src/component-comparison/preferences';

const types = createComparisonTypes('http://127.0.0.1:4319');
assert.equal(new Set(types.map(type => type.id)).size, types.length);
for (const catalog of comparisonCatalogs) {
  const parser = createParser(catalog.library.toJSONSchema());
  const registered = new Set<string>();
  for (const type of types) {
    const variant = type.variants[catalog.id];
    if (!variant) continue;
    for (const component of variant.components) registered.add(component);
    const label = `${catalog.label} · ${type.label}`;
    assert(variant.source, `${label} needs a runnable example.`);
    const { root, meta } = parser.parse(variant.source);
    assert(root && !meta.incomplete, `${label} example is incomplete.`);
    assert.deepEqual(meta.errors, [], label);
  }
  assert.deepEqual([...registered].sort(), Object.keys(catalog.library.components).sort());

  for (const [id, text] of [['buttons', '确认'], ['table', '街角'], ['select', '画幅'], ['card', '创意短片']]) {
    const response = types.find(type => type.id === id)?.variants[catalog.id]?.source;
    if (!response) continue;
    const html = renderToStaticMarkup(createElement(catalog.Surface, {
      children: createElement(Renderer, { response, library: catalog.library }),
    }));
    assert(html.includes(text), `${catalog.label} · ${id} should render the shared fixture.`);
  }
  console.log(`${catalog.label} · ${registered.size} registered components covered`);
}

const pronunciation = types.find(type => type.id === 'pronunciation');
assert(pronunciation?.variants.intelligent);
assert(matchesComparisonSearch(pronunciation, '发音'));
assert(matchesComparisonSearch(pronunciation, 'pronunciation'));

const selection = { version: 1 as const, defaultCatalog: 'shadcn', selections: { buttons: 'native', table: 'intelligent' } };
assert.deepEqual(decodeComparisonSelection(JSON.stringify(selection), types), selection);
const singleSided = types.find(type => comparisonCatalogs.some(catalog => !Object.hasOwn(type.variants, catalog.id)));
const unavailable = comparisonCatalogs.find(catalog => singleSided && !Object.hasOwn(singleSided.variants, catalog.id));
assert.deepEqual(decodeComparisonSelection(JSON.stringify({
  ...selection,
  selections: {
    ...selection.selections,
    ...(singleSided && unavailable ? { [singleSided.id]: unavailable.id } : {}),
    unknown: 'intelligent',
  },
}), types), selection);
assert.equal(decodeComparisonSelection('{invalid', types), null);
console.log(`${types.length} comparison types. Examples, shared fixtures and selection format passed.`);
