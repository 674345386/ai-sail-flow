import { isReactiveAssign, type ActionPlan, type ElementNode, type Store } from '@openuidev/lang-core';
import type { UpdateComponentsMessage } from '@a2ui/web_core/v1_0';
import { A2UI_BASIC_CATALOG } from '../../shared/a2ui';

// Only the studio's bundled examples go through this adapter. The workspace
// consumes model-authored A2UI messages directly, without an OpenUI dependency.
type Item = { id: string; component: string; [key: string]: unknown };
type Value = string | number | boolean | string[];
type Field = { target: string; decode: (value: Value) => unknown };
type Detail = { label: string; value: string };
type DemoAction = { plan?: ActionPlan; disabled?: boolean; advance?: number };

function isElement(value: unknown): value is ElementNode {
  return !!value && typeof value === 'object' && 'type' in value && value.type === 'element';
}

function words(value: unknown): string {
  if (Array.isArray(value)) return value.map(words).join('');
  if (!isElement(value)) return String(value ?? '');
  const p = value.props;
  return words(p.text ?? p.label ?? p.title ?? p.tex ?? p.children);
}

// Use embedded paths for these interface icons. The host does not load the
// Material Icons ligature font, so passing icon names would render raw strings.
const icons: Record<string, string> = {
  'map-pin': 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13Zm0-10a3 3 0 1 0 0-6 3 3 0 1 0 0 6Z',
  heart: 'M12 21 3 12C-3 5 6-2 12 5c6-7 15 0 9 7Z',
  'check-circle': 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM6 12l1.5-1.5 3 3 6-6L18 9l-7.5 7.5Z',
  camera: 'M2 6h5l2-3h6l2 3h5v15H2ZM12 18a5 5 0 1 0 0-10 5 5 0 1 0 0 10Z',
  copy: 'M3 2h13v3H6v11H3Zm5 5h13v15H8Zm2 2v11h9V9Z',
  'trash-2': 'M4 4h5V2h6v2h5v2H4Zm2 4h12l-1 14H7Z',
  plus: 'M11 3h2v8h8v2h-8v8h-2v-8H3v-2h8Z',
  minus: 'M3 11h18v2H3Z',
};

export function buildA2uiTree(surfaceId: string, root: ElementNode, store: Store) {
  const components: Item[] = [];
  const dataModel: Record<string, Value> = {};
  const fields = new Map<string, Field>();
  const actions = new Map<string, DemoAction>();
  const notes = new Set<string>();
  let inForm = false;
  const path = (key: string) => ({ '@path': '/' + key });

  function add(id: string, component: string, props: Record<string, unknown>) {
    components.push({ id, component, ...props });
    return id;
  }

  function text(id: string, value: unknown, caption = false) {
    return add(id, 'Text', { text: words(value), variant: caption ? 'caption' : 'body' });
  }

  function button(id: string, label: string, variant: string, action: DemoAction = {}, child?: string, context = {}) {
    actions.set(id, action);
    const enabled = id + '_enabled';
    if (action.disabled !== undefined) dataModel[enabled] = !action.disabled;
    return add(id, 'Button', {
      child: child ?? text(id + '_label', label), variant,
      '@accessibility': { label },
      ...(action.disabled !== undefined && { '@checks': [{ condition: path(enabled) }] }),
      action: { event: { name: 'preview_' + id, userMessage: label, context } },
    });
  }

  function group(id: string, values: unknown, horizontal = false, list = false) {
    const nodes = Array.isArray(values) ? values : [values];
    const children = nodes.map((node, i) => visit(id + '_' + i, node)).filter(Boolean);
    if (!children.length && id !== 'root') return '';
    if (list) return add(id, 'List', { children });
    if (!horizontal) return add(id, 'Column', { children });
    const space = nodes.some(n => isElement(n) && n.typeName === 'Spacer');
    return add(id, 'Row', { children, align: 'center', justify: space ? 'spaceBetween' : 'start' });
  }

  function field(id: string, node: ElementNode) {
    const { typeName: type, props: p } = node;
    const binding = p.value ?? p.checked ?? p.selected;
    const target = isReactiveAssign(binding) ? binding.target : '$' + id;
    const key = target.slice(1);
    const current = isReactiveAssign(binding) ? store.get(target) : binding;
    const value = path(key);
    const label = words(p.label);
    fields.set(key, { target, decode: v => v });
    if (type === 'Checkbox') {
      dataModel[key] = Boolean(current);
      return add(id, 'CheckBox', { label, value });
    }
    if (type === 'Slider') {
      const min = Number(p.min), max = Number(p.max);
      dataModel[key] = Number(current);
      return add(id, 'Slider', { label: p.unit ? label + ' (' + words(p.unit).trim() + ')' : label,
        min, max, value, steps: Math.max(1, Math.round((max - min) / Number(p.step || 1))) });
    }
    if (type === 'DatePicker') {
      dataModel[key] = words(current);
      return add(id, 'DateTimeInput', { label, value, enableDate: true });
    }
    if (type === 'Input' || type === 'TextArea') {
      dataModel[key] = words(current);
      const numeric = p.type === 'number';
      if (numeric) fields.set(key, { target, decode: v => v === '' ? null : Number(v) });
      return add(id, 'TextField', { value, label, placeholder: words(p.placeholder),
        '@accessibility': { label: label || words(p.placeholder) },
        variant: numeric ? 'number' : type === 'TextArea' ? 'longText' : 'shortText' });
    }
    const choices = type === 'Map' ? (p.markers as ElementNode[]).map(m => words(m.props.label)) : p.options;
    const options = (choices as (string | Detail)[]).map(o => typeof o === 'string'
      ? { label: o, value: o } : { label: words(o.label), value: String(o.value) });
    if (type === 'Map') notes.add('地图用地点列表对照');
    dataModel[key] = current == null || current === '' ? [] : [String(current)];
    fields.set(key, { target, decode: v => Array.isArray(v) ? (typeof current === 'number' ? Number(v[0]) : v[0] ?? '') : current });
    return add(id, 'ChoicePicker', { value, options, label, variant: 'mutuallyExclusive',
      displayStyle: type === 'SegmentedControl' || type === 'Select' ? 'chips' : 'checkbox' });
  }

  function visit(id: string, node: unknown): string {
    if (node == null) return '';
    if (!isElement(node)) return text(id, node);
    const { typeName: type, props: p } = node;
    switch (type) {
      case 'Card': {
        const child = group(id + '_body', p.children);
        return child ? add(id, 'Card', { child }) : '';
      }
      case 'Form': {
        inForm = true;
        const form = group(id, p.children);
        inForm = false;
        return form;
      }
      case 'Stack': case 'Col': case 'Grid': case 'Box': case 'Row': {
        const children = p.children as ElementNode[];
        if (type === 'Stack' && children[1]?.typeName === 'Modal') {
          const dialog = children[1].props;
          return add(id, 'Modal', { trigger: visit(id + '_open', children[0]),
            content: group(id + '_body', [dialog.title, ...(dialog.children as unknown[])]) });
        }
        const row = type === 'Row' || p.direction === 'row';
        const stack = children.some(n => ['SegmentedControl', 'Select', 'TextArea'].includes(n?.typeName))
          || children.filter(n => n?.typeName === 'Input').length > 1;
        return group(id, children, row && !stack);
      }
      case 'List': return group(id, p.items, false, true);
      case 'ListItem': return text(id, [p.marker, '**' + words(p.title) + '**', p.description].filter(Boolean).join(' · '));
      case 'Title': return text(id, (p.size === 'sm' || p.size === 'md' ? '### ' : '## ') + words(p.text));
      case 'Label': case 'Badge': return text(id, '**' + words(p.text) + '**');
      case 'Caption': case 'Text': case 'Markdown': case 'TextContent': case 'Link':
        return text(id, p.text, type === 'Caption' || p.color === 'muted');
      case 'Callout': return text(id, p.description ?? p.content);
      case 'Quote': return text(id, '> ' + words(p.text) + ' — ' + words(p.cite));
      case 'Code': return text(id, '```' + words(p.language) + '\n' + p.code + '\n```');
      case 'Divider': return add(id, 'Divider', {});
      case 'Video': return add(id, 'Video', { url: p.src, '@accessibility': { label: p.title } });
      case 'Image': return add(id, 'Image', { url: p.src, description: p.alt, variant: 'header', fit: p.fit ?? 'cover' });
      case 'Icon': {
        const svgPath = icons[words(p.name)];
        return svgPath ? add(id, 'Icon', { name: { svgPath } }) : '';
      }
      case 'Input': case 'TextArea': case 'Checkbox': case 'Slider': case 'DatePicker':
      case 'Map': case 'Select': case 'RadioGroup': case 'SegmentedControl': return field(id, node);
      case 'IconButton': case 'Button': case 'Pressable': {
        const plan = p.action as ActionPlan | undefined;
        const step = plan?.steps.find(s => s.type === 'continue_conversation');
        const keys = inForm && step && !step.context ? [...fields.keys()] : Object.keys(step?.context ?? {});
        const context = Object.fromEntries(keys.filter(k => fields.has(k)).map(k => [k, path(k)]));
        const label = words(p.label ?? p.children) || words(p.icon);
        const primary = p.variant === 'solid' || p.selected;
        const variant = primary ? 'primary' : p.variant === 'ghost' ? 'borderless' : 'default';
        let child: string | undefined;
        if (type === 'Pressable') child = group(id + '_content', p.children) || undefined;
        else if (type === 'IconButton' && icons[words(p.icon)]) child = add(id + '_icon', 'Icon', { name: { svgPath: icons[words(p.icon)] } });
        else if (p.icon === 'x') child = text(id + '_remove', '× ' + label);
        return button(id, label, variant, { plan, disabled: type === 'Pressable' ? !plan : p.disabled == null ? undefined : Boolean(p.disabled) }, child, context);
      }
      case 'Table': case 'Chart': {
        const data = (p.data ?? []) as Record<string, unknown>[];
        const columns = type === 'Table' ? p.columns as string[] : Object.keys(data[0] ?? {});
        const rows = type === 'Table' ? p.rows as unknown[][] : data.map(row => columns.map(key => row[key]));
        notes.add(type === 'Chart' ? '图表用数据列表对照' : '表格用列表对照');
        const lines = rows.map(row => row.map((v, i) => (columns[i] ? '**' + columns[i] + '** ' : '') + words(v)).join(' · '));
        if (type === 'Chart' && lines.length > 6) lines.splice(3, lines.length - 6, '… 省略 ' + (lines.length - 6) + ' 行 …');
        return group(id, lines, false, true);
      }
      case 'Carousel': {
        notes.add('轮播用列表对照');
        return group(id, p.children, false, true);
      }
      case 'Flashcard': return add(id, 'Tabs', { tabs: [
        { title: '正面', child: group(id + '_front', p.front) }, { title: '背面', child: group(id + '_back', p.back) },
      ] });
      case 'Tabs': return add(id, 'Tabs', { tabs: (p.items as ElementNode[]).map((tab, i) => ({
        title: tab.props.trigger, child: group(id + '_' + i, tab.props.content),
      })) });
      case 'Popover': return add(id, 'Modal', { trigger: button(id + '_open', '详情', 'default'), content: group(id + '_body', p.content) });
      case 'GenerationConfirmation': {
        const details = (p.details as Detail[]).map(({ label, value }) => '**' + label + '**　' + value);
        const children = [text('title', '## ' + p.title), group('details', details),
          add('actions', 'Row', { children: [button('confirm', '确认生成', 'primary'), button('edit', '返回调整', 'default')] })];
        return add(id, 'Card', { child: add('body', 'Column', { children }) });
      }
      case 'StoryboardChoice': {
        const options = (p.options as Detail[]).map(o => ({ label: o.label + ' · ' + o.value, value: o.label }));
        dataModel.shot = [options[0].value];
        const title = text('title', '### ' + p.title);
        const picker = add('shot', 'ChoicePicker', { '@accessibility': { label: p.title }, options, value: path('shot') });
        const apply = button('useShot', '采用分镜', 'primary', {}, undefined, { 分镜: path('shot') });
        return add(id, 'Card', { child: add('body', 'Column', { children: [title, picker, apply] }) });
      }
      case 'JobProgress': {
        const steps = p.steps as string[];
        const done = Number(store.get('$progress') ?? 0);
        const rows = steps.map((s, i) => s + ' · ' + (i < done ? '已完成' : i === done ? '进行中' : '等待中'));
        const next = done === steps.length ? 0 : done + 1;
        const children = [text('title', '## ' + p.title + '　' + done + ' / ' + steps.length), group('steps', rows, false, true),
          button('next', next ? '演示下一步' : '重新演示', 'default', { advance: next })];
        return add(id, 'Card', { child: add('body', 'Column', { children }) });
      }
      case 'SearchImage': notes.add('不调用图片搜索'); return '';
      case 'Svg': notes.add('未展示 SVG 绘图'); return '';
      case 'YouTube': notes.add('未嵌入外部播放器'); return '';
      default: return '';
    }
  }

  if (!visit('root', root)) throw new Error('此示例没有可预览的 A2UI 组件。');
  // Parents are emitted after their children. Put the root first, preserving
  // reading order for consumers that use the first Text as the panel title.
  const rootItem = components.pop()!;
  const update: UpdateComponentsMessage = { version: '1.0', updateComponents: { surfaceId, components: [rootItem, ...components] } };
  const create = { version: '1.0', createSurface: { surfaceId, catalogId: A2UI_BASIC_CATALOG, dataModel } };
  return { create, update, fields, actions, notes: [...notes] };
}
