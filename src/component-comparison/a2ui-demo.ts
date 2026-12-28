import { createParser, createStore, evaluate, evaluateRoot, type EvaluationContext } from '@openuidev/lang-core';
import type { ActionPayload } from '@a2ui/web_core';
import { a2uiActionText } from '../../shared/a2ui';
import { createA2uiProcessor } from '../../shared/a2ui-processor';
import { runLibraryAction } from '../intelligent-ui/actions';
import { demoTools } from '../intelligent-ui/demo-data';
import { comparisonCatalogs } from './catalogs';
import type { A2uiExample } from './a2ui-examples';
import { buildA2uiTree } from './a2ui-tree';

const runtimes = comparisonCatalogs.filter(catalog => catalog.id === 'intelligent' || catalog.id === 'native').map(({ library, id }) => {
  const schema = library.toJSONSchema();
  const functions = Object.fromEntries(Object.entries(schema.functions ?? {}).map(([name, spec]) =>
    [name, { ...spec, fn: library.functions![name].fn }]));
  return { id, library, parser: createParser(schema), functions, actions: schema.actions };
});

// Run the bundled example's calculations locally. Only A2UI nodes, bindings
// and button events cross the renderer boundary. No chat, navigation or RPC.
export async function createA2uiDemo(example: A2uiExample, feedback: (message: string) => void) {
  const runtime = runtimes.find(r => r.id === (example.native ? 'native' : 'intelligent'))!;
  const { parser, functions, actions, library } = runtime;
  const parsed = parser.parse(example.code);
  const store = createStore();
  store.initialize(parsed.stateDeclarations, {});
  const results = new Map<string, unknown>();
  const ctx: EvaluationContext = { getState: store.get, resolveRef: name => results.get(name), functions, actions };
  const surfaceId = 'studio_' + example.id.replace(/\W/g, '_');
  let revision = 0;

  async function snapshot() {
    for (const query of parsed.queryStatements) {
      const name = query.toolAST && String(evaluate(query.toolAST, ctx));
      if (!name || !Object.hasOwn(demoTools, name)) throw new Error('未配置示例数据。');
      const args = query.argsAST ? evaluate(query.argsAST, ctx) : {};
      results.set(query.statementId, await demoTools[name](args as Record<string, unknown>));
    }
    const root = evaluateRoot(parsed, { ctx, library, store });
    if (!root) throw new Error('示例解析失败。');
    return buildA2uiTree(surfaceId, root, store);
  }

  let tree = await snapshot();
  const source = JSON.stringify([tree.create, tree.update], null, 2);
  const processor = createA2uiProcessor(source, onAction);
  const { dataModel: model, componentsModel } = processor.getSurface(surfaceId)!;
  let applying = false;
  const subscription = model.subscribe('/', () => {
    if (applying) return;
    feedback('');
    // Controls such as the storyboard picker live entirely in A2UI. Only
    // recompute the fixture when an OpenUI calculation reads a changed field.
    let changed = false;
    for (const [key, field] of tree.fields) {
      const value = field.decode(model.get('/' + key));
      if (!Object.is(store.get(field.target), value)) {
        store.set(field.target, value);
        changed = true;
      }
    }
    if (changed) void refresh();
  });

  // Keep stable input nodes mounted (selection, focus, slider drag) when a
  // calculation changes other nodes or an action changes the layout.
  async function refresh() {
    const ticket = ++revision;
    try {
      const next = await snapshot();
      if (ticket !== revision) return;
      const before = new Map(tree.update.updateComponents.components.map(c => [c.id, JSON.stringify(c)]));
      const components = next.update.updateComponents.components.filter(c => {
        const previous = before.get(c.id);
        before.delete(c.id);
        return previous !== JSON.stringify(c);
      });
      applying = true;
      for (const [key, value] of Object.entries(next.create.createSurface.dataModel)) {
        if (JSON.stringify(model.get('/' + key)) !== JSON.stringify(value)) model.set('/' + key, value);
      }
      if (components.length) processor.processMessages({ version: '1.0', updateComponents: { surfaceId, components } });
      // updateComponents merges by id. Detach retired branches after their
      // parents stop referencing them (e.g. switching the bill to equal shares).
      for (const id of before.keys()) componentsModel.removeComponent(id);
      tree = next;
    } catch {
      if (ticket === revision) feedback('示例更新失败，请切换示例后重试。');
    } finally {
      applying = false;
    }
  }

  function onAction(action: ActionPayload) {
    const command = tree.actions.get(action.sourceComponentId);
    if (!command || command.disabled) return;
    let changed = false;
    if (command.advance !== undefined) {
      store.set('$progress', command.advance);
      changed = true;
    }
    for (const step of command.plan?.steps ?? []) {
      if (step.type === 'set') {
        store.set(step.target, evaluate(step.valueAST, ctx));
        changed = true;
      } else if (step.type === 'reset') {
        for (const key of step.targets) store.set(key, parsed.stateDeclarations[key] ?? null);
        changed = true;
      } else if (step.type === 'custom_action' && step.name === 'CopyToClipboard') {
        const copied = runLibraryAction({ type: step.name, params: step.params, humanFriendlyMessage: '' });
        void copied?.then(ok => feedback(ok ? '已复制到剪贴板' : '复制失败'));
        return;
      }
    }
    if (changed) void refresh();
    else feedback('演示操作 · ' + a2uiActionText({ version: '1.0', action }));
  }

  return {
    source, processor, notes: tree.notes,
    dispose() {
      revision++;
      subscription.unsubscribe();
      processor.dispose();
      store.dispose();
    },
  };
}
