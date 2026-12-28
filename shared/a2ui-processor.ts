import { MessageProcessor, type ActionListener } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { ActionMessageSchema, AgentToRendererMessageSchema, type ActionMessage } from '@a2ui/web_core/v1_0';
import { readA2uiMessages } from './a2ui';

// A panel can send user events to chat. It cannot navigate the browser,
// request RPCs, register a different catalog or run workspace tools directly.
const catalog = basicCatalog.copyWith({
  functions: [...basicCatalog.functions.values()].filter(fn => fn.name !== 'openUrl'),
});

export function isA2uiAction(value: unknown): value is ActionMessage {
  const result = ActionMessageSchema.safeParse(value);
  return result.success && !!result.data.action.name.trim() && JSON.stringify(value).length <= 6000;
}

export function createA2uiProcessor(source: string, onAction?: ActionListener) {
  const processor = new MessageProcessor([catalog], onAction, { version: '1.0' });
  try {
    for (const raw of readA2uiMessages(source)) {
      const message = AgentToRendererMessageSchema.parse(raw);
      if ('createSurface' in message) {
        const { catalogId, sendDataModel } = message.createSurface;
        if ((catalogId && catalogId !== catalog.id) || sendDataModel) throw new Error('仅支持内置组件和显式事件参数。');
      } else if (!('updateComponents' in message || 'updateDataModel' in message || 'deleteSurface' in message)) {
        throw new Error('不支持远程调用。');
      }
      const components = 'createSurface' in message ? message.createSurface.components
        : 'updateComponents' in message ? message.updateComponents.components : undefined;
      for (const item of components ?? []) {
        if (!catalog.components.has(item.component)) throw new Error('不支持该组件。');
        if (item.component === 'Button' && (!item.action || typeof item.action !== 'object' || !('event' in item.action))) {
          throw new Error('按钮只能提交聊天事件。');
        }
      }
      processor.processMessages(message);
    }
    if (!processor.getSurfaces().size) throw new Error('没有可显示的界面。');
    for (const surface of processor.getSurfaces().values()) {
      if (!surface.componentsModel.has('root') || surface.componentsModel.validateReferences().length) {
        throw new Error('组件树不完整。');
      }
    }
    return processor;
  } catch (error) {
    processor.dispose();
    throw error;
  }
}
