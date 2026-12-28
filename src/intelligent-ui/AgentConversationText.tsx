import { useMemo, useState } from 'react';
import ReactMarkdown, { type AllowElement } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { parseAgentAnswer } from '../../shared/agent-answer';
import type { AgentMessage } from '../../shared/agent-message';
import { MediaPreviewDialog, type PreviewMedia } from '../MediaPreviewDialog';

const THOUGHT_OPEN = /<\s*thought\s*>/gi;
const THOUGHT_CLOSE = /<\s*\/\s*thought\s*>/gi;

function sanitizeVisibleAgentMarkdown(text: string): string {
  const withoutBlocks = text.replace(/<\s*thought\s*>[\s\S]*?<\s*\/\s*thought\s*>/gi, '');
  const open = withoutBlocks.search(THOUGHT_OPEN);
  if (open !== -1) return withoutBlocks.slice(0, open).trim();
  return withoutBlocks.replace(THOUGHT_CLOSE, '').trim();
}

function hideGeneratedImages(urls: ReadonlySet<string>): AllowElement {
  const origin = globalThis.location?.origin || 'http://localhost';
  const isGeneratedImage = (src: string) => {
    if (urls.has(src)) return true;
    try {
      const url = new URL(src, origin);
      return url.origin === origin && urls.has(url.pathname);
    } catch {
      return false;
    }
  };

  // Remove standalone previews, including Markdown links that only wrap an image.
  const isRedundant = (node: Parameters<AllowElement>[0]): boolean => {
    if (node.tagName === 'img') return typeof node.properties.src === 'string' && isGeneratedImage(node.properties.src);
    if (node.tagName !== 'p' && node.tagName !== 'a') return false;
    const content = node.children.filter(child => child.type !== 'text' || child.value.trim());
    return content.length > 0 && content.every(child => child.type === 'element' && isRedundant(child));
  };
  return node => !isRedundant(node);
}

export function AgentConversationText({
  message,
  generatedImageUrls,
  hidePanelLinks = false,
  onOpenUI,
  text,
}: {
  message?: AgentMessage;
  generatedImageUrls?: ReadonlySet<string>;
  hidePanelLinks?: boolean;
  onOpenUI?: (index: number) => void;
  text?: string;
}) {
  const rawText = message?.text ?? text ?? '';
  const isAssistant = message?.role === 'assistant';
  const presentation = message?.presentation;
  const answer = useMemo(
    () => (isAssistant ? parseAgentAnswer(rawText, presentation, message?.uiEngine) : { conversation: rawText, panels: [] }),
    [isAssistant, presentation, message?.uiEngine, rawText],
  );
  const readable = useMemo(
    () => sanitizeVisibleAgentMarkdown(answer.conversation.replace(/\uE200cite\uE202.*?\uE201/g, '')),
    [answer.conversation],
  );
  const allowElement = isAssistant && generatedImageUrls?.size ? hideGeneratedImages(generatedImageUrls) : undefined;
  const [preview, setPreview] = useState<PreviewMedia>();

  if (!readable && !answer.panels.length) return null;

  return (
    <div className="iua-markdown">
      {readable ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          allowElement={allowElement}
          components={{
            img: ({ src, alt }) => src ? (
              <button
                type="button"
                className="iua-inline-image-trigger"
                title="点击预览大图"
                aria-label={alt ? `预览 ${alt}` : '预览图片'}
                aria-haspopup="dialog"
                onClick={() => setPreview({ kind: 'image', url: src, title: alt || '图片预览' })}
              >
                <img src={src} alt={alt || ''} loading="lazy" />
              </button>
            ) : null,
          }}
        >
          {readable}
        </ReactMarkdown>
      ) : (
        !!answer.panels.length && (
          <p className="iua-message-note">
            {answer.panels.some(panel => !panel.complete) ? '正在生成右侧内容…' : '结果已显示在右侧。'}
          </p>
        )
      )}
      {!hidePanelLinks && onOpenUI && answer.panels.map((panel, index) => (
        <button type="button" className="iua-answer-link" key={index} onClick={() => onOpenUI(index)}>
          {panel.format === 'html' ? '查看 HTML 页面' : '查看组件界面'}
          {answer.panels.length > 1 ? ` ${index + 1}` : ''}
        </button>
      ))}
      {preview && <MediaPreviewDialog key={preview.url} media={preview} onClose={() => setPreview(undefined)} />}
    </div>
  );
}
