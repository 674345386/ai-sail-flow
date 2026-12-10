import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compiled = path.join(root, 'server', '.dist', 'index.mjs');
const args = process.argv.slice(2);

function latestSourceMtime(dir) {
  let latest = 0;
  if (!fs.existsSync(dir)) return latest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.dist' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      latest = Math.max(latest, latestSourceMtime(full));
    } else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name)) {
      latest = Math.max(latest, fs.statSync(full).mtimeMs);
    }
  }
  return latest;
}

function compiledIsFresh() {
  if (!fs.existsSync(compiled)) return false;
  try {
    const compiledMtime = fs.statSync(compiled).mtimeMs;
    const sourceMtime = Math.max(
      latestSourceMtime(path.join(root, 'server')),
      latestSourceMtime(path.join(root, 'shared')),
    );
    return compiledMtime >= sourceMtime;
  } catch {
    return true;
  }
}

if (compiledIsFresh()) {
  await import(pathToFileURL(compiled).href);
} else {
  if (fs.existsSync(compiled)) {
    console.warn('[start-server] server/.dist/index.mjs is older than server/shared sources; running via tsx (run "npm run build:server" to refresh).');
  }
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'server', 'index.ts'), ...args], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });
}
