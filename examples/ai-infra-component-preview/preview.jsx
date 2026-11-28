import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Braces, CircuitBoard, Cpu, GitBranch, Layers3, ListChecks } from 'lucide-react';
import { Card, Checkbox, ConfigProvider, Progress, Tabs, Tag } from 'antd';
import { ThoughtChain } from '@ant-design/x';
import { defineCatalog } from '@json-render/core';
import { createStateStore, defineRegistry, JSONUIProvider, Renderer } from '@json-render/react';
import { schema } from '@json-render/react/schema';
import { shadcnComponents } from '@json-render/shadcn';
import { shadcnComponentDefinitions } from '@json-render/shadcn/catalog';
import { Tabs as RadixTabs } from 'radix-ui';
import { z } from 'zod';
import { days, metrics, stages, taskCount } from './plan.js';

const sources = {
  shadcn: { label: 'Vercel / shadcn', href: 'https://github.com/vercel-labs/json-render' },
  ant: { label: 'Ant Design X', href: 'https://github.com/ant-design/x' },
};

const progressKey = 'sop-ai-infra-component-preview-v1';

function initialState() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(progressKey) || '{}');
  } catch {
    saved = {};
  }
  const checked = Object.fromEntries(days.flatMap(day => day.tasks.map(task => [task.id, saved?.checked?.[task.id] === true])));
  return {
    variant: saved?.variant === 'ant' ? 'ant' : 'shadcn',
    day: saved?.day === 'day1' ? 'day1' : 'day2',
    stage: stages.some(stage => stage.id === saved?.stage) ? saved.stage : 'scheduler',
    checked,
  };
}

const planStore = createStateStore(initialState());

function usePlan() {
  return useSyncExternalStore(planStore.subscribe, planStore.getSnapshot, planStore.getSnapshot);
}

function saveProgress() {
  try {
    localStorage.setItem(progressKey, JSON.stringify(planStore.getSnapshot()));
  } catch {
    // The preview is still usable when local storage is unavailable.
  }
}

const phaseIcons = [Braces, GitBranch, Layers3, Cpu];

function StageFlow() {
  const { stage: selected } = usePlan();
  const active = stages.find(stage => stage.id === selected);
  return (
    <div className="flow-body">
      <h2><CircuitBoard size={19} aria-hidden="true" />推理请求链路</h2>
      <div className="stage-grid" role="group" aria-label="选择推理环节">
        {stages.map(({ id, title, term }, index) => {
          const Icon = phaseIcons[index];
          return (
            <div className="stage-cell" key={id}>
              <button className="stage-button" type="button" aria-pressed={selected === id} onClick={() => planStore.set('/stage', id)}>
                <Icon size={17} aria-hidden="true" />
                <strong>{title}</strong><span>{term}</span>
              </button>
              {index < stages.length - 1 && <ArrowRight className="stage-arrow" size={15} aria-hidden="true" />}
            </div>
          );
        })}
      </div>
      <div className="stage-detail" aria-live="polite">
        {active ? <><strong>{active.bottleneck}</strong><p>{active.detail}</p></> : <p>选一个节点查看常见瓶颈。</p>}
      </div>
    </div>
  );
}

function TaskRow({ task, children }) {
  const { checked } = usePlan();
  return (
    <li className="task-row" data-complete={checked[task.id] || undefined}>
      <span className="task-time">{task.time}</span>
      <div className="task-content">
        {children}
        <p>{task.description}</p>
      </div>
      <div className="task-priority">
        {task.badge}
      </div>
    </li>
  );
}

function DayOverview({ day, variant }) {
  const { checked } = usePlan();
  const done = day.tasks.filter(task => checked[task.id]).length;
  const percent = Math.round(100 * done / day.tasks.length);
  return (
    <div className="day-overview">
      <div className="day-caption">
        <div><h3>{day.title}</h3><span>{day.hours}</span></div>
        <span className="day-count" aria-live="polite">{done} / {day.tasks.length} 项完成</span>
      </div>
      {variant === 'ant' ? <Progress percent={percent} size="small" showInfo={false} /> : <ShadcnAtom type="Progress" props={{ value: percent }} />}
    </div>
  );
}

const shadcnNames = ['Badge', 'Card', 'Tabs', 'Checkbox', 'Progress'];
const catalog = defineCatalog(schema, {
  components: {
    ...Object.fromEntries(shadcnNames.map(name => [name, shadcnComponentDefinitions[name]])),
    StageFlow: { props: z.object({}), description: 'Interactive request pipeline.' },
    DayPanel: { props: z.object({ day: z.string() }), description: 'Learning tasks for one day.' },
    TaskRow: { props: z.object({ day: z.string(), id: z.string() }), description: 'Time and notes for one task.' },
  },
  actions: {},
});

const { registry } = defineRegistry(catalog, {
  components: {
    ...Object.fromEntries(shadcnNames.map(name => [name, shadcnComponents[name]])),
    StageFlow,
    DayPanel: ({ props, children }) => {
      const day = days.find(item => item.id === props.day);
      return (
        <RadixTabs.Content value={day.id} className="day-panel">
          <DayOverview day={day} variant="shadcn" />
          <ul className="task-list">{children}</ul>
        </RadixTabs.Content>
      );
    },
    TaskRow: ({ props, children }) => {
      const task = days.find(day => day.id === props.day).tasks.find(item => item.id === props.id);
      const badge = <ShadcnAtom type="Badge" props={{ text: task.required ? '必做' : '选做', variant: task.required ? 'secondary' : 'outline' }} />;
      return <TaskRow task={{ ...task, badge }}>{children}</TaskRow>;
    },
  },
});

function ShadcnAtom({ type, props }) {
  return <Renderer registry={registry} spec={{ root: 'item', elements: { item: { type, props } } }} />;
}

const flowSpec = {
  root: 'flow-card',
  elements: {
    'flow-card': { type: 'Card', props: { className: 'shadcn-flow-card' }, children: ['flow'] },
    flow: { type: 'StageFlow', props: {} },
  },
};

const taskElements = Object.fromEntries(days.flatMap(day => day.tasks.flatMap(task => [
  [task.id, { type: 'TaskRow', props: { id: task.id, day: day.id }, children: [`check-${task.id}`] }],
  [`check-${task.id}`, { type: 'Checkbox', props: { name: `check-${task.id}`, label: task.title, checked: { $bindState: `/checked/${task.id}` } } }],
])));

const scheduleSpec = {
  root: 'tabs',
  elements: {
    tabs: {
      type: 'Tabs',
      props: { tabs: days.map(day => ({ label: day.label, value: day.id })), value: { $bindState: '/day' } },
      children: days.map(day => day.id),
    },
    ...Object.fromEntries(days.map(day => [day.id, { type: 'DayPanel', props: { day: day.id }, children: day.tasks.map(task => task.id) }])),
    ...taskElements,
  },
};

const antTheme = {
  token: {
    colorPrimary: '#3156b0', colorText: '#17233b', colorTextSecondary: '#52617a',
    colorBgContainer: '#ffffff', colorBorderSecondary: '#dfe6f1', borderRadius: 8, borderRadiusLG: 12,
    fontFamily: 'var(--preview-font)',
  },
  components: { Tabs: { horizontalMargin: '0' }, Card: { bodyPadding: 20 } },
};

function AntFlow() {
  const { stage } = usePlan();
  return (
    <Card className="ant-flow-card" title={<h2><CircuitBoard size={19} aria-hidden="true" />推理请求链路</h2>} size="small">
      <ThoughtChain
        expandedKeys={stage ? [stage] : []}
        onExpand={keys => planStore.set('/stage', keys.find(key => key !== stage) ?? '')}
        items={stages.map((item, index) => {
          const Icon = phaseIcons[index];
          return {
            key: item.id,
            icon: <Icon size={17} aria-hidden="true" />,
            title: item.title,
            description: item.term,
            collapsible: true,
            content: <div className="thought-detail"><strong>{item.bottleneck}</strong><p>{item.detail}</p></div>,
          };
        })}
      />
    </Card>
  );
}

function AntSchedule() {
  const { day, checked } = usePlan();
  return (
    <Card className="ant-schedule-card" size="small" title={<h2><ListChecks size={19} aria-hidden="true" />两天任务</h2>}>
      <Tabs
        activeKey={day}
        onChange={value => planStore.set('/day', value)}
        items={days.map(item => ({
          key: item.id,
          label: item.label,
          children: (
            <div className="day-panel">
              <DayOverview day={item} variant="ant" />
              <ul className="task-list">
                {item.tasks.map(task => (
                  <TaskRow key={task.id} task={{ ...task, badge: <Tag color={task.required ? 'blue' : 'default'}>{task.required ? '必做' : '选做'}</Tag> }}>
                    <Checkbox checked={checked[task.id]} onChange={event => planStore.set(`/checked/${task.id}`, event.target.checked)}>{task.title}</Checkbox>
                  </TaskRow>
                ))}
              </ul>
            </div>
          ),
        }))}
      />
    </Card>
  );
}

function PlanHeader({ variant }) {
  const { checked } = usePlan();
  const complete = Object.values(checked).filter(Boolean).length;
  const percent = Math.round(100 * complete / taskCount);
  return (
    <header className="plan-header">
      <div>
        <h1>2 天极限入门 AI Infra</h1>
        <p className="plan-deck">用两天跑通一个可演示的推理服务，讲清请求调度、显存与算力成本。训练侧聚焦并行策略和显存。</p>
        <div className="metrics">
          {metrics.map((metric, index) => variant === 'ant'
            ? <Tag key={metric} color={index === 2 ? 'green' : 'default'}>{metric}</Tag>
            : <ShadcnAtom key={metric} type="Badge" props={{ text: metric, variant: index === 2 ? 'default' : 'secondary' }} />)}
        </div>
      </div>
      <div className="overall-progress">
        <span>学习进度</span>
        <strong aria-live="polite">{complete}<span> / {taskCount} 项</span></strong>
        {variant === 'ant' ? <Progress percent={percent} size="small" showInfo={false} /> : <ShadcnAtom type="Progress" props={{ value: percent }} />}
      </div>
    </header>
  );
}

function PlanFooter({ variant }) {
  return (
    <footer className="plan-footer">
      <div><strong>最终交付</strong><span>吞吐–延迟曲线、成本表和可复现 README</span></div>
      <a href={sources[variant].href} target="_blank" rel="noreferrer">查看组件源码 <ArrowRight size={14} aria-hidden="true" /></a>
    </footer>
  );
}

export function Preview() {
  const { variant } = usePlan();
  return (
    <div className="preview" data-variant={variant}>
      <div className="preview-frame">
        <div className="preview-bar">
          <span>组件方案对照</span>
          <div className="variant-switch" role="group" aria-label="切换组件方案">
            {Object.entries(sources).map(([key, source]) => (
              <button type="button" key={key} aria-pressed={variant === key} onClick={() => planStore.set('/variant', key)}>{source.label}</button>
            ))}
          </div>
        </div>
        {variant === 'shadcn' ? (
          <JSONUIProvider registry={registry} store={planStore}>
            <main className="plan-board shadcn-board">
              <PlanHeader variant="shadcn" />
              <Renderer spec={flowSpec} registry={registry} />
              <section className="shadcn-schedule" aria-labelledby="schedule-title">
                <h2 id="schedule-title"><ListChecks size={19} aria-hidden="true" />两天任务</h2>
                <Renderer spec={scheduleSpec} registry={registry} />
              </section>
              <PlanFooter variant="shadcn" />
            </main>
          </JSONUIProvider>
        ) : (
          <ConfigProvider theme={antTheme}>
            <main className="plan-board ant-board">
              <PlanHeader variant="ant" />
              <div className="ant-plan-grid"><AntSchedule /><AntFlow /></div>
              <PlanFooter variant="ant" />
            </main>
          </ConfigProvider>
        )}
      </div>
    </div>
  );
}

if (typeof document !== 'undefined') {
  planStore.subscribe(saveProgress);
  createRoot(document.getElementById('root')).render(<Preview />);
}
