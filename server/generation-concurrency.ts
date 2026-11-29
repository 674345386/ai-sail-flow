import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dataDir } from './store';

export type GenerationConcurrencyConfig = {
  projectImageConcurrency: number;
  projectVideoConcurrency: number;
  globalVideoConcurrency: number;
};

const configFile = path.join(dataDir, '.generation-concurrency.json');

function clampConcurrency(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(20, Math.round(num)));
}

function readSaved(): Partial<GenerationConcurrencyConfig> {
  try {
    return JSON.parse(fs.readFileSync(configFile, 'utf8')) as Partial<GenerationConcurrencyConfig>;
  } catch {
    return {};
  }
}

const saved = readSaved();
const defaultProjectImage = clampConcurrency(process.env.SOP_PROJECT_IMAGE_CONCURRENCY, 5);
const defaultProjectVideo = clampConcurrency(process.env.SOP_PROJECT_VIDEO_CONCURRENCY, 5);
const defaultGlobalVideo = Math.max(defaultProjectVideo, clampConcurrency(process.env.SOP_VIDEO_CONCURRENCY, 8));

let current: GenerationConcurrencyConfig = {
  projectImageConcurrency: clampConcurrency(saved.projectImageConcurrency, defaultProjectImage),
  projectVideoConcurrency: clampConcurrency(saved.projectVideoConcurrency, defaultProjectVideo),
  globalVideoConcurrency: Math.max(
    clampConcurrency(saved.projectVideoConcurrency, defaultProjectVideo),
    clampConcurrency(saved.globalVideoConcurrency, defaultGlobalVideo),
  ),
};

export function generationConcurrencyConfig(): GenerationConcurrencyConfig {
  return { ...current };
}

export function configureGenerationConcurrency(input: Partial<GenerationConcurrencyConfig>): GenerationConcurrencyConfig {
  const projectImageConcurrency = clampConcurrency(input.projectImageConcurrency, current.projectImageConcurrency);
  const projectVideoConcurrency = clampConcurrency(input.projectVideoConcurrency, current.projectVideoConcurrency);
  const globalVideoConcurrency = Math.max(
    projectVideoConcurrency,
    clampConcurrency(input.globalVideoConcurrency, current.globalVideoConcurrency),
  );
  const next: GenerationConcurrencyConfig = {
    projectImageConcurrency,
    projectVideoConcurrency,
    globalVideoConcurrency,
  };
  const temporary = `${configFile}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, configFile);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
  current = next;
  return { ...current };
}
