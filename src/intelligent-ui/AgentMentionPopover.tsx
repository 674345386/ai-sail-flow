import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Check, Film, FolderOpen, Image as ImageIcon, LoaderCircle, Package, Sparkles } from 'lucide-react';
import type { SkillAssetSummary } from '../../shared/skill-assets';
import type { LibraryMedia } from '../../shared/media-library';
import { api } from '../api';
import { loadMediaLibrary } from '../mediaLibrary';

export type AgentMentionPopoverHandle = {
  move: (delta: number) => void;
  selectActive: () => boolean;
};

type MentionEntry =
  | { kind: 'skill'; key: string; item: SkillAssetSummary }
  | { kind: 'media'; key: string; item: LibraryMedia };

let cachedSkills: SkillAssetSummary[] | null = null;
let cachedMedia: LibraryMedia[] | null = null;

export const AgentMentionPopover = forwardRef<AgentMentionPopoverHandle, {
  open: boolean;
  query: string;
  filter?: 'all' | 'skills';
  mountedSkillIds: string[];
  onSelectSkill: (skill: SkillAssetSummary) => void;
  onSelectMedia: (media: LibraryMedia) => void;
  onOpenAssetLibrary?: () => void;
  onClose: () => void;
}>(function AgentMentionPopover(
  { open, query, filter = 'all', mountedSkillIds, onSelectSkill, onSelectMedia, onOpenAssetLibrary, onClose },
  ref,
) {
  const [skills, setSkills] = useState<SkillAssetSummary[]>(() => cachedSkills || []);
  const [mediaItems, setMediaItems] = useState<LibraryMedia[]>(() => cachedMedia || []);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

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
  }, [open, filter]);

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
                      <span className="iua-mention-icon">
                        {item.kind === 'video' ? <Film size={14} aria-hidden="true" /> : <ImageIcon size={14} aria-hidden="true" />}
                      </span>
                      <span className="iua-mention-copy">
                        <strong>{item.name}</strong>
                        <small>{item.kind === 'video' ? '视频素材' : '图片素材'}</small>
                      </span>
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
