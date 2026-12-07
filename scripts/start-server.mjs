import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compiled = path.join(root, 'server', '.dist', 'index.mjs');
const args = process.argv.slice(2);

if (fs.existsSync(compiled)) {
  await import(pathToFileURL(compiled).href);
} else {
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
