import fs from 'node:fs';
import path from 'node:path';
import { isIntelligentUIEngine, type IntelligentUIConfig, type IntelligentUIEngine } from '../shared/agent-presentation';

// Site-wide, deliberately outside account workspaces and the invitation store.
const filename = 'intelligent-ui.json';

export function readIntelligentUIConfig(dataDir: string): IntelligentUIConfig {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, filename), 'utf8'));
    if (isIntelligentUIEngine(saved?.engine)) {
      return { engine: saved.engine, updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : null };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  return { engine: 'openui', updatedAt: null };
}

export function saveIntelligentUIConfig(dataDir: string, engine: IntelligentUIEngine): IntelligentUIConfig {
  const config = { engine, updatedAt: new Date().toISOString() };
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, filename);
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(config), { mode: 0o600 });
  fs.renameSync(temp, file);
  return config;
}
