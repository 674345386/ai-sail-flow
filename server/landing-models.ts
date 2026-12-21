import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { LandingModel, LandingModelSnapshot } from '../shared/landing-models';

// Public display names only. Keep the workbench's callable models independent.
const sources = {
  openai: 'https://developers.openai.com/api/docs/models.md',
  google: 'https://aistudio.google.com/docs/latest-model?hl=en',
  claude: 'https://platform.claude.com/docs/en/about-claude/models/overview.md',
  video: 'https://platform.minimax.io/docs/guides/models-intro.md',
  videoCN: 'https://platform.minimaxi.com/docs/guides/models-intro.md',
  releases: 'https://platform.minimax.io/docs/release-notes/models.md',
  releasesCN: 'https://platform.minimaxi.com/docs/release-notes/models.md',
};
type Documents = Partial<Record<keyof typeof sources, string>>;

// Compare version numbers, keeping the first recommendation on a tie.
function newest(models: LandingModel[], pattern: RegExp, minimumMajor = 0) {
  let best: LandingModel | undefined;
  let version = '';
  for (const model of models) {
    const candidate = pattern.exec(model.id)?.[1];
    if (!candidate || parseInt(candidate, 10) < minimumMajor) continue;
    if (candidate.localeCompare(version, 'en', { numeric: true }) > 0) {
      best = model;
      version = candidate;
    }
  }
  return best;
}

function openAIModels(text: string) {
  const featured = text.split(/^## /m).find(section => /^Featured models\b/i.test(section)) ?? '';
  const links = /^- \[(GPT[- ][\w .-]{1,55})\]\(\/api\/docs\/models\/(gpt-[a-z0-9.-]+)\.md\)(.*)$/gm;
  const read = (source: string) => Array.from(source.matchAll(links), ([, label, id, description]) => ({
    model: { id, label, icon: 'openai' as const },
    priority: Number(/\b(flagship|detailed|high fidelity)\b/i.test(description)),
  })).sort((a, b) => b.priority - a.priority).map(entry => entry.model);
  return {
    general: read(featured).filter(m => !/-(cyber|audio|realtime|mini|nano|codex)\b/.test(m.id)),
    images: read(text).filter(m => m.id.startsWith('gpt-image-')),
  };
}

function geminiModels(text: string) {
  const id = /Default general-purpose[^\n`]*`(gemini-[a-z0-9.-]+)`/i.exec(text)?.[1]
    ?? /Start with `(gemini-[a-z0-9.-]+)`/i.exec(text)?.[1];
  const titles = text.matchAll(/^(Gemini [\w .-]{1,55})\s*\n\*\s+\*Model ID\* `(gemini-[a-z0-9.-]+)`/gm);
  const label = Array.from(titles).find(match => match[2] === id)?.[1];
  const video = /Video generation and editing[^\n`]*`(gemini-omni-([\d.]+)-([a-z]+))`/i.exec(text);
  return {
    general: id && label ? { id, label, icon: 'gemini' as const } : undefined,
    video: video ? {
      id: video[1],
      label: 'Gemini Omni ' + video[3][0].toUpperCase() + video[3].slice(1) + ' ' + video[2],
      icon: 'gemini' as const,
    } : undefined,
  };
}

function miniMaxVideos(docs: Documents) {
  // Only exact base names in the video table or an official release card count.
  // Mentions in prose, M4, H4 Image and other variants must not open this slot.
  const sections = [docs.video, docs.videoCN].map(doc =>
    doc?.split(/^#{1,3} /m).find(s => /^(Video|视频模型)\s*\n/i.test(s)));
  const listings = [...sections, docs.releases, docs.releasesCN].join('\n');
  const names = /^(?:\||>\s*\[card\])\s*\[MiniMax[- ]H(\d+(?:\.\d+)*)\]\(https:\/\/[^)]+\)/gmi;
  return Array.from(listings.matchAll(names), ([, version]): LandingModel => ({
    id: 'h' + version + '-video', label: 'MiniMax H' + version, icon: 'minimax',
  }));
}

// Project old multi-model snapshots through the same limits before serving them.
// A failed or unrecognized source leaves the other independent slots untouched.
export function selectLandingModels(docs: Documents, previous: LandingModel[]): LandingModel[] {
  const openai = openAIModels(docs.openai ?? '');
  const google = geminiModels(docs.google ?? '');
  const recommendation = /start with \[(Claude [\w .-]{1,48})\]\(https:\/\/platform\.claude\.com\/docs\/en\/models\//i.exec(docs.claude ?? '')?.[1];
  const claude: LandingModel | undefined = recommendation
    ? { id: recommendation.toLowerCase().replaceAll(' ', '-'), label: recommendation, icon: 'claude' }
    : previous.find(m => m.icon === 'claude');
  const cachedGoogle = previous.filter(m => /^gemini-(?!omni-)/.test(m.id));
  const cachedDefault = cachedGoogle.length === 1 ? cachedGoogle[0] : cachedGoogle.find(m => m.id === 'gemini-helium');
  const cachedImages = previous.filter(m => m.id.startsWith('gpt-image-'))
    .sort((a, b) => Number(b.id.endsWith('-sunburst')) - Number(a.id.endsWith('-sunburst')));
  const cachedVideo = previous.find(m => /^(gemini-omni-|omni_flash-)/.test(m.id));
  const models = [
    newest([...openai.general, ...previous], /^gpt-(\d+(?:\.\d+)*)(?:-[a-z]+)?$/),
    google.general ?? cachedDefault,
    newest([...miniMaxVideos(docs), ...previous], /^h(\d+(?:\.\d+)*)-video$/, 4),
    claude,
    newest([...openai.images, ...cachedImages], /^gpt-image-(\d+(?:\.\d+)*)(?:-[a-z]+)?$/),
    google.video ?? (cachedVideo && { ...cachedVideo, id: cachedVideo.id.replace(/^omni_flash-([\d.]+)$/, 'gemini-omni-$1-flash') }),
  ];
  return models.filter((m): m is LandingModel => !!m);
}

export function createLandingModels(dataDir: string) {
  const file = path.join(dataDir, 'landing-models.json');
  let snapshot: LandingModelSnapshot | undefined;
  function save(models: LandingModel[]) {
    if (!models.length || JSON.stringify(models) === JSON.stringify(snapshot?.models)) return;
    const next = { models, updatedAt: new Date().toISOString() };
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
      fs.renameSync(temporary, file);
    } finally { fs.rmSync(temporary, { force: true }); }
    snapshot = next;
  }

  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(saved.models) && Number.isFinite(Date.parse(saved.updatedAt))) {
      const models = selectLandingModels({}, saved.models);
      if (models.length && JSON.stringify(models) === JSON.stringify(saved.models)) snapshot = saved;
      else save(models);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Cannot read saved landing model list', error);
  }

  async function refresh() {
    const docs: Documents = {};
    await Promise.all((Object.keys(sources) as (keyof typeof sources)[]).map(async key => {
      try {
        const response = await fetch(sources[key], {
          headers: { Accept: 'text/markdown' }, signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        docs[key] = await response.text();
      } catch (error) {
        console.warn('Keeping last landing models for', key, error);
      }
    }));
    try {
      save(selectLandingModels(docs, snapshot?.models ?? []));
    } catch (error) {
      console.warn('Keeping previous landing model list', error);
    }
  }
  const initial = refresh();
  setInterval(refresh, 6 * 60 * 60_000).unref();
  return async () => {
    if (!snapshot) await initial;
    return snapshot;
  };
}
