import { defaultGenerativeUILibrary as elements } from '@assistant-ui/generative-ui/react';
import { createLibrary, useIsStreaming, useStateField, type LibraryDefinition } from '@openuidev/react-lang';
import { GenerativeMarkdown } from '../components/assistant-ui/elements/generative-markdown';
import { actions } from '../intelligent-ui/actions';
import { functions } from '../intelligent-ui/functions';
import { baseComponentGroups, baseComponents } from '../intelligent-ui/library';
import { Chart, toChartSpec } from '../intelligent-ui/components/chart';
import { Button, Checkbox, Slider, isFullWidth, useFieldName, useRunAction } from '../intelligent-ui/components/controls';
import { Glyph } from '../intelligent-ui/components/glyph';
import { Card, Col, Divider, Row, Spacer } from '../intelligent-ui/components/layout';
import { inline } from '../intelligent-ui/components/markdown';
import { fg, space } from '../intelligent-ui/components/style';
import { Table } from '../intelligent-ui/components/table';
import { Badge, Caption, List, Markdown, Text, Title } from '../intelligent-ui/components/text';

type LibraryComponent = LibraryDefinition['components'][number];

// Keep the existing schema, state and action plans. Only pass known props to
// the standalone Elements renderers, never component names from the model.
export function adapt<C extends LibraryComponent>(base: C, component: C['component']) {
  return { ...base, component };
}

// The shared state binding keeps live calculations and reset actions in sync.
const ControlledRange: typeof Slider.component = ({ props, statementId }) => {
  const field = useStateField(useFieldName(props.label, statementId), props.value);
  const min = Number.isFinite(props.min) ? props.min : 0;
  const max = Number.isFinite(props.max) && props.max > min ? props.max : min + 100;
  const raw = Number(field.value);
  const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min;
  const formatted = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const unit = props.unit ?? '';
  const readout = /^[$€£¥₹]/.test(unit) ? unit + formatted : formatted + unit;
  return (
    <label data-aui="slider-field">
      {props.label && <span data-aui="slider-label">{props.label}</span>}
      <input type="range" data-aui="slider" min={min} max={max} step={props.step && props.step > 0 ? props.step : 1}
        value={value} aria-label={props.label || '数值'} aria-valuetext={readout}
        onChange={event => field.setValue(event.currentTarget.valueAsNumber)} />
      <output data-aui="slider-value">{readout}</output>
    </label>
  );
};

const overrides: LibraryComponent[] = [
  adapt(Col, ({ props, renderNode }) => (
    <elements.Col.render $status="done" gap={props.gap} align={props.align}>
      {renderNode(props.children)}
    </elements.Col.render>
  )),
  adapt(Row, ({ props, renderNode }) => {
    const children = renderNode(props.children);
    const align = props.align ?? 'center';
    return props.wrap
      ? <div data-aui="row" data-aui-align={align} data-aui-justify={props.justify}
          style={{ flexWrap: 'wrap', gap: space(props.gap) }}>{children}</div>
      : <elements.Row.render $status="done" gap={props.gap} align={align} justify={props.justify}>{children}</elements.Row.render>;
  }),
  adapt(Spacer, () => <elements.Spacer.render $status="done" />),
  adapt(Divider, () => <elements.Divider.render $status="done" />),
  adapt(Card, ({ props, renderNode }) => (
    <elements.Card.render $status="done" padding={props.padding}>
      <elements.Col.render $status="done" gap={props.gap}>
        {renderNode(props.children)}
      </elements.Col.render>
    </elements.Card.render>
  )),
  adapt(Title, ({ props }) => (
    <elements.Header.render $status="done" size={props.size ?? 'md'}>
      <span style={{ color: fg(props.color) }}>{inline(String(props.text ?? ''))}</span>
    </elements.Header.render>
  )),
  adapt(Text, ctx => {
    const { props } = ctx;
    if (Array.isArray(props.text) || props.maxLines) return <Text.component {...ctx} />;
    return (
      <elements.Text.render $status="done" size={props.size} weight={props.weight}>
        <span className={props.tabularNums ? 'iui-tabular' : undefined} style={{
          color: fg(props.color), fontStyle: props.italic ? 'italic' : undefined,
          textDecoration: props.lineThrough ? 'line-through' : undefined,
          fontVariantNumeric: props.tabularNums ? 'tabular-nums' : undefined,
        }}>{inline(String(props.text ?? ''))}</span>
      </elements.Text.render>
    );
  }),
  adapt(Caption, ({ props }) => (
    <elements.Caption.render $status="done">
      <span style={{ color: fg(props.color) }}>{inline(String(props.text ?? ''))}</span>
    </elements.Caption.render>
  )),
  adapt(Badge, ({ props }) => (
    <elements.Badge.render $status="done" variant={props.color}>
      {props.icon && <Glyph name={props.icon} size={13} />}
      {String(props.text ?? '')}
    </elements.Badge.render>
  )),
  adapt(Markdown, ({ props }) => <GenerativeMarkdown value={String(props.text ?? '')} $imageOrigins={[]} />),
  adapt(List, ctx => {
    const { items, marker, timeline } = ctx.props;
    if (timeline || marker === 'number' || !Array.isArray(items)) return <List.component {...ctx} />;
    const rows = items.flat().filter(item => item != null);
    if (rows.some(item => typeof item === 'object' && item.props?.marker)) return <List.component {...ctx} />;
    return (
      <elements.ListView.render $status="done">
        {rows.map((item, index) => (
          <elements.ListViewItem.render key={index} $status="done">
            {typeof item === 'string' ? inline(item) : ctx.renderNode(item)}
          </elements.ListViewItem.render>
        ))}
      </elements.ListView.render>
    );
  }),
  adapt(Table, ctx => {
    const { columns, rows } = ctx.props;
    if (!Array.isArray(columns) || !Array.isArray(rows) || rows.some(row =>
      !Array.isArray(row) || row.some(cell => cell !== null && typeof cell === 'object')
    )) return <Table.component {...ctx} />;
    const headers = columns.map((label, i) => ({
      label: String(label ?? ''), align: rows.every(row => typeof row[i] === 'number') ? 'end' : 'start',
    }));
    return <div className="iui-table-scroll"><elements.Table.render $status="done" columns={headers} rows={rows} sortable /></div>;
  }),
  adapt(Chart, ctx => {
    const spec = toChartSpec(ctx.props);
    if (!spec || !['line', 'bar', 'area'].includes(spec.type) || (ctx.props.format && ctx.props.format !== 'number')) {
      return <Chart.component {...ctx} />;
    }
    const series = spec.series.map(label => ({
      label, data: spec.rows.map(row => ({ label: String(row[spec.x] ?? ''), value: Number(row[label]) || 0 })),
    }));
    return (
      <div className="aui-chart" style={{ '--aui-chart-height': spec.height + 'px' } as React.CSSProperties}>
        <elements.Chart.render $status="done" variant={spec.type} series={series} stacked={spec.stacked}
          showAxis showLegend={series.length > 1} />
      </div>
    );
  }),
  adapt(Button, function ActionButton({ props }) {
    const run = useRunAction();
    const streaming = useIsStreaming();
    const label = String(props.label ?? '');
    const variant = props.color === 'danger' ? 'danger' : props.variant === 'soft' ? 'secondary'
      : !props.variant || props.variant === 'solid' ? 'primary' : props.variant;
    const block = isFullWidth(props.block);
    const content = <>{props.icon && <Glyph name={props.icon} size={props.size === 'sm' ? 14 : 16} />}{label}</>;
    // The standalone Button has no disabled prop. Preserve native keyboard
    // and click blocking until the whole plan is ready to run.
    if (streaming || props.disabled) {
      return <button type="button" data-aui="button" data-aui-style={variant} data-aui-block={block || undefined} disabled>{content}</button>;
    }
    return (
      <elements.Button.render $status="done" buttonStyle={variant} block={block} label=""
        $action={{ type: 'activate' }} $dispatch={() => run(label, props.action, true)}>
        {content}
      </elements.Button.render>
    );
  }),
  adapt(Checkbox, function Check({ props, statementId }) {
    const field = useStateField(useFieldName(props.label, statementId), props.checked);
    return (
      <label data-aui="checkbox">
        <input type="checkbox" checked={field.value === true} onChange={event => field.setValue(event.currentTarget.checked)} />
        <span data-aui="checkbox-label" style={{ textDecoration: field.value && props.lineThrough ? 'line-through' : undefined }}>
          {String(props.label ?? '')}
        </span>
      </label>
    );
  }),
  // Marked scales use the workspace control, with a single field registration.
  adapt(Slider, ctx => ctx.props.marks?.length ? <Slider.component {...ctx} /> : <ControlledRange {...ctx} />),
];

const byName = new Map(overrides.map(component => [component.name, component]));
export const assistantComponents = baseComponents.map(component => byName.get(component.name) ?? component);

export const assistantRuntimeLibrary = createLibrary({
  root: 'Col',
  components: assistantComponents,
  functions,
  actions,
  componentGroups: baseComponentGroups,
});
