#!/usr/bin/env node
/**
 * Package a release archive for scripts/stage-release.sh.
 *
 * The archive used to be produced by tarring the whole repository, which shipped work/ (145 MB),
 * docs/ (25 MB), and the landing media twice (public/ + dist/, 200 MB each) on top of ~10 MB of
 * actual code. Everything below is the exact set the production container bind-mounts; nothing
 * else is needed to run.
 *
 * Usage:
 *   npm run build:prod && node scripts/package-release.mjs [--out release.tar.gz]
 *   node scripts/package-release.mjs --revision <40-hex> --skip-verify
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SHIPPED = [
  'dist',
  'public',
  'server',
  'shared',
  'src',
  'scripts',
  'skills',
  'assets',
  'package.json',
  'package-lock.json',
];

// Landing media is served from SOP_LANDING_MEDIA_DIR at runtime; see vite.config.ts and server/index.ts.
const EXCLUDED = ['public/assets/landing'];

function flag(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function formatMegabytes(bytes) {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function directoryBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? directoryBytes(full) : fs.statSync(full).size;
  }
  return total;
}

function shouldCopy(source) {
  const relative = path.relative(root, source).split(path.sep).join('/');
  return !EXCLUDED.some(excluded => relative === excluded || relative.startsWith(`${excluded}/`));
}

function listFiles(dir, prefix) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listFiles(full, relative));
    else if (entry.isFile()) files.push({ absolute: full, relative });
  }
  return files;
}

const skipVerify = process.argv.includes('--skip-verify');
const revision = flag('--revision') ?? spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
if (!/^[0-9a-f]{40}$/.test(revision)) {
  console.error(`[release] expected a 40-character git revision, got "${revision}".`);
  process.exit(1);
}

const output = path.resolve(root, flag('--out') ?? `release-${revision.slice(0, 8)}.tar.gz`);

if (!skipVerify) {
  const verify = spawnSync(process.execPath, ['scripts/verify-build.mjs', '--require-auth'], { cwd: root, stdio: 'inherit' });
  if (verify.status !== 0) {
    console.error('[release] verification failed; run `npm run build:prod` before packaging.');
    process.exit(1);
  }
}

const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout.trim();
if (dirty) console.warn('[release] WARNING: working tree has uncommitted changes; the archive will not match the revision.');

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'sop-release-'));
const cleanup = () => fs.rmSync(stage, { recursive: true, force: true });
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

try {
  const appDir = path.join(stage, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  for (const entry of SHIPPED) {
    const source = path.join(root, entry);
    if (!fs.existsSync(source)) throw new Error(`missing build input: ${entry} (run npm run build:prod first)`);
    fs.cpSync(source, path.join(appDir, entry), { recursive: true, filter: shouldCopy, preserveTimestamps: true });
  }
  fs.writeFileSync(path.join(appDir, 'REVISION'), `${revision}\n`);

  const files = listFiles(appDir, 'app').sort((left, right) => left.relative.localeCompare(right.relative));
  const lines = files.map(({ absolute, relative }) => {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
    return `${hash}  ${relative}`;
  });
  fs.writeFileSync(path.join(stage, 'SHA256SUMS'), `${lines.join('\n')}\n`);

  const tar = spawnSync('tar', ['-czf', output, '-C', stage, 'app', 'SHA256SUMS'], { stdio: 'inherit' });
  if (tar.status !== 0) throw new Error('tar failed');

  const payload = directoryBytes(appDir);
  console.log(`[release] ${path.basename(output)}: ${files.length} files, `
    + `${formatMegabytes(fs.statSync(output).size)} compressed, ${formatMegabytes(payload)} on disk, revision ${revision.slice(0, 8)}`);
  console.log('[release] stage it with: bash scripts/stage-release.sh ' + output);
} finally {
  cleanup();
}
