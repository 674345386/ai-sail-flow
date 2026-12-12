"use client";

import { defineComponent, useFormName, useIsStreaming, useStateField, useTriggerAction } from '@openuidev/react-lang';
import { useId, useState, type ReactNode } from 'react';
import { z } from 'zod/v4';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge as ShadcnBadge } from '@/components/ui/badge';
import { Button as ShadcnButton } from '@/components/ui/button';
import { Card as ShadcnCard, CardContent as ShadcnCardContent, CardHeader as ShadcnCardHeader, CardTitle as ShadcnCardTitle } from '@/components/ui/card';
import { Checkbox as ShadcnCheckbox } from '@/components/ui/checkbox';
import { Input as ShadcnInput } from '@/components/ui/input';
import { Label as ShadcnLabel } from '@/components/ui/label';
import { Progress as ShadcnProgress } from '@/components/ui/progress';
import { RadioGroup as ShadcnRadioGroup, RadioGroupItem as ShadcnRadioGroupItem } from '@/components/ui/radio-group';
import { Select as ShadcnSelect, SelectContent as ShadcnSelectContent, SelectItem as ShadcnSelectItem, SelectTrigger as ShadcnSelectTrigger, SelectValue as ShadcnSelectValue } from '@/components/ui/select';
import { Separator as ShadcnSeparator } from '@/components/ui/separator';
import { Slider as ShadcnSlider } from '@/components/ui/slider';
import { Table as ShadcnTable, TableBody as ShadcnTableBody, TableCell as ShadcnTableCell, TableHead as ShadcnTableHead, TableHeader as ShadcnTableHeader, TableRow as ShadcnTableRow } from '@/components/ui/table';
import { Tabs as ShadcnTabs, TabsList as ShadcnTabsList, TabsTrigger as ShadcnTabsTrigger } from '@/components/ui/tabs';
import { Textarea as ShadcnTextarea } from '@/components/ui/textarea';
import { Button as BaseButton, Checkbox as BaseCheckbox, IconButton as BaseIconButton, Input as BaseInput, RadioGroup as BaseRadioGroup, SegmentedControl as BaseSegmentedControl, Select as BaseSelect, Slider as BaseSlider, TextArea as BaseTextArea } from '../intelligent-ui/components/controls';
import { Quote as BaseQuote } from '../intelligent-ui/components/extra';
import { Glyph } from '../intelligent-ui/components/glyph';
import { Card as BaseCard, Divider as BaseDivider } from '../intelligent-ui/components/layout';
import { toOption, type Option } from '../intelligent-ui/components/style';
import { Table as BaseTable } from '../intelligent-ui/components/table';
import { Badge as BaseBadge } from '../intelligent-ui/components/text';

type Plan = Parameters<ReturnType<typeof useTriggerAction>>[2];

function useRunAction() {
  const trigger = useTriggerAction();
  const formName = useFormName();
  return (message: string, plan: unknown, sendLabel: boolean) => {
    if (plan) void trigger(message, formName, plan as Plan);
    else if (sendLabel) void trigger(message, formName);
  };
}

function useFieldName(label: unknown, statementId?: string) {
  const id = useId();
  return (typeof label === 'string' && label) || statementId || id;
}

const isFullWidth = (value: unknown) =>
  value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');

const optionList = (value: unknown) =>
  Array.isArray(value) ? (value.flat() as Option[]).filter(o => o != null).map(toOption) : [];

type Choice = { value: string; label: string; description?: string };
const choiceList = (value: unknown): Choice[] =>
  Array.isArray(value)
    ? (value.flat() as (string | Choice)[]).filter(o => o != null).map(o => (typeof o === 'string' ? { value: o, label: o } : o))
    : [];

const numberText = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';

export const ShadcnButtonComponent = defineComponent({
  name: BaseButton.name,
  props: BaseButton.props,
  description: BaseButton.description,
  component: ({ props }) => {
    const run = useRunAction();
    const streaming = useIsStreaming();
    const label = String(props.label ?? '');
    const variant = props.color === 'danger'
      ? 'destructive'
      : props.variant === 'outline'
        ? 'outline'
        : props.variant === 'soft'
          ? 'secondary'
          : props.variant === 'ghost'
            ? 'ghost'
            : 'default';
    const size = props.size === 'sm' ? 'sm' : props.size === 'lg' ? 'lg' : 'default';
    return (
      <ShadcnButton
        type="button"
        variant={variant}
        size={size}
        disabled={!!props.disabled || streaming}
        className={isFullWidth(props.block) ? 'w-full' : 'self-start'}
        onClick={() => run(label, props.action, true)}
      >
        {props.icon ? <Glyph name={props.icon} size={props.size === 'sm' ? 14 : 16} /> : null}
        {label}
      </ShadcnButton>
    );
  },
});

export const ShadcnIconButtonComponent = defineComponent({
  name: BaseIconButton.name,
  props: BaseIconButton.props,
  description: BaseIconButton.description,
  component: ({ props }) => {
    const run = useRunAction();
    const streaming = useIsStreaming();
    const label = props.label || String(props.icon ?? '');
    const variant = props.variant === 'solid' ? 'default' : props.variant === 'ghost' ? 'ghost' : 'outline';
    return (
      <ShadcnButton
        type="button"
        variant={variant}
        size="icon"
        aria-label={label}
        title={props.label || undefined}
        disabled={streaming}
        onClick={() => run(label, props.action, false)}
      >
        <Glyph name={props.icon} size={16} />
      </ShadcnButton>
    );
  },
});

export const ShadcnCardComponent = defineComponent({
  name: BaseCard.name,
  props: BaseCard.props,
  description: BaseCard.description,
  component: ({ props, renderNode }) => (
    <ShadcnCard
      className={props.variant === 'soft' ? 'bg-muted/50 shadow-none' : 'bg-card shadow-xs'}
      size={props.padding != null && props.padding <= 3 ? 'sm' : 'default'}
    >
      <ShadcnCardContent className="flex flex-col gap-3">
        {renderNode(props.children)}
      </ShadcnCardContent>
    </ShadcnCard>
  ),
});

export const ShadcnBadgeComponent = defineComponent({
  name: BaseBadge.name,
  props: BaseBadge.props,
  description: BaseBadge.description,
  component: ({ props }) => {
    const toneClass = props.color === 'success'
      ? 'border-emerald-200/70 bg-emerald-50/75 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
      : props.color === 'warning'
        ? 'border-amber-200/70 bg-amber-50/75 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
        : props.color === 'info'
          ? 'border-border/70 bg-muted/70 text-foreground/80'
          : props.color === 'purple'
            ? 'border-purple-200/70 bg-purple-50/70 text-purple-700 dark:border-purple-900 dark:bg-purple-950/60 dark:text-purple-300'
            : props.color === 'pink'
              ? 'border-pink-200/70 bg-pink-50/70 text-pink-700 dark:border-pink-900 dark:bg-pink-950/60 dark:text-pink-300'
              : undefined;
    const variant = props.color === 'danger' ? 'destructive' : props.color === 'neutral' || !props.color ? 'secondary' : 'outline';
    return (
      <ShadcnBadge variant={variant} className={toneClass}>
        {props.icon ? <Glyph name={props.icon} size={12} /> : null}
        {String(props.text ?? '')}
      </ShadcnBadge>
    );
  },
});

export const ShadcnDividerComponent = defineComponent({
  name: BaseDivider.name,
  props: BaseDivider.props,
  description: BaseDivider.description,
  component: () => <ShadcnSeparator className="my-1" />,
});

export const ShadcnTableComponent = defineComponent({
  name: BaseTable.name,
  props: BaseTable.props,
  description: BaseTable.description,
  component: ({ props, renderNode }) => {
    const columns = Array.isArray(props.columns) ? props.columns : [];
    const rows = Array.isArray(props.rows) ? props.rows : [];
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <ShadcnTable>
          {columns.length > 0 && (
            <ShadcnTableHeader className="bg-muted/50">
              <ShadcnTableRow>
                {columns.map((col, idx) => (
                  <ShadcnTableHead key={idx} className="px-3 text-xs font-medium text-muted-foreground">
                    {String(col ?? '')}
                  </ShadcnTableHead>
                ))}
              </ShadcnTableRow>
            </ShadcnTableHeader>
          )}
          <ShadcnTableBody>
            {rows.map((row, rIdx) => {
              const cells = Array.isArray(row) ? row : [];
              return (
                <ShadcnTableRow key={rIdx}>
                  {cells.map((cell, cIdx) => (
                    <ShadcnTableCell key={cIdx} className="px-3 py-2.5 text-sm tabular-nums">
                      {typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean'
                        ? String(cell)
                        : (renderNode(cell) as ReactNode)}
                    </ShadcnTableCell>
                  ))}
                </ShadcnTableRow>
              );
            })}
          </ShadcnTableBody>
        </ShadcnTable>
      </div>
    );
  },
});

export const ShadcnInputComponent = defineComponent({
  name: BaseInput.name,
  props: BaseInput.props,
  description: BaseInput.description,
  component: function ShadcnInputView({ props, statementId }) {
    const id = useId();
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    const numeric = props.type === 'number';
    const [draft, setDraft] = useState<string | null>(null);
    const shown = draft ?? (numeric ? (typeof field.value === 'number' ? String(field.value) : String(field.value ?? '')) : String(field.value ?? ''));
    return (
      <div className="grid w-full gap-1.5">
        {props.label && <ShadcnLabel htmlFor={id}>{props.label}</ShadcnLabel>}
        <ShadcnInput
          id={id}
          type="text"
          inputMode={numeric ? 'decimal' : undefined}
          value={shown}
          placeholder={props.placeholder}
          aria-label={props.label ? undefined : props.placeholder}
          onChange={event => {
            const text = event.target.value;
            if (!numeric) return field.setValue(text);
            setDraft(text);
            const parsed = Number(text.replace(/,/g, ''));
            if (text.trim() === '') field.setValue(null as unknown as number);
            else if (Number.isFinite(parsed)) field.setValue(parsed);
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
    );
  },
});

export const ShadcnTextAreaComponent = defineComponent({
  name: BaseTextArea.name,
  props: BaseTextArea.props,
  description: BaseTextArea.description,
  component: function ShadcnTextAreaView({ props, statementId }) {
    const id = useId();
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    return (
      <div className="grid w-full gap-1.5">
        {props.label && <ShadcnLabel htmlFor={id}>{props.label}</ShadcnLabel>}
        <ShadcnTextarea
          id={id}
          rows={Math.min(20, Math.max(2, Math.round(props.rows ?? 3)))}
          value={String(field.value ?? '')}
          placeholder={props.placeholder}
          aria-label={props.label ? undefined : props.placeholder}
          onChange={event => field.setValue(event.target.value)}
        />
      </div>
    );
  },
});

export const ShadcnSelectComponent = defineComponent({
  name: BaseSelect.name,
  props: BaseSelect.props,
  description: BaseSelect.description,
  component: function ShadcnSelectView({ props, statementId }) {
    const id = useId();
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    const choices = optionList(props.options);
    const value = field.value == null ? '' : String(field.value);
    const currentLabel = choices.find(o => o.value === value)?.label ?? (value || undefined);
    return (
      <div className="grid w-full gap-1.5">
        {props.label && <ShadcnLabel htmlFor={id}>{props.label}</ShadcnLabel>}
        <ShadcnSelect value={value || null} onValueChange={next => { if (next != null) field.setValue(String(next)); }}>
          <ShadcnSelectTrigger id={id} className="w-full" aria-label={props.label || props.placeholder || '选择'}>
            <ShadcnSelectValue placeholder={props.placeholder ?? '请选择…'}>{currentLabel}</ShadcnSelectValue>
          </ShadcnSelectTrigger>
          <ShadcnSelectContent>
            {choices.map((o, i) => (
              <ShadcnSelectItem key={`${o.value}-${i}`} value={o.value}>
                {o.label}
              </ShadcnSelectItem>
            ))}
          </ShadcnSelectContent>
        </ShadcnSelect>
      </div>
    );
  },
});

export const ShadcnCheckboxComponent = defineComponent({
  name: BaseCheckbox.name,
  props: BaseCheckbox.props,
  description: BaseCheckbox.description,
  component: function ShadcnCheckboxView({ props, statementId }) {
    const id = useId();
    const field = useStateField(useFieldName(props.label, statementId), props.checked);
    const checked = field.value === true;
    return (
      <div className="flex items-center gap-2.5">
        <ShadcnCheckbox
          id={id}
          checked={checked}
          onCheckedChange={next => field.setValue(Boolean(next))}
        />
        <ShadcnLabel
          htmlFor={id}
          className={checked && props.lineThrough ? 'cursor-pointer line-through text-muted-foreground' : 'cursor-pointer font-normal'}
        >
          {String(props.label ?? '')}
        </ShadcnLabel>
      </div>
    );
  },
});

export const ShadcnRadioGroupComponent = defineComponent({
  name: BaseRadioGroup.name,
  props: BaseRadioGroup.props,
  description: BaseRadioGroup.description,
  component: function ShadcnRadioGroupView({ props, statementId }) {
    const baseId = useId();
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    const value = field.value == null ? '' : String(field.value);
    const items = choiceList(props.options);
    const isPills = props.variant === 'pills';
    const isCards = props.variant === 'cards';
    return (
      <fieldset className="grid w-full gap-2 border-0 p-0 m-0">
        {props.label && <legend className="text-sm font-medium text-foreground mb-1">{props.label}</legend>}
        <ShadcnRadioGroup
          value={value}
          onValueChange={next => { if (next != null) field.setValue(String(next)); }}
          className={isPills ? 'flex flex-wrap gap-2' : 'grid gap-2'}
        >
          {items.map((o, i) => {
            const itemId = `${baseId}-${i}`;
            const selected = o.value === value;
            return (
              <label
                key={`${o.value}-${i}`}
                htmlFor={itemId}
                className={
                  isPills
                    ? `inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] transition-colors ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-transparent bg-muted/65 text-muted-foreground hover:bg-muted hover:text-foreground'}`
                    : isCards
                      ? `flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors ${selected ? 'border-primary bg-muted/40' : 'border-border bg-card hover:bg-muted/40'}`
                      : 'flex cursor-pointer items-center gap-2.5 text-sm'
                }
              >
                <ShadcnRadioGroupItem id={itemId} value={o.value} className={isPills ? 'sr-only' : undefined} />
                <span className="grid gap-0.5">
                  <span className="font-medium leading-snug">{o.label}</span>
                  {o.description && <span className="text-xs text-muted-foreground">{o.description}</span>}
                </span>
              </label>
            );
          })}
        </ShadcnRadioGroup>
      </fieldset>
    );
  },
});

export const ShadcnSliderComponent = defineComponent({
  name: BaseSlider.name,
  props: BaseSlider.props,
  description: BaseSlider.description,
  component: function ShadcnSliderView({ props, statementId }) {
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    const min = Number.isFinite(props.min) ? props.min : 0;
    const max = Number.isFinite(props.max) && props.max > min ? props.max : min + 100;
    const step = props.step && props.step > 0 ? props.step : 1;
    const raw = typeof field.value === 'number' ? field.value : Number(field.value);
    const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min;
    const unit = props.unit ?? '';
    const prefix = /^[$€£¥₹]/.test(unit);
    const readout = prefix ? `${unit}${numberText(value)}` : `${numberText(value)}${unit}`;
    return (
      <div className="grid w-full gap-2.5">
        {(props.label || props.unit) && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-foreground">{props.label}</span>
            <output className="font-medium tabular-nums text-muted-foreground">{readout}</output>
          </div>
        )}
        <ShadcnSlider
          value={[value]}
          min={min}
          max={max}
          step={step}
          aria-label={props.label || 'Value'}
          onValueChange={next => {
            const num = Array.isArray(next) ? next[0] : next;
            if (typeof num === 'number' && Number.isFinite(num)) field.setValue(num);
          }}
        />
      </div>
    );
  },
});

export const ShadcnSegmentedControlComponent = defineComponent({
  name: BaseSegmentedControl.name,
  props: BaseSegmentedControl.props,
  description: BaseSegmentedControl.description,
  component: function ShadcnSegmentedControlView({ props, statementId }) {
    const field = useStateField(useFieldName(props.label, statementId), props.value);
    const value = field.value == null ? '' : String(field.value);
    const choices = optionList(props.options);
    const tabs = (
      <ShadcnTabs value={value} onValueChange={next => { if (next != null) field.setValue(String(next)); }}>
        <ShadcnTabsList className={isFullWidth(props.block) ? 'w-full flex-wrap h-auto' : 'flex-wrap h-auto'}>
          {choices.map((o, i) => (
            <ShadcnTabsTrigger key={`${o.value}-${i}`} value={o.value}>
              {o.label}
            </ShadcnTabsTrigger>
          ))}
        </ShadcnTabsList>
      </ShadcnTabs>
    );
    if (!props.label) return tabs;
    return (
      <div className="grid gap-1.5">
        <ShadcnLabel>{props.label}</ShadcnLabel>
        {tabs}
      </div>
    );
  },
});

export const ShadcnQuoteComponent = defineComponent({
  name: BaseQuote.name,
  props: BaseQuote.props,
  description: BaseQuote.description,
  component: ({ props }) => (
    <Alert className="bg-muted/40">
      <AlertDescription className="text-foreground">
        <p>{String(props.text ?? '')}</p>
        {props.cite && <cite className="mt-1 block text-xs not-italic text-muted-foreground">— {String(props.cite)}</cite>}
      </AlertDescription>
    </Alert>
  ),
});

const detailSchema = z.object({ label: z.string(), value: z.string() });

export const ShadcnGenerationConfirmation = defineComponent({
  name: 'GenerationConfirmation',
  description: 'Review generation settings and confirm or return to editing in the preview.',
  props: z.object({ title: z.string(), details: z.array(detailSchema) }),
  component: function ShadcnGenerationConfirmationView({ props }) {
    const [decision, setDecision] = useState<'confirmed' | 'revise'>();
    return (
      <ShadcnCard className="w-full max-w-[520px] shadow-xs">
        <ShadcnCardHeader>
          <ShadcnCardTitle>{props.title}</ShadcnCardTitle>
        </ShadcnCardHeader>
        <ShadcnCardContent className="grid gap-4">
          <dl className="grid gap-2 text-sm m-0">
            {props.details.map(({ label, value }, index) => (
              <div key={`${index}:${label}`} className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-0 last:pb-0">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="m-0 font-medium tabular-nums text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          {decision ? (
            <div className="flex items-center gap-2">
              <ShadcnBadge variant={decision === 'confirmed' ? 'default' : 'secondary'}>
                {decision === 'confirmed' ? '已确认生成' : '已返回参数调整'}
              </ShadcnBadge>
              <ShadcnButton type="button" variant="outline" size="sm" onClick={() => setDecision(undefined)}>重新演示</ShadcnButton>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <ShadcnButton type="button" size="sm" onClick={() => setDecision('confirmed')}>确认生成</ShadcnButton>
              <ShadcnButton type="button" variant="outline" size="sm" onClick={() => setDecision('revise')}>返回调整</ShadcnButton>
            </div>
          )}
        </ShadcnCardContent>
      </ShadcnCard>
    );
  },
});

export const ShadcnStoryboardChoice = defineComponent({
  name: 'StoryboardChoice',
  description: 'Pick a storyboard option before applying the selection.',
  props: z.object({ title: z.string(), options: z.array(detailSchema).min(1) }),
  component: function ShadcnStoryboardChoiceView({ props }) {
    const baseId = useId();
    const [selected, setSelected] = useState('0');
    const [applied, setApplied] = useState('');
    const option = props.options[Number(selected)];
    return (
      <ShadcnCard className="w-full max-w-[520px] shadow-xs">
        <ShadcnCardHeader>
          <ShadcnCardTitle>{props.title}</ShadcnCardTitle>
        </ShadcnCardHeader>
        <ShadcnCardContent className="grid gap-4">
          <ShadcnRadioGroup value={selected} onValueChange={next => { if (next != null) { setSelected(String(next)); setApplied(''); } }}>
            {props.options.map(({ label, value }, index) => {
              const id = `${baseId}-${index}`;
              const active = selected === String(index);
              return (
                <label
                  key={`${index}:${label}`}
                  htmlFor={id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors ${active ? 'border-primary bg-muted/40' : 'border-border hover:bg-muted/30'}`}
                >
                  <ShadcnRadioGroupItem id={id} value={String(index)} className="mt-0.5" />
                  <span className="grid gap-0.5">
                    <span className="font-medium text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground">{value}</span>
                  </span>
                </label>
              );
            })}
          </ShadcnRadioGroup>
          <div className="flex items-center gap-2">
            <ShadcnButton type="button" size="sm" disabled={!option} onClick={() => setApplied(option?.label ?? '')}>采用分镜</ShadcnButton>
            {applied && <span className="text-xs text-muted-foreground" role="status">已采用「{applied}」</span>}
          </div>
        </ShadcnCardContent>
      </ShadcnCard>
    );
  },
});

export const ShadcnJobProgress = defineComponent({
  name: 'JobProgress',
  description: 'Inspect the progress of a staged creative task.',
  props: z.object({ title: z.string(), steps: z.array(z.string()).min(1) }),
  component: function ShadcnJobProgressView({ props }) {
    const [completed, setCompleted] = useState(0);
    const total = props.steps.length;
    const done = completed >= total;
    const percent = Math.round((completed / total) * 100);
    return (
      <ShadcnCard className="w-full max-w-[520px] shadow-xs">
        <ShadcnCardHeader className="flex flex-row items-center justify-between gap-2">
          <ShadcnCardTitle>{props.title}</ShadcnCardTitle>
          <output className="text-xs font-medium tabular-nums text-muted-foreground">{completed} / {total}</output>
        </ShadcnCardHeader>
        <ShadcnCardContent className="grid gap-4">
          <ShadcnProgress value={percent} aria-label={props.title} />
          <ol className="grid gap-2 text-sm list-none p-0 m-0">
            {props.steps.map((step, index) => (
              <li
                key={`${index}:${step}`}
                aria-current={index === completed ? 'step' : undefined}
                className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0"
              >
                <span className={index === completed ? 'font-medium text-foreground' : 'text-foreground'}>{step}</span>
                <ShadcnBadge variant={index < completed ? 'default' : index === completed ? 'secondary' : 'outline'}>
                  {index < completed ? '已完成' : index === completed ? '进行中' : '等待中'}
                </ShadcnBadge>
              </li>
            ))}
          </ol>
          <div>
            <ShadcnButton type="button" variant="outline" size="sm" onClick={() => setCompleted(current => current >= total ? 0 : current + 1)}>
              {done ? '重新演示' : '演示下一步'}
            </ShadcnButton>
          </div>
        </ShadcnCardContent>
      </ShadcnCard>
    );
  },
});

export const officialShadcnBaseOverrides = new Map<string, unknown>([
  ['Button', ShadcnButtonComponent],
  ['IconButton', ShadcnIconButtonComponent],
  ['Card', ShadcnCardComponent],
  ['Badge', ShadcnBadgeComponent],
  ['Divider', ShadcnDividerComponent],
  ['Table', ShadcnTableComponent],
  ['Input', ShadcnInputComponent],
  ['TextArea', ShadcnTextAreaComponent],
  ['Select', ShadcnSelectComponent],
  ['Checkbox', ShadcnCheckboxComponent],
  ['RadioGroup', ShadcnRadioGroupComponent],
  ['Slider', ShadcnSliderComponent],
  ['SegmentedControl', ShadcnSegmentedControlComponent],
  ['Quote', ShadcnQuoteComponent],
]);

export const officialShadcnCreativeComponents = [
  ShadcnGenerationConfirmation,
  ShadcnStoryboardChoice,
  ShadcnJobProgress,
];
