import { useCallback, useEffect, useState } from 'react';

export type ConversationWidth = 'narrow' | 'default' | 'wide' | 'fill';

export interface ChatLayoutPreferences {
  conversationWidth: ConversationWidth;
  showContextIndicator: boolean;
}

export const CHAT_LAYOUT_STORAGE_KEY = 'sop-chat-layout-v1';
export const CHAT_LAYOUT_CHANGE_EVENT = 'sop-chat-layout-change';

export const DEFAULT_CHAT_LAYOUT: ChatLayoutPreferences = {
  conversationWidth: 'default',
  showContextIndicator: true,
};

export const CONVERSATION_WIDTH_OPTIONS: { value: ConversationWidth; label: string }[] = [
  { value: 'narrow', label: '窄' },
  { value: 'default', label: '默认' },
  { value: 'wide', label: '宽' },
  { value: 'fill', label: '铺满' },
];

function normalizeWidth(value: unknown): ConversationWidth {
  return value === 'narrow' || value === 'default' || value === 'wide' || value === 'fill'
    ? value
    : DEFAULT_CHAT_LAYOUT.conversationWidth;
}

export function readChatLayoutPreferences(): ChatLayoutPreferences {
  try {
    const raw = localStorage.getItem(CHAT_LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_CHAT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<ChatLayoutPreferences>;
    return {
      conversationWidth: normalizeWidth(parsed.conversationWidth),
      showContextIndicator: typeof parsed.showContextIndicator === 'boolean'
        ? parsed.showContextIndicator
        : DEFAULT_CHAT_LAYOUT.showContextIndicator,
    };
  } catch {
    return DEFAULT_CHAT_LAYOUT;
  }
}

export function writeChatLayoutPreferences(next: ChatLayoutPreferences): void {
  try {
    localStorage.setItem(CHAT_LAYOUT_STORAGE_KEY, JSON.stringify(next));
  } catch { /* ignore storage errors */ }
  window.dispatchEvent(new CustomEvent<ChatLayoutPreferences>(CHAT_LAYOUT_CHANGE_EVENT, { detail: next }));
}

export function useChatLayoutPreferences(): {
  preferences: ChatLayoutPreferences;
  update: (patch: Partial<ChatLayoutPreferences>) => void;
  reset: () => void;
} {
  const [preferences, setPreferences] = useState<ChatLayoutPreferences>(() => readChatLayoutPreferences());

  useEffect(() => {
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<ChatLayoutPreferences>).detail;
      if (detail) setPreferences(detail);
      else setPreferences(readChatLayoutPreferences());
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === CHAT_LAYOUT_STORAGE_KEY) setPreferences(readChatLayoutPreferences());
    };
    window.addEventListener(CHAT_LAYOUT_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHAT_LAYOUT_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = useCallback((patch: Partial<ChatLayoutPreferences>) => {
    const next: ChatLayoutPreferences = { ...readChatLayoutPreferences(), ...patch };
    setPreferences(next);
    writeChatLayoutPreferences(next);
  }, []);

  const reset = useCallback(() => {
    setPreferences(DEFAULT_CHAT_LAYOUT);
    writeChatLayoutPreferences(DEFAULT_CHAT_LAYOUT);
  }, []);

  return { preferences, update, reset };
}
