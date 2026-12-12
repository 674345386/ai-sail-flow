import fs from 'node:fs';
import path from 'node:path';
import type { SideChatSession, SideChatTarget } from '../shared/side-chat';
import {
  forkCodexSideChatThread,
  getAgentState,
  interruptCodexSideChatTurn,
  startCodexSideChatTurn,
  updateAgentSideChats,
} from './creative-agent';
import { workspaceUploadPath } from './workspace-storage';

function trimText(value: string, maxLen: number): string {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function resolveImagePathFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const cleaned = url.split('?')[0].split('#')[0];
  const base = path.basename(cleaned);
  if (!base || !/^[\w.-]{1,100}$/.test(base)) return undefined;
  const fullPath = workspaceUploadPath(base);
  return fs.existsSync(fullPath) ? fullPath : undefined;
}

function latestSideChatImagePath(session: SideChatSession): string | undefined {
  for (let i = session.messages.length - 1; i >= 0; i--) {
    const imgs = session.messages[i].images;
    if (imgs?.length) {
      const latest = imgs[imgs.length - 1];
      const filePath = resolveImagePathFromUrl(latest.filename || latest.url);
      if (filePath) return filePath;
    }
  }
  if (session.target?.url && session.target.mediaType === 'image') {
    return resolveImagePathFromUrl(session.target.url);
  }
  return undefined;
}

export async function createSideChat(
  projectId: string,
  input: { title?: string; target?: SideChatTarget },
): Promise<SideChatSession> {
  return forkCodexSideChatThread(projectId, input);
}

export function updateSideChat(
  projectId: string,
  chatId: string,
  patch: { title?: string; target?: SideChatTarget | null },
): SideChatSession {
  let updated: SideChatSession | undefined;
  updateAgentSideChats(projectId, current => current.map(chat => {
    if (chat.id !== chatId) return chat;
    updated = {
      ...chat,
      ...(patch.title !== undefined && patch.title.trim() ? { title: trimText(patch.title, 48) } : {}),
      ...(patch.target !== undefined ? { target: patch.target || undefined } : {}),
      updatedAt: new Date().toISOString(),
    };
    return updated;
  }));
  if (!updated) throw new Error('未找到对应的 Side Chat 会话。');
  return updated;
}

export function deleteSideChat(projectId: string, chatId: string): SideChatSession[] {
  return updateAgentSideChats(projectId, current => current.filter(chat => chat.id !== chatId));
}

export async function interruptSideChat(projectId: string, chatId: string): Promise<SideChatSession> {
  return interruptCodexSideChatTurn(projectId, chatId);
}

export async function sendSideChatMessage(
  projectId: string,
  chatId: string,
  input: { prompt: string; attachments?: { url: string; title?: string }[] },
): Promise<SideChatSession> {
  const prompt = (input.prompt || '').trim();
  const attachments = input.attachments || [];
  if (!prompt && !attachments.length) throw new Error('请输入消息或附带图片。');
  const state = getAgentState(projectId);
  const existing = state.sideChats?.find(chat => chat.id === chatId);
  if (!existing) throw new Error('未找到对应的 Side Chat 会话。');
  const resolvedPaths: string[] = [];
  const seen = new Set<string>();
  const addPath = (filePath?: string) => {
    if (filePath && !seen.has(filePath)) {
      seen.add(filePath);
      resolvedPaths.push(filePath);
    }
  };
  for (const att of attachments) {
    addPath(resolveImagePathFromUrl(att.url));
  }
  addPath(latestSideChatImagePath(existing));
  const now = new Date().toISOString();
  const userImages = attachments.map((att, idx) => ({
    id: `att:${idx}:${Date.now()}`,
    url: att.url,
    prompt: att.title || '附带图片',
    createdAt: now,
  }));
  const effectivePrompt = prompt || '请查看我附带的图片并结合当前上下文回复。';
  return startCodexSideChatTurn(projectId, chatId, effectivePrompt, resolvedPaths, userImages.length ? userImages : undefined);
}
