import { useState } from 'react';
import { Play } from 'lucide-react';
import { agentAttachmentLabel, agentMessageAttachments, type AgentMessage } from '../shared/agent-message';
import { MediaPreviewDialog, type PreviewMedia } from './MediaPreviewDialog';

export function AgentMessageAttachments({ message }: { message: AgentMessage }) {
  const [preview, setPreview] = useState<PreviewMedia>();
  return <>
    {agentMessageAttachments(message).map((attachment, index) => {
      const label = agentAttachmentLabel(index, attachment.kind);
      const name = attachment.name?.trim();
      return <figure className={`iua-message-attachment is-${attachment.kind}`} key={attachment.id}>
        {attachment.kind === 'image' ? <img className="iua-reference" src={attachment.url} alt={attachment.name} />
          : attachment.kind === 'audio' ? <audio src={attachment.url} controls preload="metadata" aria-label={attachment.name} style={{ maxWidth: '100%' }} />
          : <button type="button" className="iua-reference iua-attachment-video-preview" title="点击放大播放" aria-label={`放大播放 ${name || label}`} aria-haspopup="dialog"
            onClick={() => setPreview({ kind: 'video', url: attachment.url, title: name || label, poster: attachment.thumbnail })}>
            {attachment.thumbnail ? <img src={attachment.thumbnail} alt="" loading="lazy" />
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
