import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, Copy, GitBranch, Image as ImageIcon, LoaderCircle, MessagesSquare, Plus, Square, Trash2, X } from 'lucide-react';
import type { SideChatSession, SideChatTarget } from '../shared/side-chat';
import type { WorkbenchSource } from './ExperimentPlans';
import './experiment-side-chat.css';

export default function ExperimentSideChatPanel({
  sideChats,
  activeChatId,
  onSelectChat,
  onCreateChat,
  onUpdateChat,
  onDeleteChat,
  onSendMessage,
  onInterrupt,
  onClose,
  onPreviewImage,
  sources,
  mainMessageCount,
  creating,
  disabled = false,
}: {
  sideChats: SideChatSession[];
  activeChatId: string;
  onSelectChat: (id: string) => void;
  onCreateChat: (target?: SideChatTarget) => Promise<void>;
  onUpdateChat: (chatId: string, patch: { title?: string; target?: SideChatTarget | null }) => Promise<void>;
  onDeleteChat: (chatId: string) => Promise<void>;
  onSendMessage: (chatId: string, prompt: string) => Promise<void>;
  onInterrupt?: (chatId: string) => Promise<void>;
  onClose: () => void;
  onPreviewImage: (media: { kind: 'image'; url: string; title: string }) => void;
  sources: WorkbenchSource[];
  mainMessageCount: number;
  creating: boolean;
  disabled?: boolean;
}) {
  const activeChat = useMemo(
    () => sideChats.find(chat => chat.id === activeChatId) || sideChats[0],
    [sideChats, activeChatId],
  );
  const imageSources = useMemo(
    () => sources.filter(item => item.mediaType === 'image' && !!item.url),
    [sources],
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeId = activeChat?.id || '';
  const draft = activeId ? (drafts[activeId] || '') : '';
  const sending = activeChat?.status === 'running';

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeChat?.id, activeChat?.messages.length, sending]);

  useEffect(() => {
    setLocalError('');
  }, [activeChat?.id]);

  const handleSend = async () => {
    if (!activeChat || !draft.trim() || sending || disabled) return;
    const text = draft.trim();
    setDrafts(prev => ({ ...prev, [activeChat.id]: '' }));
    setLocalError('');
    try {
      await onSendMessage(activeChat.id, text);
    } catch (err) {
      setDrafts(prev => ({ ...prev, [activeChat.id]: text }));
      setLocalError(err instanceof Error ? err.message : '支线发送失败，请重试。');
    }
  };

  const handleBindSource = (sourceId: string) => {
    if (!activeChat) return;
    if (!sourceId) {
      void onUpdateChat(activeChat.id, { target: null });
      return;
    }
    const found = imageSources.find(s => s.id === sourceId);
    if (!found) return;
    void onUpdateChat(activeChat.id, {
      target: {
        sourceId: found.id,
        title: found.title,
        url: found.url,
        mediaType: 'image',
      },
    });
  };

  const copyPrompt = (id: string, prompt: string) => {
    void navigator.clipboard?.writeText(prompt).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(cur => (cur === id ? null : cur)), 1800);
    });
  };

  return (
    <aside className="lab-side-chat-panel" aria-label="Codex 原生 Side Chat 工作区">
      <header className="lsc-header">
        <div className="lsc-tabs" role="tablist" aria-label="支线会话列表">
          {sideChats.map((chat, idx) => {
            const isActive = chat.id === activeChat?.id;
            return (
              <div key={chat.id} className={`lsc-tab${isActive ? ' is-active' : ''}`} role="presentation">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="lsc-tab-btn"
                  title={chat.title}
                  onClick={() => onSelectChat(chat.id)}
                >
                  {chat.target?.url && chat.target.mediaType === 'image' ? (
                    <img src={chat.target.url} alt="" className="lsc-tab-thumb" />
                  ) : (
                    <MessagesSquare size={12} aria-hidden="true" />
                  )}
                  <span>{chat.title || `Side Chat ${idx + 1}`}</span>
                  {chat.status === 'running' && <em className="lsc-tab-dot" aria-label="生成中" />}
                </button>
                <button
                  type="button"
                  className="lsc-tab-close"
                  aria-label={`删除 ${chat.title}`}
                  title="删除此支线会话"
                  disabled={chat.status === 'running'}
                  onClick={() => void onDeleteChat(chat.id)}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="lsc-new-tab-btn"
            disabled={disabled || creating}
            title="调用 Codex 原生 thread/fork (ephemeral: false) 派生新支线"
            onClick={() => void onCreateChat()}
          >
            {creating ? <LoaderCircle size={12} className="lab-spin" /> : <Plus size={12} />}
            <span>新建</span>
          </button>
        </div>
        <button type="button" className="lsc-close-panel" aria-label="收起 Side Chat 面板" title="收起面板（保留支线记录）" onClick={onClose}>
          <X size={15} />
        </button>
      </header>

      {!activeChat ? (
        <div className="lsc-empty">
          <div className="lsc-empty-icon"><MessagesSquare size={22} strokeWidth={1.6} /></div>
          <h3>开启原生 Codex Side Chat</h3>
          <p>
            通过 Codex App Server 原生 <code>thread/fork</code>（<code>ephemeral: false</code>）从左侧主会话（当前 {mainMessageCount} 条消息）派生持久化支线线程，原样继承主线历史、工具与 Prompt Cache，且所有支线对话完全隔离。
          </p>
          {imageSources.length > 0 && (
            <div className="lsc-quick-targets">
              <div className="lsc-quick-label">附带参考图开启支线（作为原生 localImage 输入）</div>
              <div className="lsc-quick-grid">
                {imageSources.slice(0, 6).map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    className="lsc-quick-card"
                    disabled={disabled || creating}
                    onClick={() => void onCreateChat({
                      sourceId: img.id,
                      title: img.title,
                      url: img.url,
                      mediaType: 'image',
                    })}
                  >
                    {img.url && <img src={img.url} alt={img.title} />}
                    <div className="lsc-quick-card-meta">
                      <strong>Side Chat · 图片 {i + 1}</strong>
                      <span>{img.title}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            className="lsc-empty-primary"
            disabled={disabled || creating}
            onClick={() => void onCreateChat()}
          >
            {creating ? <LoaderCircle size={14} className="lab-spin" /> : <Plus size={14} />}
            <span>Fork 原生 Side Chat</span>
          </button>
        </div>
      ) : (
        <>
          <div className="lsc-context-strip">
            <div className="lsc-inherited">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '11.5px',
                  color: 'var(--iui-ink-muted, #64748b)',
                  padding: '2px 0',
                }}
                title={`threadId: ${activeChat.threadId}\nforkedFromThreadId: ${activeChat.forkedFromThreadId}\nephemeral: false`}
              >
                <GitBranch size={12} aria-hidden="true" />
                <span>Codex Native Fork · <code>ephemeral: false</code></span>
                <small style={{ marginLeft: 'auto', fontFamily: 'ui-monospace, monospace', opacity: 0.85 }}>
                  {activeChat.threadId ? activeChat.threadId.slice(0, 8) : 'pending'}
                  {activeChat.forkedFromThreadId ? ` ← ${activeChat.forkedFromThreadId.slice(0, 8)}` : ''}
                </small>
              </div>
            </div>

            <div className="lsc-target-bar">
              {activeChat.target?.url && activeChat.target.mediaType === 'image' ? (
                <button
                  type="button"
                  className="lsc-target-thumb-btn"
                  title="点击放大查看附带参考图"
                  onClick={() => onPreviewImage({ kind: 'image', url: activeChat.target!.url!, title: activeChat.target!.title })}
                >
                  <img src={activeChat.target.url} alt={activeChat.target.title} />
                </button>
              ) : (
                <span className="lsc-target-icon" aria-hidden="true"><ImageIcon size={13} /></span>
              )}
              <select
                aria-label="附带原生参考图"
                className="lsc-target-select"
                value={activeChat.target?.sourceId || ''}
                disabled={sending}
                onChange={e => handleBindSource(e.target.value)}
              >
                <option value="">不附带额外图片（纯原生支线对话）</option>
                {imageSources.map((img, i) => (
                  <option key={img.id} value={img.id}>
                    附带参考图 {i + 1} · {img.title.slice(0, 34)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lsc-messages" ref={scrollRef} role="log" aria-label="支线对话记录" aria-live="polite">
            {activeChat.messages.length === 0 ? (
              <div className="lsc-chat-starter">
                <p>
                  已通过 Codex <code>thread/fork</code>（<code>ephemeral: false</code>）继承左侧主会话的完整上下文与工具。直接发送原始指令，不改写系统提示词，也不影响左侧主对话。
                </p>
              </div>
            ) : (
              activeChat.messages.map(msg => (
                <article key={msg.id} className={`lsc-msg is-${msg.role}`}>
                  <div className="lsc-msg-bubble">
                    <div className="lsc-msg-text">{msg.text}</div>
                    {msg.images && msg.images.length > 0 && (
                      <div className="lsc-msg-images">
                        {msg.images.map(img => (
                          <figure key={img.id} className="lsc-msg-image-card">
                            <button
                              type="button"
                              className="lsc-msg-image-preview"
                              title="点击查看大图"
                              onClick={() => onPreviewImage({ kind: 'image', url: img.url, title: `${activeChat.title} · 支线产物` })}
                            >
                              <img src={img.url} alt={img.prompt} />
                            </button>
                            <figcaption>
                              <span title={img.prompt}>{img.prompt}</span>
                              <button
                                type="button"
                                className="lsc-copy-btn"
                                title="复制本次生图提示词"
                                onClick={() => copyPrompt(img.id, img.prompt)}
                              >
                                {copiedId === img.id ? <Check size={11} /> : <Copy size={11} />}
                                <span>{copiedId === img.id ? '已复制' : '提示词'}</span>
                              </button>
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
            {sending && (
              <div className="lsc-thinking" role="status">
                <LoaderCircle size={13} className="lab-spin" />
                <span>{activeChat.activity || '正在等待 Codex 支线响应…'}</span>
              </div>
            )}
            {(localError || activeChat.error) && (
              <div className="lsc-error" role="alert">
                <span>{localError || activeChat.error}</span>
              </div>
            )}
          </div>

          <form
            className="lsc-composer"
            onSubmit={e => {
              e.preventDefault();
              void handleSend();
            }}
          >
            <div className="lsc-mode-row" role="group" aria-label="支线操作">
              <span style={{ fontSize: '11px', color: 'var(--iui-ink-muted, #64748b)' }}>
                原生直通 · 无提示词改写
              </span>
              <button
                type="button"
                className="lsc-delete-chat-link"
                disabled={sending}
                title="删除当前支线"
                onClick={() => void onDeleteChat(activeChat.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
            <div className="lsc-input-wrap">
              <textarea
                ref={textareaRef}
                rows={2}
                placeholder="直接向 Codex 原生支线发送消息，Enter 发送…"
                value={draft}
                disabled={sending || disabled}
                onChange={e => setDrafts(prev => ({ ...prev, [activeChat.id]: e.target.value }))}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
              />
              {sending && onInterrupt ? (
                <button
                  type="button"
                  className="lsc-send-btn is-stop"
                  aria-label="停止当前支线回复"
                  title="停止生成"
                  onClick={() => void onInterrupt(activeChat.id)}
                >
                  <Square size={12} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="lsc-send-btn"
                  aria-label="发送支线消息"
                  disabled={!draft.trim() || sending || disabled}
                >
                  {sending ? <LoaderCircle size={14} className="lab-spin" /> : <ArrowUp size={15} strokeWidth={2.2} />}
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </aside>
  );
}
