import type { ExperimentGraph, ExperimentNode } from '../shared/experiment';

export type CanvasUnitTopology = 'routes' | 'steps' | 'mixed';

export type CanvasUnitTaxonomy = {
  mode: CanvasUnitTopology;
  allLabel: string;
  showAllLabel: string;
  fitAllTitle: string;
  listLabel: string;
  expandListTitle: string;
  collapseListTitle: string;
  filterAriaLabel: string;
  viewLabel: string;
  switchViewLabel: string;
  statsText: (completed: number, total: number) => string;
  overviewHeading: (hasVideoContext: boolean, count: number) => string;
};

/**
 * Derives topology-aware UI vocabulary for the execution canvas:
 * - Parallel 1-step routes (2+ distinct plans, max 1 step per plan) -> "路线"
 * - Multi-route multi-step pipelines (2+ distinct plans, at least one has 2+ steps) -> "任务"
 * - Single-route / sequential or manual DAG -> "步骤"
 */
export function resolveCanvasUnitTaxonomy(
  graph: ExperimentGraph,
  steps: ReadonlyArray<Pick<ExperimentNode, 'id' | 'planId'>>,
): CanvasUnitTaxonomy {
  const stepCountByPlan = new Map<string, number>();
  for (const step of steps) {
    if (!step.planId) continue;
    stepCountByPlan.set(step.planId, (stepCountByPlan.get(step.planId) || 0) + 1);
  }
  const distinctPlans = stepCountByPlan.size;
  const maxStepsPerPlan = distinctPlans ? Math.max(...stepCountByPlan.values()) : 0;
  const hasParallelPlans = distinctPlans >= 2 || ((graph.plans?.length || 0) >= 2 && distinctPlans >= 2);

  const mode: CanvasUnitTopology = hasParallelPlans
    ? (maxStepsPerPlan <= 1 ? 'routes' : 'mixed')
    : 'steps';

  if (mode === 'routes') {
    return {
      mode,
      allLabel: '全部路线',
      showAllLabel: '显示全部路线',
      fitAllTitle: '适应全部路线',
      listLabel: '路线列表',
      expandListTitle: '展开路线列表',
      collapseListTitle: '收起路线列表',
      filterAriaLabel: '按类型筛选路线',
      viewLabel: '路线视图',
      switchViewLabel: '切换至路线视图',
      statsText: (completed, total) => `已完成 ${completed}/${total} 条路线`,
      overviewHeading: (hasVideoContext, count) => `${hasVideoContext ? '全片路线总览' : '并行路线总览'}（${count} 条）`,
    };
  }

  if (mode === 'mixed') {
    return {
      mode,
      allLabel: '全部任务',
      showAllLabel: '显示全部任务',
      fitAllTitle: '适应全部任务',
      listLabel: '任务列表',
      expandListTitle: '展开任务列表',
      collapseListTitle: '收起任务列表',
      filterAriaLabel: '按类型筛选任务',
      viewLabel: '任务视图',
      switchViewLabel: '切换至任务视图',
      statsText: (completed, total) => `已完成 ${completed}/${total} 项`,
      overviewHeading: (hasVideoContext, count) => `${hasVideoContext ? '全片任务总览' : '创作任务总览'}（${count} 项）`,
    };
  }

  return {
    mode,
    allLabel: '全部步骤',
    showAllLabel: '显示全部步骤',
    fitAllTitle: '适应全部步骤',
    listLabel: '步骤列表',
    expandListTitle: '展开步骤列表',
    collapseListTitle: '收起步骤列表',
    filterAriaLabel: '按类型筛选步骤',
    viewLabel: '步骤视图',
    switchViewLabel: '切换至步骤视图',
    statsText: (completed, total) => `已完成 ${completed}/${total} 步`,
    overviewHeading: (hasVideoContext, count) => `${hasVideoContext ? '全片故事板总览' : '创作步骤总览'}（${count} 步）`,
  };
}
