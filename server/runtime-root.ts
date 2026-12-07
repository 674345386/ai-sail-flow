import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Resolve the repository root from either `server/*.ts` or pre-compiled
 * `server/.dist/*.mjs` bundles.
 */
export function resolveProjectRoot(metaUrl: string): string {
  let dir = path.dirname(fileURLToPath(metaUrl));
  for (let depth = 0; depth < 4; depth++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}
