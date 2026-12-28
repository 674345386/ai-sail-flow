import { defaultGenerativeUILibrary as elements } from '@assistant-ui/generative-ui/react';
import { createLibrary } from '@openuidev/react-lang';
import { Clapperboard } from 'lucide-react';
import { useState } from 'react';
import { ApprovalCard } from '../components/assistant-ui/elements/approval-card';
import { JobProgress } from '../components/assistant-ui/elements/job-progress';
import { actions } from '../intelligent-ui/actions';
import { functions } from '../intelligent-ui/functions';
import { baseComponentGroups } from '../intelligent-ui/library';
import { adapt, assistantComponents } from './assistant-kit';
import { GenerationConfirmation, JobProgress as Progress, StoryboardChoice } from './creative-components';

// Keep the lab's simulated approvals and progress out of live conversations.
const creative = [
  adapt(GenerationConfirmation, function Approval({ props }) {
    const [state, setState] = useState<'request' | 'done' | 'denied'>('request');
    return (
      <>
        <ApprovalCard state={state} title={props.title} subtitle="请确认生成参数" details={props.details}
          icon={<Clapperboard size={17} />} allowOnceLabel="确认生成" denyLabel="返回调整"
          onAllowOnce={() => setState('done')} onDeny={() => setState('denied')}
          statusLabel={state === 'done' ? '已确认生成' : '已返回参数调整'} />
        {state !== 'request' && <button type="button" data-aui="button" data-aui-style="outline"
          onClick={() => setState('request')}>重新演示</button>}
      </>
    );
  }),
  adapt(StoryboardChoice, function Storyboard({ props }) {
    const [selected, setSelected] = useState(props.options[0].label);
    const [applied, setApplied] = useState('');
    const options = props.options.map(({ label, value }) => ({ label, value: label, description: value }));
    return (
      <elements.Card.render $status="done" title={props.title}>
        <elements.RadioGroup.render $status="done" label={props.title} options={options}
          defaultValue={options[0].value} $action={{ type: 'select' }}
          $dispatch={({ $input }: { $input?: unknown }) => { setSelected(String($input)); setApplied(''); }} />
        <elements.Button.render $status="done" buttonStyle="primary" label="采用分镜"
          $action={{ type: 'apply' }} $dispatch={() => setApplied(selected)} />
        {applied && <p role="status">已采用「{applied}」</p>}
      </elements.Card.render>
    );
  }),
  adapt(Progress, function ProgressDemo({ props }) {
    const [completed, setCompleted] = useState(0);
    const stages = props.steps.map(name => ({ name, weight: 1 }));
    const done = completed === stages.length;
    return (
      <>
        <JobProgress title={props.title} stages={stages} stageIndex={completed} stageProgress={0}
          eta={completed + ' / ' + stages.length} />
        <elements.Button.render $status="done" buttonStyle="outline" label={done ? '重新演示' : '演示下一步'}
          $action={{ type: 'next' }} $dispatch={() => setCompleted(done ? 0 : completed + 1)} />
      </>
    );
  }),
];

export const assistantPreviewLibrary = createLibrary({
  root: 'Col',
  components: [...assistantComponents, ...creative],
  functions,
  actions,
  componentGroups: [
    ...baseComponentGroups,
    { name: '创作流程', components: creative.map(component => component.name) },
  ],
});
