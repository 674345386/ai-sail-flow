import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileText,
  Film,
  GitFork,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  MessageSquarePlus,
  Mic,
  PanelLeft,
  PanelTop,
  Plus,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import type { AgentMessage } from '../shared/agent-message';
import type { Project } from '../shared/domain';
import type { SideChatSession, SideChatTarget } from '../shared/side-chat';
import { clipboardMediaFiles } from '../shared/prompt-media';
import { api } from './api';
import { libraryFile, mediaChanged, type LibraryMedia } from './mediaLibrary';
import { AgentConversationText } from './intelligent-ui/AgentConversationText';
import { formatEffortLabel } from './intelligent-ui/AgentModelMenu';
import { GaugeMeterIcon, LiveWaveSparkleIcon, ProviderModelIcon } from './intelligent-ui/AgentComposerIcons';
import { AgentPromptMedia, type PromptMediaItem } from './AgentPromptMedia';
import { AgentMentionPopover, type AgentMentionPopoverHandle, type MentionFilter, type MentionSkill } from './intelligent-ui/AgentMentionPopover';
import { AgentSlashMenu, type AgentSlashMenuHandle, type SlashActionId } from './intelligent-ui/AgentSlashMenu';

export type SideChatTabPosition = 'top' | 'left';

const TAB_POS_STORAGE_KEY = 'sail-side-chat-tab-pos';

function readStoredTabPosition(): SideChatTabPosition {
  try {
    return localStorage.getItem(TAB_POS_STORAGE_KEY) === 'left' ? 'left' : 'top';
  } catch {
    return 'top';
  }
}

function writeStoredTabPosition(pos: SideChatTabPosition) {
  try {
    localStorage.setItem(TAB_POS_STORAGE_KEY, pos);
  } catch {
    // ignore storage errors
  }
}

export interface SideChatDraftAttachment {
  id: string;
  url: string;
  title: string;
  filename?: string;
}

export interface AgentSideChatPaneProps {
  projectId: string;
  sideChats: SideChatSession[];
  activeId: string;
  creating: boolean;
  disabled?: boolean;
  targetCandidates: SideChatTarget[];
  chatRegion: {
    'data-theme': string;
    'data-region-background'?: string;
    'data-custom-surface'?: string;
    style?: CSSProperties;
  };
  composerRegion: {
    'data-theme': string;
    'data-region-background'?: string;
    'data-custom-surface'?: string;
    style?: CSSProperties;
  };
  currentModel: string;
  currentModelLabel: string;
  currentEffort: string;
  orchestratorEnabled: boolean;
  widthStyle?: CSSProperties;
  onProjectUpdate?: (project: Project) => void;
  onOpenAssetLibrary?: () => void;
  onSelect: (id: string) => void;
  onCreate: (target?: SideChatTarget) => Promise<SideChatSession | null> | void;
  onUpdate: (id: string, patch: { title?: string; target?: SideChatTarget | null }) => void;
  onDelete: (id: string) => void;
  onSend: (id: string, prompt: string, attachments?: { url: string; title?: string }[]) => Promise<void>;
  onInterrupt: (id: string) => void;
  onClose: () => void;
}

function shortId(value?: string): string {
  if (!value) return '';
  return value.length > 10 ? value.slice(0, 10) : value;
}

export default function AgentSideChatPane({
  projectId,
  sideChats,
  activeId,
  creating,
  disabled = false,
  targetCandidates,
  chatRegion,
  composerRegion,
  currentModel,
  currentModelLabel,
  currentEffort,
  orchestratorEnabled,
  widthStyle,
  onProjectUpdate,
  onOpenAssetLibrary,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
  onSend,
  onInterrupt,
  onClose,
}: AgentSideChatPaneProps) {
  const [tabPosition, setTabPosition] = useState<SideChatTabPosition>(() => readStoredTabPosition());
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [attachments, setAttachments] = useState<SideChatDraftAttachment[]>([]);
  const [pendingMedia, setPendingMedia] = useState<PromptMediaItem[]>([]);
  const [pendingTarget, setPendingTarget] = useState<SideChatTarget | null>(null);
  const [mountedSkills, setMountedSkills] = useState<MentionSkill[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionFilter, setMentionFilter] = useState<MentionFilter>('all');
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [localError, setLocalError] = useState('');
  const [targetMenuOpen, setTargetMenuOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; prompt: string } | null>(null);
  const [copiedId, setCopiedId] = useState('');
  const [listening, setListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mentionRef = useRef<AgentMentionPopoverHandle>(null);
  const slashRef = useRef<AgentSlashMenuHandle>(null);
  const targetMenuRef = useRef<HTMLDivElement>(null);
  const speechRef = useRef<{ stop: () => void } | null>(null);

  const activeChat = useMemo(
    () => sideChats.find(item => item.id === activeId) || sideChats[0],
    [sideChats, activeId],
  );

  const isRunning = activeChat?.status === 'running' || sending;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeChat?.id, activeChat?.messages.length, activeChat?.status, activeChat?.activity]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  useEffect(() => {
    if (!targetMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!targetMenuRef.current?.contains(event.target as Node)) setTargetMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [targetMenuOpen]);

  useEffect(() => () => {
    speechRef.current?.stop();
  }, []);

  const toggleTabPosition = () => {
    setTabPosition(prev => {
      const next: SideChatTabPosition = prev === 'top' ? 'left' : 'top';
      writeStoredTabPosition(next);
      return next;
    });
  };

  const toggleVoiceInput = () => {
    if (listening) {
      speechRef.current?.stop();
      speechRef.current = null;
      setListening(false);
      return;
    }
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setLocalError('当前浏览器不支持语音听写。');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        if (transcript) setDraft(prev => (prev ? `${prev} ${transcript}` : transcript));
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => {
        setListening(false);
        speechRef.current = null;
      };
      speechRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const uploadImageFiles = useCallback(async (incoming: File[]) => {
    const imageFiles = incoming.filter(file => /^image\/(png|jpeg|jpg|webp)$/i.test(file.type) || (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name)));
    if (!imageFiles.length) {
      if (incoming.length) setLocalError('Side Chat 目前支持粘贴或上传 JPG、PNG、WebP 图片。');
      return;
    }
    if (attachments.length + imageFiles.length > 4) {
      setLocalError('单条 Side Chat 消息最多附带 4 张图片。');
      return;
    }
    if (imageFiles.some(file => file.size > 10 * 1024 * 1024)) {
      setLocalError('单张图片不能超过 10 MB。');
      return;
    }
    const optimistic = imageFiles.map(file => ({
      id: `pending:${crypto.randomUUID()}`,
      name: file.name || '粘贴图片',
      kind: 'product' as const,
      url: URL.createObjectURL(file),
    }));
    setPendingMedia(optimistic);
    setUploading(true);
    setLocalError('');
    try {
      for (const [idx, file] of imageFiles.entries()) {
        const form = new FormData();
        form.append('file', file);
        const updated = await api<Project>(`/api/projects/${projectId}/assets/product`, { method: 'POST', body: form });
        onProjectUpdate?.(updated);
        mediaChanged();
        const latest = updated.assets[updated.assets.length - 1];
        if (latest?.url) {
          setAttachments(prev => prev.some(item => item.url === latest.url) ? prev : [...prev, { id: latest.id, url: latest.url, title: latest.name || file.name || '粘贴图片', filename: latest.filename }]);
        }
        setPendingMedia(prev => prev.filter(item => item.id !== optimistic[idx].id));
      }
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : '图片上传失败，请重试。');
    } finally {
      optimistic.forEach(item => URL.revokeObjectURL(item.url));
      setPendingMedia([]);
      setUploading(false);
      composerRef.current?.focus({ preventScroll: true });
    }
  }, [attachments.length, onProjectUpdate, projectId]);

  const syncMentionAndSlash = useCallback((value: string, cursor: number) => {
    const before = value.slice(0, cursor);
    const slashMatch = before.match(/^\/([^\s]*)$/) || before.match(/(?:^|\s)\/([^\s]*)$/);
    if (slashMatch) {
      setSlashOpen(true);
      setSlashQuery(slashMatch[1] || '');
      setMentionOpen(false);
      setMentionRange(null);
      return;
    }
    setSlashOpen(false);
    const mentionMatch = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (mentionMatch) {
      const atIndex = before.lastIndexOf('@');
      setMentionOpen(true);
      setMentionQuery(mentionMatch[1] || '');
      setMentionFilter('all');
      setMentionRange({ start: atIndex, end: cursor });
    } else {
      setMentionOpen(false);
      setMentionRange(null);
    }
  }, []);

  const stripMentionToken = useCallback(() => {
    if (!mentionRange) return;
    setDraft(prev => `${prev.slice(0, mentionRange.start)}${prev.slice(mentionRange.end)}`.replace(/^\s+/, ''));
    setMentionRange(null);
  }, [mentionRange]);

  const selectMentionSkill = useCallback((skill: MentionSkill) => {
    setMountedSkills(prev => prev.some(item => item.id === skill.id) ? prev.filter(item => item.id !== skill.id) : [...prev, skill]);
    stripMentionToken();
    setMentionOpen(false);
    composerRef.current?.focus({ preventScroll: true });
  }, [stripMentionToken]);

  const selectMentionMedia = useCallback(async (item: LibraryMedia) => {
    stripMentionToken();
    setMentionOpen(false);
    if (item.url && item.kind === 'image') {
      setAttachments(prev => prev.some(a => a.url === item.url) ? prev : [...prev, { id: item.id, url: item.url, title: item.name || '素材图片', filename: item.filename }]);
      composerRef.current?.focus({ preventScroll: true });
      return;
    }
    try {
      const file = await libraryFile(item);
      await uploadImageFiles([file]);
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : '引用素材失败。');
    }
  }, [stripMentionToken, uploadImageFiles]);

  const handleSlashAction = useCallback((action: SlashActionId) => {
    setSlashOpen(false);
    setDraft(prev => prev.replace(/(?:^|\s)\/[^\s]*$/, '').trim());
    if (action === 'assets') fileInputRef.current?.click();
    else if (action === 'voice') toggleVoiceInput();
    else if (action === 'clear') { setDraft(''); setAttachments([]); setMountedSkills([]); }
    composerRef.current?.focus({ preventScroll: true });
  }, [listening]);

  const activeTarget = activeChat?.target || pendingTarget;

  const activeTargetIsVisual = Boolean(
    activeTarget
    && (activeTarget.mediaType === 'image' || activeTarget.mediaType === 'video')
    && (activeTarget.url || activeTarget.thumbnail),
  );

  const sideChatMediaItems = useMemo<PromptMediaItem[]>(() => {
    const items: PromptMediaItem[] = [];
    const seenUrls = new Set<string>();
    if (activeTarget && activeTargetIsVisual) {
      const targetUrl = activeTarget.url || activeTarget.thumbnail || '';
      if (targetUrl) {
        seenUrls.add(targetUrl);
        items.push({
          id: '__side_chat_target__',
          name: activeTarget.title,
          kind: activeTarget.mediaType === 'video' ? 'video' : 'product',
          url: targetUrl,
          thumbnail: activeTarget.thumbnail,
        });
      }
    }
    for (const att of attachments) {
      if (!att.url || seenUrls.has(att.url)) continue;
      seenUrls.add(att.url);
      items.push({
        id: att.id,
        name: att.title,
        kind: 'product',
        url: att.url,
      });
    }
    return items;
  }, [activeTarget, activeTargetIsVisual, attachments]);

  const handleRemoveMediaItem = useCallback((id: string) => {
    if (id === '__side_chat_target__') {
      if (activeChat) onUpdate(activeChat.id, { target: null });
      else setPendingTarget(null);
      return;
    }
    setAttachments(prev => prev.filter(item => item.id !== id));
  }, [activeChat, onUpdate]);

  const isTargetSelected = useCallback((candidate: SideChatTarget) => {
    const key = candidate.url || candidate.sourceId || candidate.title;
    if (activeTarget && (activeTarget.url || activeTarget.sourceId || activeTarget.title) === key) return true;
    if (candidate.url && attachments.some(att => att.url === candidate.url)) return true;
    return false;
  }, [activeTarget, attachments]);

  const selectMaterialTarget = useCallback((candidate: SideChatTarget) => {
    setLocalError('');
    const key = candidate.url || candidate.sourceId || candidate.title;
    const currentKey = activeTarget ? (activeTarget.url || activeTarget.sourceId || activeTarget.title) : '';

    if (currentKey === key) {
      if (activeChat) onUpdate(activeChat.id, { target: null });
      else setPendingTarget(null);
      composerRef.current?.focus({ preventScroll: true });
      return;
    }
    if (candidate.url && attachments.some(att => att.url === candidate.url)) {
      setAttachments(prev => prev.filter(att => att.url !== candidate.url));
      composerRef.current?.focus({ preventScroll: true });
      return;
    }

    if (candidate.mediaType === 'image' && candidate.url && activeTarget && activeTargetIsVisual) {
      const totalImages = sideChatMediaItems.filter(item => item.kind === 'product').length;
      if (totalImages >= 4) {
        setLocalError('单条 Side Chat 消息最多附带 4 张图片。');
        return;
      }
      setAttachments(prev => [...prev, { id: candidate.sourceId || candidate.nodeId || crypto.randomUUID(), url: candidate.url!, title: candidate.title }]);
      composerRef.current?.focus({ preventScroll: true });
      return;
    }

    if (activeChat) {
      onUpdate(activeChat.id, { target: candidate });
    } else {
      setPendingTarget(candidate);
    }
    composerRef.current?.focus({ preventScroll: true });
  }, [activeChat, activeTarget, activeTargetIsVisual, attachments, onUpdate, sideChatMediaItems]);

  const submitPrompt = async (rawText: string) => {
    const trimmed = rawText.trim();
    const skillPrefix = mountedSkills.length ? `${mountedSkills.map(s => `@${s.name}`).join(' ')} ` : '';
    const refTarget = activeChat?.target || pendingTarget;
    const nonImageRefPrefix = refTarget && refTarget.mediaType !== 'image'
      ? `【引用产物：${refTarget.title}${refTarget.sourceLabel ? `（${refTarget.sourceLabel}）` : ''}】\n`
      : '';
    const prompt = `${nonImageRefPrefix}${skillPrefix}${trimmed}`.trim();
    const outgoingAttachments = attachments.map(item => ({ url: item.url, title: item.title }));
    if ((!prompt && !outgoingAttachments.length) || isRunning || uploading || creating || disabled) return;
    setLocalError('');
    setDraft('');
    setAttachments([]);
    setMountedSkills([]);
    setMentionOpen(false);
    setSlashOpen(false);
    setSending(true);
    try {
      let targetChatId = activeChat?.id;
      if (!targetChatId) {
        const created = await onCreate(pendingTarget || undefined);
        if (!created?.id) {
          setDraft(trimmed);
          setAttachments(attachments);
          return;
        }
        targetChatId = created.id;
        setPendingTarget(null);
      }
      await onSend(targetChatId, prompt, outgoingAttachments.length ? outgoingAttachments : undefined);
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : '发送失败，请重试。');
      setDraft(trimmed);
      setAttachments(attachments);
    } finally {
      setSending(false);
      composerRef.current?.focus({ preventScroll: true });
    }
  };

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(current => (current === id ? '' : current)), 1400);
    });
  };

  const mergedStyle: CSSProperties = {
    ...(chatRegion.style || {}),
    ...(widthStyle || {}),
  };

  const renderTabs = (orientation: SideChatTabPosition) => (
    <div
      className={`iua-side-chat-tabs is-${orientation}`}
      role="tablist"
      aria-label="Side Chat 标签列表"
      aria-orientation={orientation === 'left' ? 'vertical' : 'horizontal'}
    >
      {sideChats.map(chat => {
        const selected = activeChat?.id === chat.id;
        return (
          <div key={chat.id} className={`iua-side-chat-tab${selected ? ' is-active' : ''}`}>
            <button
              type="button"
              role="tab"
              aria-selected={selected}
              className="iua-side-chat-tab-btn"
              title={`${chat.title} · Codex thread ${shortId(chat.threadId)}`}
              onClick={() => onSelect(chat.id)}
            >
              {chat.status === 'running' ? (
                <LoaderCircle size={12} className="spin" aria-hidden="true" />
              ) : chat.target?.url ? (
                <img src={chat.target.url} alt="" className="iua-side-chat-tab-thumb" />
              ) : (
                <MessageSquarePlus size={12} aria-hidden="true" />
              )}
              <span>{chat.title}</span>
            </button>
            <button
              type="button"
              className="iua-side-chat-tab-close"
              aria-label={`关闭 ${chat.title}`}
              title="关闭此 Side Chat"
              onClick={event => {
                event.stopPropagation();
                onDelete(chat.id);
              }}
            >
              <X size={11} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="iua-side-chat-tab-add"
        disabled={creating || disabled}
        title="新建 Side Chat"
        aria-label="新建 Side Chat"
        onClick={() => onCreate()}
      >
        {creating ? <LoaderCircle size={13} className="spin" /> : <Plus size={14} />}
        {orientation === 'left' && <span>新建支线</span>}
      </button>
    </div>
  );

  const renderHeaderControls = () => (
    <div className="iua-side-chat-controls">
      <button
        type="button"
        className="iua-side-chat-icon-btn"
        title={tabPosition === 'top' ? '将标签切换到左侧竖栏' : '将标签切换到顶部横栏'}
        aria-label={tabPosition === 'top' ? '将标签切换到左侧竖栏' : '将标签切换到顶部横栏'}
        onClick={toggleTabPosition}
      >
        {tabPosition === 'top' ? <PanelLeft size={14} /> : <PanelTop size={14} />}
      </button>
      <button
        type="button"
        className="iua-side-chat-icon-btn"
        title="收起 Side Chat 栏"
        aria-label="收起 Side Chat 栏"
        onClick={onClose}
      >
        <X size={15} />
      </button>
    </div>
  );

  return (
    <aside
      className="iua-side-chat intelligent-ui-surface"
      data-theme={chatRegion['data-theme']}
      data-region-background={chatRegion['data-region-background']}
      data-custom-surface={chatRegion['data-custom-surface']}
      data-composer-background={composerRegion['data-region-background']}
      data-tab-pos={tabPosition}
      style={mergedStyle}
      aria-label="Side Chat 支线会话"
    >
      {tabPosition === 'left' && (
        <div className="iua-side-chat-rail">
          <div className="iua-side-chat-rail-head">
            <span className="iua-side-chat-rail-title">Side Chats</span>
            {renderHeaderControls()}
          </div>
          {renderTabs('left')}
        </div>
      )}

      <div className="iua-side-chat-main">
        {tabPosition === 'top' && (
          <header className="iua-side-chat-topbar">
            {renderTabs('top')}
            {renderHeaderControls()}
          </header>
        )}

        {activeChat && (
          <div className="iua-side-chat-subbar">
            <strong className="iua-side-chat-session-title">{activeChat.title}</strong>
            <span
              className="iua-side-chat-fork-pill"
              title={`已继承主会话上下文\nThread: ${activeChat.threadId}\nForked from: ${activeChat.forkedFromThreadId}`}
            >
              <GitFork size={11} aria-hidden="true" />
              <span>已继承主会话</span>
            </span>
          </div>
        )}

        <div className="iua-messages iua-side-chat-messages" ref={scrollRef}>
          {(!activeChat || activeChat.messages.length === 0) && (
            <div className="iua-side-chat-empty">
              <div className="iua-side-chat-empty-hero">
                <span className="iua-side-chat-empty-badge" aria-hidden="true">
                  <MessageSquarePlus size={18} strokeWidth={1.75} />
                </span>
                <h3 className="iua-side-chat-empty-title">支线探索 · 不打断主线</h3>
                <p className="iua-side-chat-empty-sub">
                  已同步主会话上下文，可直接追问细节、尝试新方向，或点选下方已有产物继续迭代。
                </p>
              </div>

              <section className="iua-side-chat-materials" aria-label="当前可引用产物素材">
                <header className="iua-side-chat-materials-head">
                  <span className="iua-side-chat-materials-label">
                    <Layers size={13} aria-hidden="true" />
                    <span>可引用产物素材</span>
                  </span>
                  <span className="iua-side-chat-materials-count">
                    {targetCandidates.length > 0 ? `${targetCandidates.length} 项` : '暂无'}
                  </span>
                </header>
                {targetCandidates.length === 0 ? (
                  <p className="iua-side-chat-materials-empty">
                    当前会话还没有生成产物或上传素材，你可以直接输入问题，或粘贴 / 拖入图片开始。
                  </p>
                ) : (
                  <div className="iua-side-chat-material-grid" role="list">
                    {targetCandidates.map((item, idx) => {
                      const selected = isTargetSelected(item);
                      const isImage = item.mediaType === 'image' && Boolean(item.thumbnail || item.url);
                      const isVideo = item.mediaType === 'video';
                      const isHtml = item.mediaType === 'html';
                      return (
                        <button
                          key={item.sourceId || item.nodeId || item.url || `${item.title}-${idx}`}
                          type="button"
                          role="listitem"
                          className={`iua-side-chat-material-card${selected ? ' is-selected' : ''}`}
                          aria-pressed={selected}
                          title={selected ? `已引用「${item.title}」，点击取消` : `点击引用「${item.title}」到 Side Chat`}
                          onClick={() => selectMaterialTarget(item)}
                        >
                          <span className={`iua-side-chat-material-thumb${isImage ? '' : ' is-icon'}`}>
                            {isImage ? (
                              <img src={item.thumbnail || item.url} alt="" loading="lazy" />
                            ) : isVideo ? (
                              <Film size={15} aria-hidden="true" />
                            ) : isHtml ? (
                              <Code2 size={15} aria-hidden="true" />
                            ) : (
                              <FileText size={15} aria-hidden="true" />
                            )}
                          </span>
                          <span className="iua-side-chat-material-meta">
                            <strong>{item.title}</strong>
                            <small>{item.sourceLabel || (isImage ? '图片产物' : isVideo ? '视频产物' : isHtml ? 'Code Lab' : '文档产物')}</small>
                          </span>
                          <span className="iua-side-chat-material-action" aria-hidden="true">
                            {selected ? <Check size={13} strokeWidth={2.2} /> : <Plus size={13} strokeWidth={1.9} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeChat && (
            <>

              {activeChat.messages.map(msg => {
                const agentLike: AgentMessage = {
                  id: msg.id,
                  role: msg.role,
                  text: msg.text,
                  createdAt: msg.createdAt,
                };
                return (
                  <article key={msg.id} className={`iua-message iua-message-${msg.role}`}>
                    {msg.role === 'user' ? (
                      <div className="iua-user-bubble">
                        {msg.images && msg.images.length > 0 && (
                          <div className="iua-side-chat-images" style={{ marginTop: 0, marginBottom: msg.text ? 6 : 0 }}>
                            {msg.images.map(img => (
                              <figure key={img.id} className="iua-side-chat-image-card">
                                <button type="button" className="iua-side-chat-image-btn" onClick={() => setPreviewImage({ url: img.url, prompt: img.prompt })}>
                                  <img src={img.url} alt={img.prompt.slice(0, 60)} loading="lazy" />
                                </button>
                              </figure>
                            ))}
                          </div>
                        )}
                        {msg.text && <AgentConversationText message={agentLike} onOpenUI={() => {}} hidePanelLinks />}
                      </div>
                    ) : (
                      <>
                        {msg.text && <AgentConversationText message={agentLike} onOpenUI={() => {}} hidePanelLinks />}
                        {msg.images && msg.images.length > 0 && (
                          <div className="iua-side-chat-images">
                            {msg.images.map(img => (
                              <figure key={img.id} className="iua-side-chat-image-card">
                                <button
                                  type="button"
                                  className="iua-side-chat-image-btn"
                                  onClick={() => setPreviewImage({ url: img.url, prompt: img.prompt })}
                                >
                                  <img src={img.url} alt={img.prompt.slice(0, 60)} loading="lazy" />
                                </button>
                                <figcaption>
                                  <span title={img.prompt}>{img.model || '产物'}</span>
                                  <button
                                    type="button"
                                    title="复制提示词"
                                    onClick={() => copyText(img.id, img.prompt)}
                                  >
                                    <Copy size={11} />
                                    {copiedId === img.id ? '已复制' : '提示词'}
                                  </button>
                                </figcaption>
                              </figure>
                            ))}
                          </div>
                        )}
                        {msg.error && (
                          <p className="iua-error" role="alert">
                            <AlertCircle size={13} aria-hidden="true" /> {msg.error}
                          </p>
                        )}
                      </>
                    )}
                  </article>
                );
              })}

              {isRunning && (
                <div className="iua-activity" role="status">
                  <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  <span>{activeChat.activity || 'Codex 原生支线执行中…'}</span>
                </div>
              )}

              {(localError || activeChat.error) && (
                <p className="iua-error" role="alert">
                  {localError || activeChat.error}
                </p>
              )}
            </>
          )}
        </div>

        <div className="iua-composer-area">
          <div className="iua-v2-composer-shell">
            <div className="iua-v2-composer-frame">
              <form
                className={`iua-composer iua-composer-v2 intelligent-ui-surface${dragOver ? ' is-drag-over' : ''}`}
                {...composerRegion}
                onSubmit={event => {
                  event.preventDefault();
                  void submitPrompt(draft);
                }}
                onDragOver={event => {
                  if (event.dataTransfer.types.includes('Files')) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = isRunning || uploading || disabled ? 'none' : 'copy';
                    setDragOver(true);
                  }
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
                }}
                onDrop={event => {
                  setDragOver(false);
                  if (event.dataTransfer.files.length) {
                    event.preventDefault();
                    if (!isRunning && !uploading && !disabled) void uploadImageFiles(Array.from(event.dataTransfer.files));
                  }
                }}
                onPaste={event => {
                  const files = clipboardMediaFiles(event.clipboardData);
                  if (files.length) {
                    if (!event.clipboardData.getData('text/plain')) event.preventDefault();
                    if (!isRunning && !uploading && !disabled) void uploadImageFiles(files);
                  }
                }}
              >
                <AgentMentionPopover
                  ref={mentionRef}
                  open={mentionOpen}
                  query={mentionQuery}
                  filter={mentionFilter}
                  mountedSkillIds={mountedSkills.map(s => s.id)}
                  attachedMediaKeys={attachments.flatMap(a => [a.filename, a.id].filter((v): v is string => !!v))}
                  onSelectSkill={selectMentionSkill}
                  onSelectMedia={item => { void selectMentionMedia(item); }}
                  onOpenAssetLibrary={onOpenAssetLibrary}
                  onClose={() => { setMentionOpen(false); setMentionRange(null); }}
                />
                <AgentSlashMenu
                  ref={slashRef}
                  open={slashOpen}
                  query={slashQuery}
                  seasonalSnow={false}
                  orchestratorEnabled={orchestratorEnabled}
                  onSelect={handleSlashAction}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  aria-label="上传本地图片到 Side Chat"
                  disabled={isRunning || uploading || disabled}
                  onChange={event => {
                    const files = Array.from(event.target.files || []);
                    event.target.value = '';
                    if (files.length) void uploadImageFiles(files);
                  }}
                />
                <AgentPromptMedia
                  assets={sideChatMediaItems}
                  pending={pendingMedia}
                  disabled={disabled || isRunning}
                  onRemove={handleRemoveMediaItem}
                />
                {((activeTarget && !activeTargetIsVisual) || mountedSkills.length > 0) && (
                  <div className="iua-mounted-skills" role="list" aria-label="已引用非图片产物与技能">
                    {activeTarget && !activeTargetIsVisual && (
                      <span className="iua-skill-chip" role="listitem">
                        {activeTarget.mediaType === 'html' ? (
                          <Code2 size={12} aria-hidden="true" />
                        ) : (
                          <FileText size={12} aria-hidden="true" />
                        )}
                        <span>{activeTarget.title}</span>
                        <button
                          type="button"
                          aria-label="移除引用产物"
                          onClick={() => {
                            if (activeChat) onUpdate(activeChat.id, { target: null });
                            else setPendingTarget(null);
                          }}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    )}
                    {mountedSkills.map(skill => (
                      <span key={skill.id} className="iua-skill-chip" role="listitem">
                        <Sparkles size={12} aria-hidden="true" />
                        <span>{skill.name}</span>
                        <button
                          type="button"
                          aria-label={`移除 ${skill.name}`}
                          onClick={() => setMountedSkills(prev => prev.filter(item => item.id !== skill.id))}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <textarea
                  ref={composerRef}
                  aria-label="发送给 Side Chat 的消息"
                  placeholder="Ask anything, @ to mention, / for actions"
                  maxLength={6000}
                  rows={1}
                  value={draft}
                  disabled={disabled}
                  onChange={event => {
                    const next = event.target.value;
                    setDraft(next);
                    syncMentionAndSlash(next, event.target.selectionStart);
                  }}
                  onKeyDown={event => {
                    if (mentionOpen) {
                      if (event.key === 'ArrowDown') { event.preventDefault(); mentionRef.current?.move(1); return; }
                      if (event.key === 'ArrowUp') { event.preventDefault(); mentionRef.current?.move(-1); return; }
                      if ((event.key === 'Enter' || event.key === 'Tab') && !event.nativeEvent.isComposing) {
                        if (mentionRef.current?.selectActive()) { event.preventDefault(); return; }
                      }
                      if (event.key === 'Escape') { event.preventDefault(); setMentionOpen(false); setMentionRange(null); return; }
                    }
                    if (slashOpen) {
                      if (event.key === 'ArrowDown') { event.preventDefault(); slashRef.current?.move(1); return; }
                      if (event.key === 'ArrowUp') { event.preventDefault(); slashRef.current?.move(-1); return; }
                      if ((event.key === 'Enter' || event.key === 'Tab') && !event.nativeEvent.isComposing) {
                        if (slashRef.current?.selectActive()) { event.preventDefault(); return; }
                      }
                      if (event.key === 'Escape') { event.preventDefault(); setSlashOpen(false); return; }
                    }
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void submitPrompt(draft);
                    }
                  }}
                />

                <div className="iua-v2-toolbar">
                  <div className="iua-v2-toolbar-left">
                    <div className="iua-side-chat-attach-wrap" ref={targetMenuRef}>
                      <button
                        type="button"
                        className="iua-v2-icon-btn"
                        aria-label={uploading ? '正在上传图片' : '上传图片或引用产物素材'}
                        title="上传本地图片、拖入/粘贴图片，或引用当前会话产物素材"
                        disabled={isRunning || uploading || disabled}
                        onClick={() => setTargetMenuOpen(open => !open)}
                      >
                        {uploading ? <LoaderCircle size={17} className="spin" /> : <Plus size={18} strokeWidth={1.75} />}
                      </button>
                      {targetMenuOpen && (
                        <div className="iua-side-chat-attach-menu" role="menu" aria-label="上传或引用产物素材">
                          <div className="iua-side-chat-attach-head">本地图片 / 当前可引用产物</div>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setTargetMenuOpen(false);
                              fileInputRef.current?.click();
                            }}
                          >
                            <Upload size={13} aria-hidden="true" />
                            <span>上传本地图片…</span>
                          </button>
                          {activeTarget && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                if (activeChat) onUpdate(activeChat.id, { target: null });
                                else setPendingTarget(null);
                                setTargetMenuOpen(false);
                              }}
                            >
                              <X size={13} aria-hidden="true" />
                              <span>清除当前引用产物</span>
                            </button>
                          )}
                          {targetCandidates.length === 0 ? (
                            <div className="iua-side-chat-attach-empty">当前会话暂无可引用产物素材</div>
                          ) : (
                            targetCandidates.map((item, idx) => {
                              const selected = isTargetSelected(item);
                              const isImage = item.mediaType === 'image' && Boolean(item.thumbnail || item.url);
                              return (
                                <button
                                  key={item.sourceId || item.nodeId || item.url || idx}
                                  type="button"
                                  role="menuitem"
                                  className={selected ? 'is-active' : ''}
                                  onClick={() => {
                                    selectMaterialTarget(item);
                                    setTargetMenuOpen(false);
                                  }}
                                >
                                  {isImage ? (
                                    <img src={item.thumbnail || item.url} alt="" />
                                  ) : item.mediaType === 'video' ? (
                                    <Film size={14} aria-hidden="true" />
                                  ) : item.mediaType === 'html' ? (
                                    <Code2 size={14} aria-hidden="true" />
                                  ) : (
                                    <FileText size={14} aria-hidden="true" />
                                  )}
                                  <span>{item.title}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="iua-v2-model-trigger"
                      disabled
                      title={`与主会话同步 · ${orchestratorEnabled ? 'Orchestrator · ' : ''}${currentModelLabel} ${formatEffortLabel(currentEffort)}`}
                      aria-label="当前模型（与主会话一致）"
                    >
                      {orchestratorEnabled ? (
                        <>
                          <span className="iua-v2-model-trigger-primary">Orchestrator</span>
                          <span className="iua-v2-model-trigger-secondary">
                            {currentModelLabel} {formatEffortLabel(currentEffort)}
                          </span>
                          <GaugeMeterIcon size={15} color="#eab308" />
                        </>
                      ) : (
                        <>
                          <ProviderModelIcon modelId={currentModel} size={15} />
                          <span className="iua-v2-model-trigger-primary">{currentModelLabel}</span>
                          <span className="iua-v2-model-trigger-secondary">{formatEffortLabel(currentEffort)}</span>
                        </>
                      )}
                      <ChevronDown size={13} className="iua-v2-model-trigger-chevron" />
                    </button>
                  </div>

                  <div className="iua-v2-toolbar-right">
                    <button
                      type="button"
                      className={`iua-v2-icon-btn${listening ? ' is-listening' : ''}`}
                      aria-label={listening ? '停止语音输入' : '语音输入'}
                      title={listening ? '正在听写，点击停止' : '语音听写输入'}
                      disabled={disabled || isRunning}
                      onClick={toggleVoiceInput}
                    >
                      <Mic size={16} strokeWidth={1.75} />
                    </button>

                    {isRunning && activeChat && (
                      <button
                        type="button"
                        className="iua-v2-stop-btn"
                        aria-label="停止生成"
                        title="停止当前 Side Chat 生成"
                        onClick={() => onInterrupt(activeChat.id)}
                      >
                        <Square size={13} fill="currentColor" />
                      </button>
                    )}

                    {!isRunning && !draft.trim() && attachments.length === 0 ? (
                      <button
                        type="button"
                        className={`iua-v2-primary-btn is-live${listening ? ' is-listening' : ''}`}
                        aria-label={listening ? '结束 Live 语音对话' : '启动 Live 语音对话'}
                        title={listening ? '点击结束语音输入' : 'Live 语音模式'}
                        disabled={disabled}
                        onClick={toggleVoiceInput}
                      >
                        <LiveWaveSparkleIcon size={18} />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="iua-v2-primary-btn is-send"
                        aria-label="发送消息"
                        title="发送消息（Enter）"
                        disabled={disabled || isRunning || uploading || creating || (!draft.trim() && attachments.length === 0)}
                      >
                        {isRunning || uploading || creating ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={17} strokeWidth={2.2} />}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      {previewImage && (
        <div className="iua-side-chat-lightbox" role="dialog" aria-modal="true" onClick={() => setPreviewImage(null)}>
          <div className="iua-side-chat-lightbox-card" onClick={event => event.stopPropagation()}>
            <img src={previewImage.url} alt={previewImage.prompt} />
            <div className="iua-side-chat-lightbox-foot">
              <p>{previewImage.prompt}</p>
              <button type="button" onClick={() => setPreviewImage(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
