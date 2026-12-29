import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle } from 'lucide-react';
import { clipboardMediaFiles, promptMediaKind, promptMediaLimits } from '../shared/prompt-media';
import { uploadLibraryFiles } from './mediaLibrary';
import { useDict } from './i18n';

const labels = {
  'zh-CN': {
    upload: '上传图片或视频模版', action: '点击上传，或拖到这里', paste: '粘贴',
    release: '松开添加到模版库', saving: '正在保存到模版库…', signIn: '登录后保存到个人模版库',
    formats: '支持 JPG、PNG、WebP 图片和 MP4、MOV、WebM 视频。',
    size: '图片不能超过 10 MB，视频不能超过 250 MB。', failed: '模版上传失败，请重试。',
  },
  en: {
    upload: 'Add an image or video template', action: 'Click or drop a file here', paste: 'to paste',
    release: 'Drop to add to your templates', saving: 'Saving to your templates…', signIn: 'Sign in to save your own templates',
    formats: 'Choose a JPG, PNG, WebP, MP4, MOV or WebM file.',
    size: 'Images can be up to 10 MB and videos up to 250 MB.', failed: 'Upload failed. Please try again.',
  },
};

// A moving, gently warped grid. The light falls off at the centre to keep the copy still and legible.
function TemplateWaves({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      const t = reduced.matches ? 1 : now / 1500;
      const w = element.width, h = element.height;
      const spacing = w / 82;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#e4efff';
      for (let row = -10; row < 122; row++) {
        const v = row / 110;
        const phase = v * 7 + t;
        const bend = Math.sin(phase) * 0.048;
        const sway = Math.cos(phase * 1.5) * 0.03;
        for (let col = -9; col < 92; col++) {
          const u = col / 82;
          const x = u + bend + 0.035 * Math.sin(u * 9 + v * 5 - t);
          const y = v + sway + 0.048 * Math.cos(u * 6 + phase * 0.75);
          const dx = x - 0.5, dy = y - 0.48;
          const edge = Math.min(1, (dx * dx + dy * dy) * 5);
          const wave = Math.cos(x * 5 - y * 7 + t * 1.5 + Math.sin(phase));
          ctx.globalAlpha = edge * (0.145 + 0.13 * wave);
          ctx.fillRect(x * w, y * h, spacing * 0.22, spacing * 0.22);
        }
      }
    };
    const tick = (now: number) => {
      if (now - last >= 1000 / 24) { draw(now); last = now; }
      frame = requestAnimationFrame(tick);
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      draw(performance.now());
      if (active && !reduced.matches && !document.hidden) frame = requestAnimationFrame(tick);
    };
    reset();
    reduced.addEventListener('change', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [active]);

  return <canvas ref={canvas} className="sg-template-waves" width={820} height={1100} aria-hidden="true" />;
}

type Props = {
  position: number;
  canUpload: boolean;
  onRequestAccess: () => void;
  onFocusCard: () => void;
  onSaved: (id: string) => void;
};

export default function SparkTemplateCard({ position, canUpload, onRequestAccess, onFocusCard, onSaved }: Props) {
  const t = useDict(labels);
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const active = position === 0;
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ V' : 'Ctrl V';

  async function save(files: File[]) {
    if (!files.length || saving) return;
    if (!canUpload) { onRequestAccess(); return; }
    for (const file of files) {
      const kind = promptMediaKind(file);
      if (kind !== 'image' && kind !== 'video') { setError(t.formats); return; }
      if (file.size > promptMediaLimits[kind].bytes) { setError(t.size); return; }
    }
    setSaving(true);
    setError('');
    try {
      const added = await uploadLibraryFiles(files, { template: true });
      onSaved(added[added.length - 1].id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t.failed);
    } finally { setSaving(false); }
  }

  const paste = useEffectEvent((event: ClipboardEvent) => {
    if (!active || event.defaultPrevented || !event.clipboardData) return;
    const files = clipboardMediaFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    void save(files);
  });
  useEffect(() => {
    if (!active) return;
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [active]);

  return <>
    <input ref={picker} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.jpg,.jpeg,.png,.webp,.mp4,.mov,.webm"
      onChange={event => {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = '';
        void save(files);
      }} />
    <button
      type="button"
      className="sg-card sg-template-card"
      data-pos={position}
      data-dragging={dragging}
      tabIndex={active ? 0 : -1}
      aria-label={t.upload}
      aria-busy={saving}
      onClick={() => {
        if (!active) { onFocusCard(); return; }
        if (!canUpload) { onRequestAccess(); return; }
        if (!saving) picker.current?.click();
      }}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = saving ? 'none' : 'copy';
        setDragging(!saving);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        onFocusCard();
        void save(Array.from(event.dataTransfer.files));
      }}
    >
      {Math.abs(position) < 2 && <TemplateWaves active={active} />}
      <span className="sg-template-copy" aria-live="polite">
        <span className="sg-template-icon">{saving ? <LoaderCircle className="sg-spin" size={18} /> : <ImagePlus size={18} />}</span>
        <strong>{saving ? t.saving : dragging ? t.release : t.upload}</strong>
        {!saving && !dragging && (canUpload
          ? <span>{t.action}<span className="sg-template-separator">·</span><kbd>{shortcut}</kbd> {t.paste}</span>
          : <span>{t.signIn}</span>)}
        {error && !dragging && <span className="sg-template-error" role="alert">{error}</span>}
      </span>
    </button>
  </>;
}
