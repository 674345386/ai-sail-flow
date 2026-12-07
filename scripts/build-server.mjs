import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'server', '.dist');

fs.mkdirSync(outDir, { recursive: true });

const shared = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
};

const started = Date.now();
await Promise.all([
  build({
    ...shared,
    entryPoints: [path.join(root, 'server', 'index.ts')],
    outfile: path.join(outDir, 'index.mjs'),
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, 'server', 'creative-agent-mcp.ts')],
    outfile: path.join(outDir, 'creative-agent-mcp.mjs'),
  }),
]);

const indexSize = fs.statSync(path.join(outDir, 'index.mjs')).size;
const mcpSize = fs.statSync(path.join(outDir, 'creative-agent-mcp.mjs')).size;
console.log(`Built server bundles in ${Date.now() - started}ms: index.mjs (${(indexSize / 1024).toFixed(1)} KB), creative-agent-mcp.mjs (${(mcpSize / 1024).toFixed(1)} KB)`);
