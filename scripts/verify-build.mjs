#!/usr/bin/env node
// Guards the release bundle against the regression that shipped a dist without auth-session sync:
// a plain `npm run build` (VITE_REQUIRE_AUTH unset) can tree-shake syncPublicServerSession and the
// POST /api/auth/session call, so /media/* requests never get the sop_media_session cookie.
//
// Usage:
//   node scripts/verify-build.mjs                  # warn when the auth marker is missing (local/self-host builds)
//   node scripts/verify-build.mjs --require-auth   # fail when the auth marker is missing (public deployments)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireAuth = process.argv.includes('--require-auth')
  || process.env.VITE_REQUIRE_AUTH === 'true';
const problems = [];
const notes = [];

function readIfExists(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
}

const indexPath = path.join(root, 'dist', 'index.html');
const indexHtml = readIfExists(indexPath);
if (!indexHtml || !indexHtml.trim()) problems.push('dist/index.html is missing or empty; run npm run build first.');

const assetsDir = path.join(root, 'dist', 'assets');
let assetFiles = [];
try {
  assetFiles = fs.readdirSync(assetsDir).filter(name => name.endsWith('.js'));
} catch {
  problems.push(`dist/assets is missing; the Vite build did not produce any JavaScript.`);
}
const authMarker = '/api/auth/session';
const authBundles = assetFiles.filter(name => (readIfExists(path.join(assetsDir, name)) || '').includes(authMarker));
if (!assetFiles.length) {
  problems.push('dist/assets contains no .js files.');
} else if (!authBundles.length) {
  const message = `dist/assets/*.js no longer contains "${authMarker}": syncPublicServerSession was tree-shaken, `
    + 'so the browser never refreshes sop_media_session and /media/* falls back to cookie-only auth. '
    + 'Build public releases with: VITE_REQUIRE_AUTH=true npm run build (or npm run build:prod).';
  (requireAuth ? problems : notes).push(message);
}

const serverBundlePath = path.join(root, 'server', '.dist', 'index.mjs');
const serverBundle = readIfExists(serverBundlePath);
if (!serverBundle) {
  problems.push('server/.dist/index.mjs is missing; run npm run build:server.');
} else {
  for (const marker of [authMarker, 'sop_media_session', 'refreshMediaSessionCookie']) {
    if (!serverBundle.includes(marker)) {
      problems.push(`server/.dist/index.mjs is missing "${marker}"; the media session cookie refresh is not in the server bundle.`);
    }
  }
}

if (notes.length) {
  console.warn('[verify-build] WARNING');
  for (const note of notes) console.warn(`  - ${note}`);
}
if (problems.length) {
  console.error('[verify-build] FAILED');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

const authState = authBundles.length ? `present in ${authBundles.length} bundle(s)` : 'absent';
console.log(`[verify-build] OK: dist has ${assetFiles.length} JS bundle(s), "${authMarker}" ${authState}; server bundle includes media-session cookie refresh.`);
