import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Check, Film, FolderOpen, Image as ImageIcon, LoaderCircle, Package, Sparkles } from 'lucide-react';
import type { SkillAssetSummary } from '../../shared/skill-assets';
import type { LibraryMedia } from '../../shared/media-library';
import { api } from '../api';
import { loadMediaLibrary } from '../mediaLibrary';

export type MentionFilter = 'all' | 'skills';
export type MentionSkill = SkillAssetSummary;

export type AgentMentionPopoverHandle = {
  move: (delta: number) => void;
  selectActive: () => boolean;
};

type MentionEntry =
  | { kind: 'skill'; key: string; item: SkillAssetSummary }
  | { kind: 'media'; key: string; item: LibraryMedia };

let cachedSkills: SkillAssetSummary[] | null = null;
let cachedMedia: LibraryMedia[] | null = null;

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatRelativeTime(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const d = new Date(time);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function mentionMediaMeta(item: LibraryMedia): string {
  const parts: string[] = [item.kind === 'video' ? '视频' : '图片'];
  if (item.width && item.height) parts.push(`${item.width}×${item.height}`);
  else if (item.kind === 'video' && item.duration) parts.push(formatDuration(item.duration));
  else if (item.size > 0) parts.push(formatBytes(item.size));
  const when = formatRelativeTime(item.createdAt);
  if (when) parts.push(when);
  return parts.join(' · ');
}

function MentionMediaThumbnail({ item }: { item: LibraryMedia }) {
  const [stage, setStage] = useState<'thumb' | 'original' | 'fallback'>('thumb');
  useEffect(() => {
    setStage('thumb');
  }, [item.id, item.thumbnail, item.url]);

  const src =
    stage === 'thumb'
      ? item.thumbnail || (item.kind === 'image' ? item.url : '')
      : stage === 'original' && item.kind === 'image' && item.url !== item.thumbnail
        ? item.url
        : '';

  if (!src || stage === 'fallback') {
    return (
      <span className="iua-mention-thumb" aria-hidden="true">
        {item.kind === 'video' ? <Film size={15} /> : <ImageIcon size={15} />}
      </span>
    );
  }

  return (
    <span className="iua-mention-thumb" aria-hidden="true">
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => {
          if (stage === 'thumb' && item.kind === 'image' && item.url && item.url !== item.thumbnail) {
            setStage('original');
          } else {
            setStage('fallback');
          }
        }}
      />
      {item.kind === 'video' && (
        <span className="iua-mention-thumb-badge">
          <Film size={9} />
        </span>
      )}
    </span>
  );
}

export const AgentMentionPopover = forwardRef<AgentMentionPopoverHandle, {
  open: boolean;
  query: string;
  filter?: MentionFilter;
  mountedSkillIds: string[];
  attachedMediaKeys?: string[];
  onSelectSkill: (skill: SkillAssetSummary) => void;
  onSelectMedia: (media: LibraryMedia) => void;
  onOpenAssetLibrary?: () => void;
  onClose: () => void;
}>(function AgentMentionPopover(
  { open, query, filter = 'all', mountedSkillIds, attachedMediaKeys = [], onSelectSkill, onSelectMedia, onOpenAssetLibrary, onClose },
  ref,
) {
  const [skills, setSkills] = useState<SkillAssetSummary[]>(() => cachedSkills || []);
  const [mediaItems, setMediaItems] = useState<LibraryMedia[]>(() => cachedMedia || []);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const handleLibraryChange = () => {
      cachedMedia = null;
      setMediaVersion(v => v + 1);
    };
    window.addEventListener('media-library-changed', handleLibraryChange);
    return () => window.removeEventListener('media-library-changed', handleLibraryChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const needSkills = !cachedSkills;
    const needMedia = filter === 'all' && !cachedMedia;
    if (!needSkills && !needMedia) return;
    setLoading(true);
    void Promise.allSettled([
      needSkills
        ? Promise.allSettled([
            api<{ assets: SkillAssetSummary[] }>('/api/skill-assets?scope=public'),
            api<{ assets: SkillAssetSummary[] }>('/api/skill-assets?scope=personal'),
          ]).then(([pub, per]) => {
            const merged = new Map<string, SkillAssetSummary>();
            if (pub.status === 'fulfilled') pub.value.assets.forEach(a => merged.set(a.id, a));
            if (per.status === 'fulfilled') per.value.assets.forEach(a => merged.set(a.id, a));
            const list = Array.from(merged.values());
            cachedSkills = list;
            if (alive) setSkills(list);
          })
        : Promise.resolve(),
      needMedia
        ? loadMediaLibrary(undefined, { sort: 'recent' }).then(page => {
            const list = (page.items || []).slice(0, 12);
            cachedMedia = list;
            if (alive) setMediaItems(list);
          })
        : Promise.resolve(),
    ]).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [open, filter, mediaVersion]);

  const attachedKeySet = useMemo(() => new Set(attachedMediaKeys), [attachedMediaKeys]);

  const normalized = query.trim().toLowerCase();
  const filteredSkills = useMemo(() => {
    const list = skills.filter(s =>
      !normalized || `${s.name} ${s.summary} ${s.topics.join(' ')}`.toLowerCase().includes(normalized),
    );
    return list.slice(0, filter === 'skills' ? 10 : 6);
  }, [skills, normalized, filter]);

  const filteredMedia = useMemo(() => {
    if (filter === 'skills') return [];
    return mediaItems
      .filter(m => !normalized || m.name.toLowerCase().includes(normalized))
      .slice(0, 5);
  }, [mediaItems, normalized, filter]);

  const entries = useMemo<MentionEntry[]>(() => [
    ...filteredSkills.map(item => ({ kind: 'skill' as const, key: `skill:${item.id}`, item })),
    ...filteredMedia.map(item => ({ kind: 'media' as const, key: `media:${item.id}`, item })),
  ], [filteredSkills, filteredMedia]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filter, open]);

  const triggerEntry = (entry: MentionEntry | undefined) => {
    if (!entry) return false;
    if (entry.kind === 'skill') onSelectSkill(entry.item);
    else onSelectMedia(entry.item);
    return true;
  };

  useImperativeHandle(ref, () => ({
    move(delta: number) {
      if (!entries.length) return;
      setActiveIndex(prev => (prev + delta + entries.length) % entries.length);
    },
    selectActive() {
      return triggerEntry(entries[activeIndex]);
    },
  }), [entries, activeIndex, onSelectSkill, onSelectMedia]);

  if (!open) return null;

  let cursor = 0;

  return (
    <div className="iua-mention-popover" role="listbox" aria-label="快捷挂载技能与素材">
      <div className="iua-mention-head">
        <span>{filter === 'skills' ? '选择 Skills 技能' : '快捷挂载 · Skills 与素材'}</span>
        {query && <small>@{query}</small>}
      </div>
      <div className="iua-mention-list">
        {loading && !entries.length ? (
          <div className="iua-mention-empty"><LoaderCircle size={14} className="spin" /> 正在读取技能与素材…</div>
        ) : !entries.length ? (
          <div className="iua-mention-empty">{normalized ? `未找到匹配 “${query}” 的技能或素材` : '暂无可挂载的技能或素材'}</div>
        ) : (
          <>
            {filteredSkills.length > 0 && (
              <div className="iua-mention-group">
                <div className="iua-mention-group-label"><Sparkles size={12} aria-hidden="true" /> Skills</div>
                {filteredSkills.map(skill => {
                  const idx = cursor++;
                  const mounted = mountedSkillIds.includes(skill.id);
                  return (
                    <button
                      type="button"
                      key={skill.id}
                      role="option"
                      aria-selected={activeIndex === idx}
                      className={`iua-mention-item${activeIndex === idx ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={e => { e.preventDefault(); onSelectSkill(skill); }}
                    >
                      <span className="iua-mention-icon is-skill"><Package size={14} aria-hidden="true" /></span>
                      <span className="iua-mention-copy">
                        <strong>{skill.name}</strong>
                        <small>{skill.summary || '创作技能'}</small>
                      </span>
                      {mounted && <Check size={14} className="iua-mention-check" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
            {filteredMedia.length > 0 && (
              <div className="iua-mention-group">
                <div className="iua-mention-group-label"><FolderOpen size={12} aria-hidden="true" /> 最近素材</div>
                {filteredMedia.map(item => {
                  const idx = cursor++;
                  const attached = attachedKeySet.has(item.id) || (!!item.filename && attachedKeySet.has(item.filename));
                  return (
                    <button
                      type="button"
                      key={item.id}
                      role="option"
                      aria-selected={activeIndex === idx}
                      className={`iua-mention-item${activeIndex === idx ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={e => { e.preventDefault(); onSelectMedia(item); }}
                    >
                      <MentionMediaThumbnail item={item} />
                      <span className="iua-mention-copy">
                        <strong>{item.name}</strong>
                        <small>{mentionMediaMeta(item)}</small>
                      </span>
                      {attached && <Check size={14} className="iua-mention-check" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
      {onOpenAssetLibrary && (
        <div className="iua-mention-footer">
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); onClose(); onOpenAssetLibrary(); }}
          >
            <FolderOpen size={13} aria-hidden="true" />
            <span>浏览全部素材库…</span>
          </button>
        </div>
      )}
    </div>
  );
});
