import assert from 'node:assert/strict';
import { createParser, Renderer } from '@openuidev/react-lang';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { comparisonCatalogs, createComparisonTypes, matchesComparisonSearch } from '../src/component-comparison/catalogs';
import { INTELLIGENT_UI_SCHEMES } from '../shared/agent-presentation';
import { openUIRuntime } from '../src/component-comparison/openui-runtime';
import { a2uiPanelTitle } from '../shared/a2ui';
import { parseAgentAnswer } from '../shared/agent-answer';
import { createA2uiDemo } from '../src/component-comparison/a2ui-demo';
import { atomicA2uiExample, a2uiUnavailableReason } from '../src/component-comparison/a2ui-examples';
import { programs } from '../src/intelligent-ui/gallery/programs';
import { toolPrograms } from '../src/intelligent-ui/gallery/tool-programs';
import { compositionPrograms } from '../src/intelligent-ui/gallery/composition-programs';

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

// Whole-page previews and actual workbench panels must pick the same library
// for all schemes that share the OpenUI language.
assert.deepEqual(INTELLIGENT_UI_SCHEMES.map(item => item.label), ['Open Intelligent UI', 'shadcn/ui', 'Google A2UI', 'assistant-ui Elements']);
const program = types.find(type => type.id === 'buttons')!.variants.intelligent.source!;
for (const scheme of ['openui', 'shadcn', 'assistant-ui'] as const) {
  const [panel] = parseAgentAnswer('```openui\n' + program + '\n```', 'auto', scheme).panels;
  assert(panel.format === scheme);
  const html = renderToStaticMarkup(createElement(Renderer, { response: panel.source, library: openUIRuntime(panel.format) }));
  assert(html.includes('确认'));
  assert.equal(html.includes('data-ui-kit="shadcn"'), scheme === 'shadcn');
  assert.equal(html.includes('data-aui="button"'), scheme === 'assistant-ui');
}

const assistant = comparisonCatalogs.find(catalog => catalog.id === 'assistant-ui')!;
for (const [id, selector] of [
  ['generation-confirmation', 'data-slot="approval-card"'],
  ['storyboard-choice', 'data-aui="radiogroup"'],
  ['job-progress', 'data-slot="job-progress"'],
  ['table', 'data-aui="table"'],
  ['markdown', 'data-aui="markdown"'],
  ['chart', 'data-aui="chart"'],
  ['slider', 'data-aui="slider"'],
  ['card', 'data-aui="card"'],
]) {
  const response = types.find(type => type.id === id)!.variants[assistant.id].source!;
  const library = ['generation-confirmation', 'storyboard-choice', 'job-progress'].includes(id)
    ? assistant.library : openUIRuntime('assistant-ui');
  const html = renderToStaticMarkup(createElement(Renderer, { response, library }));
  assert(html.includes(selector), id + ' should use assistant-ui Elements');
}
assert.deepEqual(Object.keys(openUIRuntime('assistant-ui').components), Object.keys(openUIRuntime('openui').components));
console.log(`${types.length} comparison types. Examples, shared fixtures and workbench library selection passed.`);

const pages = [...toolPrograms, ...compositionPrograms, ...programs].filter(p => !a2uiUnavailableReason(p.id));
const atomic = types.flatMap(type => atomicA2uiExample(type) ?? []);
assert(pages.some(p => p.id === 'bill'));
assert(atomic.some(p => p.id === 'storyboard-choice'));
assert(a2uiUnavailableReason('html'));
for (const example of [...pages, ...atomic]) {
  const messages: string[] = [];
  const demo = await createA2uiDemo(example, message => { if (message) messages.push(message); });
  try {
    const answer = parseAgentAnswer('```a2ui\n' + demo.source + '\n```', 'auto', 'a2ui');
    assert.deepEqual(answer.panels, [{ format: 'a2ui', source: demo.source, complete: true }], example.id);
    const [surface] = demo.processor.getSurfaces().values();
    const model = surface.dataModel;
    const components = surface.componentsModel;
    const texts = () => [...components.values].filter(c => c.type === 'Text').map(c => c.properties.text);
    assert(components.has('root') && components.size > 1, example.id);
    assert.deepEqual(components.validateReferences(), [], example.id);
    if (example.id === 'bill') {
      assert.equal(a2uiPanelTitle(demo.source), 'The check, please');
      assert(texts().includes('## $200.46'));
      model.set('/mode', ['equal']);
      await new Promise(resolve => setImmediate(resolve));
      assert(texts().includes('Everyone pays the same share.'));
      assert(texts().includes('$50.12'));
      model.set('/name', 'June');
      await new Promise(resolve => setImmediate(resolve));
      const add = [...components.values].find(c => c.properties.action?.event.userMessage === 'Add')!;
      await surface.dispatchAction(add.properties.action.event, add.id);
      assert(texts().includes('× June') && texts().includes('$40.10'));
      assert.equal(model.get('/name'), '');
      assert.deepEqual(components.validateReferences(), []);
    } else if (example.id === 'storyboard-choice') {
      assert.equal(a2uiPanelTitle(demo.source), '选择开场分镜');
      model.set('/shot', ['咖啡馆外景']);
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(model.get('/shot'), ['咖啡馆外景']);
      assert.deepEqual(components.get('useShot')?.properties.action.event.context, { 分镜: { '@path': '/shot' } });
    }
    assert.deepEqual(messages, [], example.id);
  } finally {
    demo.dispose();
  }
}
console.log(`A2UI previews: ${pages.length} pages, ${atomic.length} component examples. Bindings and actions passed.`);
