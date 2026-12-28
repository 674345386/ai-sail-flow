import type { ActionMessage } from '@a2ui/web_core/v1_0';

// The agent streams one complete v1.0 transport message per line. A finished
// block may also contain a JSON array, as in the official React examples.
export const A2UI_BASIC_CATALOG = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

// The chat transcript keeps a human-readable record. Only the model receives
// the protocol envelope, including the originating surface and component ids.
export function a2uiActionText({ action }: ActionMessage): string {
  const fields = Object.entries(action.context).map(([name, value]) => {
    const text = Array.isArray(value) ? value.join('、') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
    return `${name} ${text}`.trim();
  });
  return [action.userMessage?.trim() || action.name, fields.join(' · ')].filter(Boolean).join('\n');
}

export function readA2uiMessages(source: string): unknown[] {
  if (source.length > 120_000) throw new Error('A2UI 面板过大。');
  let messages: unknown[];
  try {
    const parsed = JSON.parse(source);
    messages = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    messages = source.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  }
  if (!messages.length || messages.length > 128) throw new Error('A2UI 消息数量无效。');
  return messages;
}

export function a2uiPanelTitle(source: string): string {
  try {
    for (const message of readA2uiMessages(source)) {
      if (!message || typeof message !== 'object') continue;
      const update = 'updateComponents' in message ? message.updateComponents
        : 'createSurface' in message ? message.createSurface : null;
      if (!update || typeof update !== 'object' || !('components' in update) || !Array.isArray(update.components)) continue;
      const title = update.components.find(item => item?.component === 'Text' && typeof item.text === 'string' && item.text.trim());
      if (title) return title.text.trim().split('\n')[0].replace(/^#+\s*|\*\*/g, '').slice(0, 100);
    }
  } catch { /* Incomplete or invalid panels keep a readable artifact name. */ }
  return '交互界面';
}
