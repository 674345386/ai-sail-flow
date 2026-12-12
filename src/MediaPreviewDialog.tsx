import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { apiBlob } from './api';

export interface PreviewMedia {
  kind: 'image' | 'video';
  url: string;
  title: string;
  poster?: string;
  meta?: string;
  model?: string;
}

function PreviewImage({ src, alt }: { src: string; alt: string }) {
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);
  const triedRef = useRef(false);

  useEffect(() => {
    setFallbackSrc(null);
    triedRef.current = false;
  }, [src]);

  useEffect(() => () => {
    if (fallbackSrc) URL.revokeObjectURL(fallbackSrc);
  }, [fallbackSrc]);

  return (
    <img
      src={fallbackSrc || src}
      alt={alt}
      onError={() => {
        if (triedRef.current || !src.startsWith('/media/')) return;
        triedRef.current = true;
        apiBlob(src).then(blob => {
          setFallbackSrc(URL.createObjectURL(blob));
        }).catch(() => {});
      }}
    />
  );
}

export function MediaPreviewDialog({ media, hint: hintProp, autoPlay = true, onClose }: { media: PreviewMedia; hint?: string; autoPlay?: boolean; onClose: () => void }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const hint = hintProp || [media.model, media.meta].filter(Boolean).join(' · ');
  const isImage = media.kind === 'image';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
  }, [media.url]);

  return (
    <dialog
      ref={dialogRef}
      className={`lab-media-preview-dialog${isImage ? ' is-image' : ''}`}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
            onClose();
          }
        }
      }}
    >
      {isImage ? (
        <>
          <PreviewImage src={media.url} alt={media.title} />
          <div className="lab-media-preview-pill">
            <strong id={titleId} title={media.title}>{media.title}</strong>
            {hint && <span>{hint}</span>}
            <a href={media.url} target="_blank" rel="noreferrer" aria-label="打开原始素材" title="打开原始素材">
              <ExternalLink size={14} aria-hidden="true" />
            </a>
            <button type="button" aria-label="关闭素材预览" title="关闭预览" onClick={onClose}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <>
          <header>
            <div>
              <strong id={titleId}>{media.title}</strong>
              {hint && <span>{hint}</span>}
            </div>
            <div>
              <a href={media.url} target="_blank" rel="noreferrer">打开原始素材</a>
              <button type="button" aria-label="关闭素材预览" onClick={onClose}>关闭</button>
            </div>
          </header>
          <video key={media.url} src={media.url} poster={media.poster} controls autoPlay={autoPlay} playsInline />
        </>
      )}
    </dialog>
  );
}
