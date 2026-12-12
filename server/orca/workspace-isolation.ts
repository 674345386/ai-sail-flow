import fs from 'node:fs/promises';
import path from 'node:path';
import { experimentWorkspace } from '../experiment-runtime';
import type { OrcaCodeFile } from '../../shared/orca';

const IGNORED_DIRS = new Set(['runs', 'node_modules', '.git', '.next', 'dist', 'build', '.cache', '__pycache__', '.codex-home']);
const TEXT_EXT_TO_LANG: Record<string, string> = {
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.jsx': 'jsx',
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.json': 'json',
  '.py': 'python',
  '.md': 'markdown',
  '.svg': 'xml',
  '.sh': 'bash',
  '.yml': 'yaml',
  '.yaml': 'yaml',
};

export interface IsolatedRunWorkspace {
  mainDir: string;
  runDir: string;
  relativeRunPath: string;
}

function assertSafeId(value: string, label: string) {
  if (!/^[\w-]{1,100}$/.test(value)) {
    throw new Error(`${label} 格式无效。`);
  }
}

export function runWorkspaceDir(projectId: string, runId: string): string {
  assertSafeId(runId, 'runId');
  return path.join(experimentWorkspace(projectId), 'runs', runId);
}

async function copyWorkspaceSnapshot(src: string, dest: string, depth = 0): Promise<void> {
  if (depth > 5) return;
  let entries;
  try {
    entries = await fs.readdir(src, { withFileTypes: true });
  } catch {
    return;
  }
  await fs.mkdir(dest, { recursive: true, mode: 0o700 });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyWorkspaceSnapshot(from, to, depth + 1);
    } else if (entry.isFile()) {
      const stat = await fs.stat(from).catch(() => null);
      if (!stat || stat.size > 5 * 1024 * 1024) continue;
      await fs.copyFile(from, to);
    }
  }
}

/**
 * Allocates an isolated workspace directory per Orca Run (`agent-workspace/<id>/runs/<runId>`)
 * so parallel models/harnesses never overwrite each other's files.
 */
export async function prepareIsolatedRunWorkspace(projectId: string, runId: string): Promise<IsolatedRunWorkspace> {
  assertSafeId(runId, 'runId');
  const mainDir = experimentWorkspace(projectId);
  const runDir = runWorkspaceDir(projectId, runId);
  await fs.mkdir(mainDir, { recursive: true, mode: 0o700 });
  await fs.mkdir(runDir, { recursive: true, mode: 0o700 });
  await copyWorkspaceSnapshot(mainDir, runDir);
  return {
    mainDir,
    runDir,
    relativeRunPath: path.join('runs', runId),
  };
}

export async function writeRunFiles(
  projectId: string,
  runId: string,
  files: OrcaCodeFile[],
  entryHtml?: { path: string; html: string },
): Promise<IsolatedRunWorkspace> {
  const isolated = await prepareIsolatedRunWorkspace(projectId, runId);
  const toWrite: { rel: string; content: string }[] = [];
  for (const file of files) {
    const cleanRel = file.path.replace(/^\/+/, '').replace(/\\/g, '/');
    if (!cleanRel || cleanRel.includes('..')) continue;
    toWrite.push({ rel: cleanRel, content: file.content });
  }
  if (entryHtml?.html && !toWrite.some(item => item.rel === entryHtml.path)) {
    const cleanRel = entryHtml.path.replace(/^\/+/, '').replace(/\\/g, '/');
    if (cleanRel && !cleanRel.includes('..')) {
      toWrite.push({ rel: cleanRel, content: entryHtml.html });
    }
  }
  for (const item of toWrite) {
    const target = path.resolve(isolated.runDir, item.rel);
    const relCheck = path.relative(isolated.runDir, target);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) continue;
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await fs.writeFile(target, item.content, { encoding: 'utf8', mode: 0o600 });
  }
  return isolated;
}

export async function listRunWorkspaceFiles(projectId: string, runId: string, maxFiles = 30): Promise<OrcaCodeFile[]> {
  const runDir = runWorkspaceDir(projectId, runId);
  const results: OrcaCodeFile[] = [];

  async function walk(dir: string, depth: number) {
    if (depth > 4 || results.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) return;
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const language = TEXT_EXT_TO_LANG[ext];
        if (!language) continue;
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size === 0 || stat.size > 180_000) continue;
        const content = await fs.readFile(full, 'utf8').catch(() => '');
        if (!content) continue;
        results.push({
          path: path.relative(runDir, full).replace(/\\/g, '/'),
          language,
          content,
        });
      }
    }
  }

  await walk(runDir, 0);
  return results;
}

/**
 * Merges the winning isolated run's files back into the creative's main workspace.
 */
export async function adoptRunWorkspace(projectId: string, runId: string): Promise<{ copiedFiles: string[] }> {
  assertSafeId(runId, 'runId');
  const mainDir = experimentWorkspace(projectId);
  const runDir = runWorkspaceDir(projectId, runId);
  const copiedFiles: string[] = [];

  async function sync(src: string, dest: string, depth: number) {
    if (depth > 5) return;
    let entries;
    try {
      entries = await fs.readdir(src, { withFileTypes: true });
    } catch {
      return;
    }
    await fs.mkdir(dest, { recursive: true, mode: 0o700 });
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const from = path.join(src, entry.name);
      const to = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        await sync(from, to, depth + 1);
      } else if (entry.isFile()) {
        await fs.copyFile(from, to);
        copiedFiles.push(path.relative(mainDir, to).replace(/\\/g, '/'));
      }
    }
  }

  await sync(runDir, mainDir, 0);
  return { copiedFiles };
}
