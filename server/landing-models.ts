import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { landingModels, type LandingModel, type LandingModelSnapshot } from '../shared/landing-models';

const modelSources = {
  openai: 'https://developers.openai.com/api/docs/models.md',
  gemini: 'https://aistudio.google.com/docs/models?hl=en',
};
type Source = keyof typeof modelSources;

// Read only public model titles and stable document IDs. This feed never registers
// a callable model, changes a workbench preference, or uses a customer's API key.
async function officialNames(icon: Source, previous: LandingModel[]): Promise<LandingModel[]> {
  const response = await fetch(modelSources[icon], {
    headers: { Accept: 'text/markdown' }, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  const section = icon === 'openai' ? /^Featured models\b/ : /^All Gemini [\d.]+ models\b/;
  const featured = text.split(/^## /m).find(part => section.test(part));
  if (!featured) throw new Error('Missing model section');
  const links = icon === 'openai'
    ? /^- \[(GPT[- ][\w .-]{1,55})\]\(\/api\/docs\/models\/(gpt-[a-z0-9.-]+)\.md\)/gm
    : /^\[(Gemini [\w .-]{1,55})\]\(\/docs\/models\/(gemini-[a-z0-9.-]+)\)/gm;
  const keep = new Set(previous.map(m => m.id));
  const names = new Map<string, LandingModel>();
  // Keep older entries while the full catalog still lists them, even when they
  // leave the featured section. Don't infer replacements from publication order.
  for (const [, label, id] of featured.matchAll(links)) {
    if (!/\bLive\b/.test(label)) names.set(id, { id, label, icon });
  }
  if (!names.size) throw new Error('No recognized model names');
  const all = [...text.matchAll(links)];
  // A new GPT or GPT Image version may be listed before it is featured.
  for (const prefix of ['gpt-', 'gpt-image-']) {
    const versions = all.map(([, , id]) => id).filter(id => id.startsWith(prefix))
      .map(id => id.slice(prefix.length).split('-')[0]).filter(v => /^\d+(?:\.\d+)*$/.test(v));
    const newest = versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
    if (!newest) continue;
    for (const [, , id] of all) {
      if (id === prefix + newest || id.startsWith(prefix + newest + '-')) keep.add(id);
    }
  }
  for (const [, label, id] of all) {
    if (keep.has(id)) names.set(id, { id, label, icon });
  }
  return [...names.values()];
}

export function createLandingModels(dataDir: string, catalog: string) {
  const file = path.join(dataDir, 'landing-models.json');
  let snapshot: LandingModelSnapshot | undefined;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(saved.models) && saved.models.length && Number.isFinite(Date.parse(saved.updatedAt))) snapshot = saved;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Cannot read saved landing model list', error);
  }

  function localModels() {
    const labels = new Map<string, string>();
    try {
      for (const entry of JSON.parse(fs.readFileSync(catalog, 'utf8')).models) {
        if (typeof entry.slug === 'string' && typeof entry.display_name === 'string') {
          labels.set(entry.slug, entry.display_name.trim());
        }
      }
    } catch { console.warn('Using bundled landing model labels'); }
    return landingModels(labels);
  }

  async function refresh() {
    try {
      const local = localModels();
      const prior = snapshot?.models ?? local;
      const results = await Promise.all((['openai', 'gemini'] as const).map(async icon => {
        try {
          return await officialNames(icon, prior);
        } catch (error) {
          console.warn('Keeping last landing models for', icon, error);
          return null;
        }
      }));
      if (!results.some(Boolean) && snapshot) return;
      const groups = [
        results[0] ?? prior.filter(m => m.id.startsWith('gpt-')),
        results[1] ?? prior.filter(m => m.id.startsWith('gemini-')),
      ];
      // Show the two catalogs side by side in the rotation. Keep the other
      // entries from the site's public picker, deduplicated by model ID.
      const combined = new Map<string, LandingModel>();
      for (let i = 0; i < Math.max(...groups.map(g => g.length)); i++) {
        for (const group of groups) if (group[i]) combined.set(group[i].id, group[i]);
      }
      for (const model of local) if (!combined.has(model.id)) combined.set(model.id, model);
      const models = [...combined.values()];
      if (snapshot && snapshot.models.length === models.length && models.every((model, i) => {
        const old = prior[i];
        return old.id === model.id && old.label === model.label && old.icon === model.icon;
      })) return;
      const next = { models, updatedAt: new Date().toISOString() };
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
        fs.renameSync(temporary, file);
      } finally { fs.rmSync(temporary, { force: true }); }
      snapshot = next;
    } catch (error) {
      console.warn('Keeping previous landing model list', error);
    }
  }
  void refresh();
  setInterval(refresh, 6 * 60 * 60_000).unref();
  return () => snapshot;
}
