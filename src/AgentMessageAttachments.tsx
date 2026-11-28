import { useState } from 'react';
import { Play } from 'lucide-react';
import { agentAttachmentLabel, agentMessageAttachments, type AgentMessage } from '../shared/agent-message';
import { MediaPreviewDialog, type PreviewMedia } from './MediaPreviewDialog';

export function AgentMessageAttachments({ message }: { message: AgentMessage }) {
  const [preview, setPreview] = useState<PreviewMedia>();
  return <>
    {agentMessageAttachments(message).map((attachment, index) => <figure className={`iua-message-attachment is-${attachment.kind}`} key={attachment.id}>
      {attachment.kind === 'image' ? <img className="iua-reference" src={attachment.url} alt={attachment.name} />
        : attachment.kind === 'audio' ? <audio src={attachment.url} controls preload="metadata" aria-label={attachment.name} style={{ maxWidth: '100%' }} />
        : <button type="button" className="iua-reference iua-attachment-video-preview" title="点击放大播放" aria-label={`放大播放 ${attachment.name}`} aria-haspopup="dialog"
          onClick={() => setPreview({ kind: 'video', url: attachment.url, title: attachment.name, poster: attachment.thumbnail })}>
          {attachment.thumbnail ? <img src={attachment.thumbnail} alt="" loading="lazy" />
            : <video src={attachment.url} preload="metadata" muted playsInline aria-hidden="true" />}
          <span aria-hidden="true"><Play size={20} fill="currentColor" /></span>
        </button>}
      <figcaption>{agentAttachmentLabel(index, attachment.kind)}</figcaption>
    </figure>)}
    {preview && <MediaPreviewDialog key={preview.url} media={preview} autoPlay onClose={() => setPreview(undefined)} />}
  </>;
}
