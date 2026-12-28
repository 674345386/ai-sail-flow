import type { ComparisonType } from './catalogs';

// Translate only bundled comparison fixtures that have a basic-catalog equivalent.
export type A2uiExample = { id: string; code: string; native?: boolean };

const atomicIds = new Set([
  'generation-confirmation', 'storyboard-choice', 'job-progress',
  'buttons', 'icon-button', 'card', 'layout', 'text', 'badge', 'divider', 'list', 'markdown', 'code',
  'image', 'carousel', 'table', 'input', 'select', 'checkbox', 'radio', 'slider', 'date', 'form',
  'component:Pressable', 'component:Video', 'component:Icon', 'component:Tabs', 'component:Modal',
]);

export function atomicA2uiExample(type: ComparisonType): A2uiExample | undefined {
  if (!atomicIds.has(type.id)) return;
  const native = !type.variants.intelligent;
  const code = type.variants[native ? 'native' : 'intelligent']?.source;
  if (code) return { id: type.id, code, native };
}

const unsupported: Record<string, string> = {
  game: 'HTML 游戏', html: 'HTML 游戏', svg: '交互式 SVG', origami: 'SVG 折纸图解',
  room: 'SVG 房间配色', timer: '实时倒计时', heatmap: '色阶热力图', pronunciation: '设备语音朗读',
};

export function a2uiUnavailableReason(id: string) {
  return unsupported[id] ? `A2UI 基础组件库不支持此示例所需的${unsupported[id]}。` : '';
}
