import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { agentAttachmentLabel, agentMessageAttachments, type AgentMessage } from '../shared/agent-message';
import { MediaPreviewDialog, type PreviewMedia } from './MediaPreviewDialog';
import { apiBlob } from './api';

function AttachmentImage({ src, alt, className, loading }: { src: string; alt: string; className?: string; loading?: 'lazy' | 'eager' }) {
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);
  const triedRef = useRef<string | null>(null);

  useEffect(() => {
    setFallbackSrc(null);
    triedRef.current = null;
  }, [src]);

  useEffect(() => () => {
    if (fallbackSrc) URL.revokeObjectURL(fallbackSrc);
  }, [fallbackSrc]);

  return (
    <img
      className={className}
      src={fallbackSrc || src}
      alt={alt}
      loading={loading}
      onError={() => {
        if (!fallbackSrc && src.startsWith('/media/') && triedRef.current !== src) {
          triedRef.current = src;
          void apiBlob(src).then(blob => setFallbackSrc(URL.createObjectURL(blob))).catch(() => {});
        }
      }}
    />
  );
}

export function AgentMessageAttachments({ message }: { message: AgentMessage }) {
  const [preview, setPreview] = useState<PreviewMedia>();
  return <>
    {agentMessageAttachments(message).map((attachment, index) => {
      const label = agentAttachmentLabel(index, attachment.kind);
      const name = attachment.name?.trim();
      return <figure className={`iua-message-attachment is-${attachment.kind}`} key={attachment.id}>
        {attachment.kind === 'image' ? <button type="button" className="iua-reference iua-attachment-image-preview" title="点击预览大图" aria-label={`预览 ${name || label}`} aria-haspopup="dialog"
            onClick={() => setPreview({ kind: 'image', url: attachment.url, title: name || label })}>
            <AttachmentImage src={attachment.url} alt={attachment.name} />
          </button>
          : attachment.kind === 'audio' ? <audio src={attachment.url} controls preload="metadata" aria-label={attachment.name} style={{ maxWidth: '100%' }} />
          : <button type="button" className="iua-reference iua-attachment-video-preview" title="点击放大播放" aria-label={`放大播放 ${name || label}`} aria-haspopup="dialog"
            onClick={() => setPreview({ kind: 'video', url: attachment.url, title: name || label, poster: attachment.thumbnail })}>
            {attachment.thumbnail ? <AttachmentImage src={attachment.thumbnail} alt="" loading="lazy" />
              : <video src={attachment.url} preload="metadata" muted playsInline aria-hidden="true" />}
            <span aria-hidden="true"><Play size={20} fill="currentColor" /></span>
          </button>}
        <figcaption>
          {attachment.kind === 'video' && name && <span className="iua-message-attachment-name" title={name} data-no-i18n>{name}</span>}
          {label}
        </figcaption>
      </figure>;
    })}
    {preview && <MediaPreviewDialog key={preview.url} media={preview} autoPlay onClose={() => setPreview(undefined)} />}
  </>;
}
