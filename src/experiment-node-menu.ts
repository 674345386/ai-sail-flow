import { experimentKindLabels, type ExperimentGraph, type ExperimentNode } from '../shared/experiment';
import type { CanvasModel } from './experiment-canvas-model';
import type { TurnCanvasItem, TurnCanvasTurn } from './experiment-turns';

export type NodeMenuIconName =
  | 'play'
  | 'eye'
  | 'side-chat'
  | 'sliders'
  | 'layout-grid'
  | 'rotate-ccw'
  | 'image'
  | 'film'
  | 'pencil'
  | 'sparkles'
  | 'copy'
  | 'bookmark'
  | 'unlink'
  | 'trash';

export type NodeMenuAction =
  | { type: 'run-step'; stepId: string }
  | { type: 'preview-node'; targetId: string }
  | { type: 'open-side-chat'; nodeId: string }
  | { type: 'open-inspector'; nodeId: string; turnInstanceId?: string }
  | { type: 'bracket-to-turns'; nodeId: string }
  | { type: 'regen-branch'; stepId?: string; canonicalId?: string; recordedRunId?: string }
  | { type: 'next-from'; nodeId: string; kind: 'image' | 'video' | 'step' }
  | { type: 'propose-from'; nodeId: string }
  | { type: 'duplicate-node'; nodeId: string }
  | { type: 'toggle-pin'; nodeId: string; nextRole: 'reference' | null }
  | { type: 'unlink-turn-input'; sourceId: string; targetId: string }
  | { type: 'delete-node'; targetId: string };

export type NodeMenuEntrySpec =
  | { kind: 'divider'; id: string }
  | {
      kind: 'item';
      id: string;
      label: string;
      hint?: string;
      shortcut?: string;
      icon: NodeMenuIconName;
      accent?: boolean;
      danger?: boolean;
      disabled?: boolean;
      disabledReason?: string;
      action: NodeMenuAction;
    };

export type NodeMenuSpec = {
  title: string;
  subtitle?: string;
  items: NodeMenuEntrySpec[];
};

export type BuildNodeMenuInput = {
  graph: ExperimentGraph;
  canonicalId?: string;
  turnEntry?: TurnCanvasItem;
  ownerTurn?: TurnCanvasTurn;
  turnTargetOutputId?: string;
  bracketMode: boolean;
  busy: boolean;
  hasVideoContext: boolean;
  models: Pick<CanvasModel, 'kind'>[];
  isNodeProtected: (nodeId: string) => boolean;
};

function normalizeDividers(entries: NodeMenuEntrySpec[]): NodeMenuEntrySpec[] {
  const result: NodeMenuEntrySpec[] = [];
  for (const entry of entries) {
    if (entry.kind === 'divider') {
      if (result.length === 0 || result[result.length - 1].kind === 'divider') continue;
    }
    result.push(entry);
  }
  while (result.length > 0 && result[result.length - 1].kind === 'divider') {
    result.pop();
  }
  return result;
}

/**
 * Single Source of Truth for the unified node action menu.
 * Shared by node right-click, the node "+" handle left-click, and the canvas toolbar "+" button.
 */
export function buildNodeContextMenuSpec({
  graph,
  canonicalId,
  turnEntry,
  ownerTurn,
  turnTargetOutputId,
  bracketMode,
  busy,
  hasVideoContext,
  models,
  isNodeProtected,
}: BuildNodeMenuInput): NodeMenuSpec {
  const canonicalNode: ExperimentNode | undefined = canonicalId
    ? graph.nodes.find(n => n.id === canonicalId)
    : undefined;
  const stepForNode: ExperimentNode | undefined = turnEntry?.role === 'output'
    ? graph.nodes.find(n => n.id === turnEntry.stepId)
    : canonicalNode?.kind === 'step'
      ? canonicalNode
      : canonicalNode
        ? graph.nodes.find(n => n.kind === 'step' && canonicalNode.inputs.includes(n.id))
        : undefined;
  const displayNode = turnEntry?.item || canonicalNode;
  const hasMediaPreview = !!displayNode?.url && (displayNode.mediaType === 'image' || displayNode.mediaType === 'video');
  const canExecuteStep =
    !bracketMode &&
    !!stepForNode &&
    (!ownerTurn?.runId || stepForNode.status === 'planned' || stepForNode.status === 'stale' || stepForNode.status === 'failed') &&
    !graph.runs?.some(r => r.stepId === stepForNode.id && r.status === 'running');
  const deleteTargetId = canonicalId || turnEntry?.stepId;
  const deleteProtected = turnEntry?.role === 'output'
    ? !!ownerTurn?.runId || isNodeProtected(turnEntry.stepId)
    : deleteTargetId
      ? isNodeProtected(deleteTargetId)
      : true;

  const title = displayNode?.title ? displayNode.title.slice(0, 22) : '节点操作';
  const subtitle = turnEntry
    ? turnEntry.role === 'input'
      ? turnEntry.inputKind === 'reference'
        ? '参考素材'
        : '上游输入'
      : ownerTurn?.runId
        ? '轮次输出'
        : '待执行输出'
    : canonicalNode
      ? experimentKindLabels[canonicalNode.kind]
      : undefined;

  const items: NodeMenuEntrySpec[] = [];

  if (canExecuteStep && stepForNode) {
    const stepIsFailed = stepForNode.status === 'failed' || displayNode?.status === 'failed';
    items.push({
      kind: 'item',
      id: 'run-step',
      label: stepIsFailed ? '仅重试此节点' : '仅执行此节点',
      icon: 'play',
      accent: true,
      disabled: busy,
      action: { type: 'run-step', stepId: stepForNode.id },
    });
  }

  if (hasMediaPreview) {
    items.push({
      kind: 'item',
      id: 'preview-node',
      label: '放大预览',
      icon: 'eye',
      action: { type: 'preview-node', targetId: turnEntry ? turnEntry.id : canonicalNode!.id },
    });
  }

  if (canonicalNode && (canonicalNode.mediaType === 'image' || canonicalNode.kind === 'artifact')) {
    items.push({
      kind: 'item',
      id: 'open-side-chat',
      label: '在 Side Chat 中独立精修',
      hint: '继承主会话上下文，不污染主对话',
      icon: 'side-chat',
      accent: true,
      action: { type: 'open-side-chat', nodeId: canonicalNode.id },
    });
  }

  if (canonicalNode && !bracketMode) {
    items.push({
      kind: 'item',
      id: 'open-inspector',
      label: '节点详情与参数',
      icon: 'sliders',
      action: { type: 'open-inspector', nodeId: canonicalNode.id, turnInstanceId: turnEntry?.id },
    });
  } else if (bracketMode && canonicalNode) {
    items.push({
      kind: 'item',
      id: 'bracket-inspector',
      label: '打开节点详情',
      icon: 'sliders',
      action: { type: 'open-inspector', nodeId: canonicalNode.id },
    });
    items.push({
      kind: 'item',
      id: 'bracket-to-turns',
      label: '在树控轮次中编辑',
      icon: 'layout-grid',
      action: { type: 'bracket-to-turns', nodeId: canonicalNode.id },
    });
  }

  const hasImageModel = models.some(m => m.kind === 'image');
  const hasVideoOption = models.some(m => m.kind === 'video') || hasVideoContext;
  const isVideoNode = displayNode?.mediaType === 'video';

  if (!bracketMode && (stepForNode || canonicalNode)) {
    items.push({ kind: 'divider', id: 'div-node-create' });

    items.push({
      kind: 'item',
      id: 'regen-branch',
      label: '重新生成（新版本）',
      hint: '沿用原输入再生成一版，保留当前结果',
      icon: 'rotate-ccw',
      disabled: busy,
      action: {
        type: 'regen-branch',
        stepId: stepForNode?.id,
        canonicalId: canonicalNode?.id,
        recordedRunId: canonicalNode?.runId,
      },
    });

    if (canonicalNode) {
      if (hasImageModel) {
        items.push({
          kind: 'item',
          id: 'next-image',
          label: isVideoNode ? '基于此继续创作图片' : '基于此编辑 / 继续创作图片',
          hint: isVideoNode ? undefined : '基于当前结果继续修改或二次创作',
          icon: 'image',
          disabled: busy,
          action: { type: 'next-from', nodeId: canonicalNode.id, kind: 'image' },
        });
      }

      if (hasVideoOption) {
        items.push({
          kind: 'item',
          id: 'next-video',
          label: isVideoNode ? '基于此编辑 / 制作视频' : '基于此制作视频',
          hint: isVideoNode ? '基于当前结果继续修改或二次创作' : undefined,
          icon: 'film',
          disabled: busy,
          action: { type: 'next-from', nodeId: canonicalNode.id, kind: 'video' },
        });
      }

      if (!hasImageModel && !hasVideoOption) {
        items.push({
          kind: 'item',
          id: 'next-step-edit',
          label: '编辑 / 基于此继续创作',
          hint: '基于当前结果继续修改或二次创作',
          icon: 'pencil',
          disabled: busy,
          action: { type: 'next-from', nodeId: canonicalNode.id, kind: 'step' },
        });
      }

      if (canonicalNode.kind === 'artifact' && canonicalNode.status === 'completed') {
        items.push({
          kind: 'item',
          id: 'propose-from',
          label: '基于此发起路线提案',
          icon: 'sparkles',
          disabled: busy,
          action: { type: 'propose-from', nodeId: canonicalNode.id },
        });
      }
    }
  }

  if (!bracketMode) {
    items.push({ kind: 'divider', id: 'div-node-org' });
    if (canonicalNode) {
      items.push({
        kind: 'item',
        id: 'duplicate-node',
        label: '复制节点',
        icon: 'copy',
        disabled: busy,
        action: { type: 'duplicate-node', nodeId: canonicalNode.id },
      });
      if (canonicalNode.kind === 'asset' || canonicalNode.kind === 'artifact') {
        items.push({
          kind: 'item',
          id: 'toggle-pin',
          label: canonicalNode.assetRole ? '取消资产圣经锚点' : '固定到资产圣经',
          icon: 'bookmark',
          disabled: busy,
          action: {
            type: 'toggle-pin',
            nodeId: canonicalNode.id,
            nextRole: canonicalNode.assetRole ? null : 'reference',
          },
        });
      }
    }
    if (turnEntry?.role === 'input' && !ownerTurn?.runId && turnTargetOutputId) {
      items.push({
        kind: 'item',
        id: 'unlink-turn-input',
        label: '从本轮移除此参考',
        icon: 'unlink',
        danger: true,
        disabled: busy,
        action: { type: 'unlink-turn-input', sourceId: turnEntry.id, targetId: turnTargetOutputId },
      });
    }
    if (deleteTargetId) {
      items.push({ kind: 'divider', id: 'div-node-danger' });
      items.push({
        kind: 'item',
        id: 'delete-node',
        label: '删除节点',
        shortcut: '⌫',
        icon: 'trash',
        danger: true,
        disabled: busy || deleteProtected,
        disabledReason: deleteProtected ? '已有执行记录，保留以追溯产物' : undefined,
        action: { type: 'delete-node', targetId: deleteTargetId },
      });
    }
  }

  return {
    title,
    subtitle,
    items: normalizeDividers(items),
  };
}
