import { execFileSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const output = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../../public/ai-infra-component-preview.html', import.meta.url));
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

const result = await build({
  entryPoints: ['preview.jsx'],
  outfile: 'preview-bundle.js',
  bundle: true,
  write: false,
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  platform: 'browser',
  target: ['chrome110', 'safari16.4'],
  define: { 'process.env.NODE_ENV': '"production"' },
  metafile: true,
  legalComments: 'eof',
});

const css = execFileSync('./node_modules/.bin/tailwindcss', ['-i', 'preview.css', '--minify'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
}).trimEnd();
const script = result.outputFiles[0].text.replace(/^[ \t]+$/gm, '');

const packageRoots = new Set();
for (const input of Object.keys(Object.values(result.metafile.outputs)[0].inputs)) {
  let directory = dirname(input);
  while (directory.includes('node_modules')) {
    const parent = dirname(directory);
    if (parent.endsWith('node_modules') || dirname(parent).endsWith('node_modules') && parent.split('/').at(-1).startsWith('@')) {
      packageRoots.add(directory);
      break;
    }
    directory = parent;
  }
}

const licenses = new Map();
for (const directory of [...packageRoots].sort()) {
  const { name, version, license } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  const filename = (await readdir(directory)).find(entry => /^(LICENSE|LICENCE|COPYING|NOTICE)(?:\.[^.]+)?$/i.test(entry));
  const text = filename ? (await readFile(join(directory, filename), 'utf8')).trim() : String(license || '');
  licenses.set(text, [...(licenses.get(text) || []), `${name} ${version}`]);
}
const notices = [...licenses]
  .map(([text, names]) => `${names.join(', ')}\n${text}`)
  .join('\n\n')
  .split(/\r?\n/)
  .map(line => line.trimEnd())
  .join('\n');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>2 天极限入门 AI Infra · 组件方案对照</title>
  <meta name="description" content="同一份 AI Infra 学习计划的 Vercel shadcn 与 Ant Design X 组件方案。">
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <noscript>开启 JavaScript 即可切换组件方案、查看推理链路并勾选任务。</noscript>
  <script>${script.replace(/<\/script/gi, '<\\/script')}</script>
  <!-- Bundled third-party licenses
${notices.replaceAll('-->', '--&gt;')}
  -->
</body>
</html>
`;

await writeFile(output, html);
console.log(`${output} (${Math.round(Buffer.byteLength(html) / 1024)} KiB)`);
