import { defineComponent } from '@openuidev/react-lang';
import { useId, useState } from 'react';
import { z } from 'zod/v4';

const detail = z.object({ label: z.string(), value: z.string() });

export const GenerationConfirmation = defineComponent({
  name: 'GenerationConfirmation',
  description: 'Review generation settings and confirm or return to editing in the preview.',
  props: z.object({ title: z.string(), details: z.array(detail) }),
  component: function GenerationConfirmationView({ props }) {
    const [decision, setDecision] = useState<'confirmed' | 'revise'>();

    return (
      <section className="iui-card lab-creative-card" aria-label={props.title}>
        <h5>{props.title}</h5>
        <dl className="lab-creative-details">
          {props.details.map(({ label, value }, index) => (
            <div key={`${index}:${label}`}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {decision ? (
          <div className="lab-creative-actions">
            <p role="status">{decision === 'confirmed' ? '已确认生成' : '已返回参数调整'}</p>
            <button type="button" className="iui-button iui-button-outline iui-button-sm" onClick={() => setDecision(undefined)}>重新演示</button>
          </div>
        ) : (
          <div className="lab-creative-actions">
            <button type="button" className="iui-button iui-button-solid iui-button-sm" onClick={() => setDecision('confirmed')}>确认生成</button>
            <button type="button" className="iui-button iui-button-outline iui-button-sm" onClick={() => setDecision('revise')}>返回调整</button>
          </div>
        )}
      </section>
    );
  },
});

export const StoryboardChoice = defineComponent({
  name: 'StoryboardChoice',
  description: 'Pick a storyboard option before applying the selection.',
  props: z.object({ title: z.string(), options: z.array(detail).min(1) }),
  component: function StoryboardChoiceView({ props }) {
    const name = useId();
    const [selected, setSelected] = useState(0);
    const [applied, setApplied] = useState('');
    const option = props.options[selected];

    return (
      <section className="iui-card lab-creative-card" aria-label={props.title}>
        <fieldset className="lab-creative-options">
          <legend>{props.title}</legend>
          {props.options.map(({ label, value }, index) => (
            <label key={`${index}:${label}`}>
              <input type="radio" name={name} checked={selected === index} onChange={() => { setSelected(index); setApplied(''); }} />
              <span><strong>{label}</strong><small>{value}</small></span>
            </label>
          ))}
        </fieldset>
        <div className="lab-creative-actions">
          <button type="button" className="iui-button iui-button-solid iui-button-sm" disabled={!option} onClick={() => setApplied(option?.label ?? '')}>采用分镜</button>
          {applied && <p role="status">已采用「{applied}」</p>}
        </div>
      </section>
    );
  },
});

export const JobProgress = defineComponent({
  name: 'JobProgress',
  description: 'Inspect the progress of a staged creative task.',
  props: z.object({ title: z.string(), steps: z.array(z.string()).min(1) }),
  component: function JobProgressView({ props }) {
    const [completed, setCompleted] = useState(0);
    const total = props.steps.length;
    const done = completed >= total;

    return (
      <section className="iui-card lab-creative-card" aria-label={props.title}>
        <div className="lab-creative-progress-head">
          <h5>{props.title}</h5>
          <output aria-label="已完成步骤">{completed} / {total}</output>
        </div>
        <progress value={completed} max={total} aria-label={props.title} />
        <ol className="lab-creative-progress-steps">
          {props.steps.map((step, index) => (
            <li key={`${index}:${step}`} aria-current={index === completed ? 'step' : undefined}>
              <span>{step}</span>
              <span>{index < completed ? '已完成' : index === completed ? '进行中' : '等待中'}</span>
            </li>
          ))}
        </ol>
        <div className="lab-creative-actions">
          <button type="button" className="iui-button iui-button-outline iui-button-sm" onClick={() => setCompleted(current => current >= total ? 0 : current + 1)}>
            {done ? '重新演示' : '演示下一步'}
          </button>
        </div>
      </section>
    );
  },
});

export const creativePreviewComponents = [GenerationConfirmation, StoryboardChoice, JobProgress];
