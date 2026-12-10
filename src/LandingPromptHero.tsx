import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, AudioLines, Film, Image, LoaderCircle, Plus, X } from 'lucide-react';
import { useDict } from './i18n';
import { clipboardMediaFiles, promptMediaAccept, promptMediaKind, validatePromptMedia, type PromptMediaKind } from '../shared/prompt-media';
import { landingPromptModels } from './landing-prompt-models';
import LandingVideoShowcase from './LandingVideoShowcase';
import VgpuPrismBackground from './VgpuPrismBackground';
import './landing-prompt-hero.css';

const messages = {
  'zh-CN': {
    title: '创作灵感，成为灵感',
    subtitle: '探索发现，让灵感先做一次实验',
    placeholder: '描述你想创作的内容，例如：为我的香水制作一支有电影感的夏日广告…',
    placeholderPrefix: '描述你想创作的内容，例如：',
    placeholderExamples: [
      '为我的香水制作一支有电影感的夏日广告',
      '拆解这条爆款短视频的镜头语言并生成复刻分镜',
      '为新款耳机设计一组 4K 极简棚拍与户外场景主图',
      '把这张产品图延展成 15 秒高质感品牌短片',
    ],
    placeholderTypeMs: 65,
    placeholderDeleteMs: 32,
    prompt: '描述你的创作想法', models: 'AI 创作模型',
    video: '视频', image: '图片', audio: '音频', kind: '支持上传的附件类型', attach: '添加视频、图片或音频，也可直接粘贴或拖入', remove: '移除',
    start: '发送', preparing: '正在准备', overview: '认识 AI Creative Lab',
    empty: '先写下你的想法或添加参考素材，再开始创作。', formats: '支持 JPG、PNG、WebP 图片，MP4、MOV、WebM 视频，以及 MP3、M4A、WAV、AAC、FLAC、OGG、Opus 音频。',
    tooLarge: '图片最多 10 MB，视频最多 250 MB，音频最多 50 MB。', tooMany: '最多添加 3 张参考图片、1 条参考视频和 1 个音频文件。',
    attachmentPrompt: '请查看附件中的参考素材，帮我继续创作。',
  },
  en: {
    title: 'Create inspiration.\nBecome inspiration.',
    subtitle: 'Explore. Discover. Put inspiration to the test.',
    placeholder: 'Describe what you want to create, e.g. a cinematic summer campaign for my perfume…',
    placeholderPrefix: 'Describe what you want to create, e.g. ',
    placeholderExamples: [
      'a cinematic summer campaign for my perfume',
      'break down this viral video into reusable storyboards',
      'a set of 4K studio and lifestyle hero shots for my headphones',
      'turn this product photo into a 15-second brand film',
    ],
    placeholderTypeMs: 42,
    placeholderDeleteMs: 22,
    prompt: 'Describe your creative idea', models: 'AI creative models',
    video: 'Video', image: 'Image', audio: 'Audio', kind: 'Supported attachment types', attach: 'Add video, images or audio; paste or drop files here', remove: 'Remove',
    start: 'Send', preparing: 'Preparing', overview: 'Meet AI Creative Lab',
    empty: 'Write down your idea or add a reference to start creating.', formats: 'Add JPG, PNG or WebP images; MP4, MOV or WebM video; or MP3, M4A, WAV, AAC, FLAC, OGG or Opus audio.',
    tooLarge: 'Images can be up to 10 MB; videos up to 250 MB; audio up to 50 MB.', tooMany: 'Add up to 3 images, 1 video and 1 audio file.',
    attachmentPrompt: 'Please review the attached references and help me continue creating.',
  },
};

function useTypewriterPlaceholder({
  prefix,
  examples,
  fallback,
  typeMs,
  deleteMs,
  active,
}: {
  prefix: string;
  examples: readonly string[];
  fallback: string;
  typeMs: number;
  deleteMs: number;
  active: boolean;
}) {
  const [text, setText] = useState(fallback);

  useEffect(() => {
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !examples.length) {
      setText(fallback);
      return;
    }
    if (!active) return;

    let exampleIndex = 0;
    let charIndex = 0;
    let deleting = false;
    let timer = 0;

    setText(prefix);

    const step = () => {
      const chars = Array.from(examples[exampleIndex] ?? '');
      if (!deleting) {
        charIndex += 1;
        setText(prefix + chars.slice(0, charIndex).join(''));
        if (charIndex >= chars.length) {
          deleting = true;
          timer = window.setTimeout(step, 1800);
        } else {
          timer = window.setTimeout(step, typeMs);
        }
      } else {
        charIndex -= 1;
        setText(prefix + chars.slice(0, Math.max(0, charIndex)).join(''));
        if (charIndex <= 0) {
          deleting = false;
          exampleIndex = (exampleIndex + 1) % examples.length;
          timer = window.setTimeout(step, 320);
        } else {
          timer = window.setTimeout(step, deleteMs);
        }
      }
    };

    timer = window.setTimeout(step, 360);
    return () => window.clearTimeout(timer);
  }, [active, prefix, examples, fallback, typeMs, deleteMs]);

  return text;
}

type Reference = { id: string; file: File; kind: PromptMediaKind };

function ReferenceThumbnail({ file, kind }: { file: File; kind: 'image' | 'video' }) {
  const [url, setUrl] = useState<string>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const previewUrl = URL.createObjectURL(file);
    setUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [file]);

  const FallbackIcon = kind === 'video' ? Film : Image;
  const ready = () => setStatus('ready');
  const failed = () => setStatus('failed');

  return <span className="lp-reference-thumbnail" aria-hidden="true" data-ready={status === 'ready' || undefined}>
    {status !== 'ready' && <FallbackIcon size={18} />}
    {url && status !== 'failed' && (kind === 'image'
      ? <img src={url} alt="" onLoad={ready} onError={failed} />
      : <video src={url} preload="auto" muted playsInline
        onLoadedMetadata={({ currentTarget: video }) => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = Math.min(0.1, video.duration / 2);
          }
        }}
        onLoadedData={({ currentTarget: video }) => { if (!video.seeking) ready(); }}
        onSeeked={ready} onError={failed} />)}
  </span>;
}

export default function LandingPromptHero({ onStart, busy, error }: {
  onStart: (prompt: string, files: File[]) => void; busy: boolean; error?: string;
}) {
  const t = useDict(messages);
  const [prompt, setPrompt] = useState('');
  const [references, setReferences] = useState<Reference[]>([]);
  const [inputError, setInputError] = useState('');
  const animatedPlaceholder = useTypewriterPlaceholder({
    prefix: t.placeholderPrefix,
    examples: t.placeholderExamples,
    fallback: t.placeholder,
    typeMs: t.placeholderTypeMs,
    deleteMs: t.placeholderDeleteMs,
    active: !prompt && !busy,
  });
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const hero = section.current;
    const page = hero?.parentElement;
    if (!hero || !page) return;
    const chrome = Array.from(page.children).filter(element => element.matches('.landing-nav, .landing-announcement'));
    const update = () => {
      const height = chrome.reduce((sum, element) => sum + element.getBoundingClientRect().height, 0);
      hero.style.setProperty('--lp-chrome-height', `${height}px`);
    };
    const observer = new ResizeObserver(update);
    chrome.forEach(element => observer.observe(element));
    update();
    return () => observer.disconnect();
  }, []);

  const addReferences = (files: File[]) => {
    if (busy || !files.length) return;
    const invalid = validatePromptMedia(files, references.map(item => item.kind));
    if (invalid) { setInputError(t[invalid]); return; }
    const entries = files.map(file => ({ id: crypto.randomUUID(), file, kind: promptMediaKind(file)! }));
    setReferences(current => [...current, ...entries]);
    setInputError('');
  };
  const removeReference = (id: string) => {
    setReferences(current => current.filter(reference => reference.id !== id));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!prompt.trim() && !references.length) { setInputError(t.empty); textarea.current?.focus(); return; }
    setInputError('');
    onStart(prompt.trim() || t.attachmentPrompt, references.map(item => item.file));
  };

  return <><section className="lp-hero lp-prism-hero" id="create" ref={section} aria-labelledby="lp-title" data-hero-theme="true">
    <VgpuPrismBackground />
    <div className="lp-body">
      <div className="lp-marquee" role="region" aria-label={t.models} tabIndex={0}>
        <div className="lp-model-track">{[false, true].map(duplicate => <div key={String(duplicate)} className="lp-model-group" role={duplicate ? undefined : 'list'} aria-hidden={duplicate || undefined}>
          {landingPromptModels.map(item => <span className="lp-model" role={duplicate ? undefined : 'listitem'} key={item.id}><img className={item.icon === 'openai' ? 'lp-mono-logo' : undefined} src={`/assets/landing/prompt-models/${item.icon}.svg`} width={23} height={23} alt="" /><span>{item.label}</span></span>)}
        </div>)}</div>
      </div>
      <div className="lp-heading"><h1 id="lp-title">{t.title}</h1><p className="lp-subtitle">{t.subtitle}</p></div>
      <form className="lp-composer" onSubmit={submit} aria-busy={busy}
        onPaste={event => {
          const files = clipboardMediaFiles(event.clipboardData);
          if (!files.length) return;
          if (!event.clipboardData.getData('text/plain')) event.preventDefault();
          addReferences(files);
        }}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy'; } }}
        onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); addReferences(Array.from(event.dataTransfer.files)); } }}>
        {references.length > 0 && <ul className="lp-references" aria-label={t.attach}>{references.map(item => <li key={item.id}>
          {item.kind === 'audio' ? <AudioLines size={18} aria-hidden="true" /> : <ReferenceThumbnail file={item.file} kind={item.kind} />}
          <span className="lp-reference-name" title={item.file.name}>{item.file.name}</span><button type="button" onClick={() => removeReference(item.id)} disabled={busy} aria-label={`${t.remove} ${item.file.name}`}><X size={13} /></button>
        </li>)}</ul>}
        <textarea ref={textarea} value={prompt} onChange={event => { setPrompt(event.target.value); setInputError(''); }} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
        }} placeholder={animatedPlaceholder} aria-label={t.prompt} aria-invalid={!!inputError || undefined} aria-describedby={inputError || error ? 'lp-error' : undefined} maxLength={6000} rows={3} disabled={busy} />
        <div className="lp-toolbar">
          <div className="lp-tools">
            <button type="button" className="lp-attach" title={t.attach} aria-label={t.attach} disabled={busy} onClick={() => fileInput.current?.click()}><Plus size={22} /></button>
            <input ref={fileInput} type="file" accept={promptMediaAccept} multiple hidden disabled={busy} onChange={event => { addReferences(Array.from(event.target.files || [])); event.target.value = ''; }} />
            <div className="lp-media-types" role="list" aria-label={t.kind}><span role="listitem"><Film size={15} aria-hidden="true" />{t.video}</span><span role="listitem"><Image size={15} aria-hidden="true" />{t.image}</span><span role="listitem"><AudioLines size={15} aria-hidden="true" />{t.audio}</span></div>
          </div>
          <button type="submit" className="lp-submit" data-ui-target="landing-start-creating" aria-label={busy ? t.preparing : t.start} title={busy ? t.preparing : t.start} disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <ArrowRight size={20} aria-hidden="true" />}</button>
        </div>
      </form>
      {(inputError || error) && <p id="lp-error" className="lp-error" role="alert">{inputError || error}</p>}
    </div>
    <a className="lp-scroll-cue" href="#overview"><span>{t.overview}</span><ArrowDown size={15} /></a>
  </section><LandingVideoShowcase /></>;
}
