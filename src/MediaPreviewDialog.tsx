import { useEffect, useId, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';

export type PreviewMedia = { kind: 'image' | 'video'; url: string; title: string; poster?: string };

export function MediaPreviewDialog({ media, hint, autoPlay, onClose }: {
  media: PreviewMedia; hint?: string; autoPlay?: boolean; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    const video = dialog.querySelector('video');
    dialog.showModal();
    return () => {
      video?.pause();
      dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  return <dialog
    className="lab-media-preview-dialog"
    ref={ref}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}
  >
    <header>
      <div><strong id={titleId} title={media.title}>{media.title}</strong>{hint && <span>{hint}</span>}</div>
      <a href={media.url} target="_blank" rel="noreferrer" aria-label="打开原始素材"><ExternalLink size={15} aria-hidden="true" /></a>
      <button type="button" aria-label="关闭素材预览" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </header>
    {media.kind === 'video'
      ? <video src={media.url} poster={media.poster} controls autoPlay={autoPlay} playsInline preload="metadata" aria-label={media.title} />
      : <img src={media.url} alt={media.title} />}
  </dialog>;
}
