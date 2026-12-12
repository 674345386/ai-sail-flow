import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MediaPreviewDialog, type PreviewMedia } from '../MediaPreviewDialog';

const THOUGHT_OPEN = /<\s*thought\s*>/gi;
const THOUGHT_CLOSE = /<\s*\/\s*thought\s*>/gi;

function sanitizeVisibleAgentMarkdown(text: string): string {
  const withoutBlocks = text.replace(/<\s*thought\s*>[\s\S]*?<\s*\/\s*thought\s*>/gi, '');
  const open = withoutBlocks.search(THOUGHT_OPEN);
  if (open !== -1) return withoutBlocks.slice(0, open).trim();
  return withoutBlocks.replace(THOUGHT_CLOSE, '').trim();
}

export function AgentConversationText({ text }: { text: string }) {
  const visibleText = useMemo(() => sanitizeVisibleAgentMarkdown(text), [text]);
  const [preview, setPreview] = useState<PreviewMedia>();
  if (!visibleText) return null;

  return (
    <div className="iua-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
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
        {visibleText}
      </ReactMarkdown>
      {preview && <MediaPreviewDialog key={preview.url} media={preview} onClose={() => setPreview(undefined)} />}
    </div>
  );
}
