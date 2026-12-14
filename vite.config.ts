import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// public/assets/landing holds ~200 MB of demo stills and clips. Vite copies publicDir verbatim into
// the bundle, so that media was shipped twice (dist + public) and pushed every release past 650 MB.
// The files stay in public/ for `npm run dev`; production serves them from SOP_LANDING_MEDIA_DIR
// (static handler in server/index.ts), so they never need to ship with the build.
function directoryBytes(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? directoryBytes(full) : fs.statSync(full).size;
  }
  return total;
}

function stripBundledLandingMedia(): Plugin {
  let outDir = path.join(__dirname, 'dist');
  return {
    name: 'sop-strip-bundled-landing-media',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const bundled = path.join(outDir, 'assets', 'landing');
      if (!fs.existsSync(bundled)) return;
      const megabytes = directoryBytes(bundled) / 1048576;
      fs.rmSync(bundled, { recursive: true, force: true });
      console.log(`[build] excluded ${megabytes.toFixed(1)} MB of landing media from dist; `
        + 'runtime serves it from SOP_LANDING_MEDIA_DIR (fallback: public/assets/landing).');
    },
  };
}

const includeComponentLibrary = process.env.SOP_SKIP_COMPONENT_LIBRARY !== 'true';

export default defineConfig({
  plugins: [react(), tailwindcss(), stripBundledLandingMedia()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: { host: '127.0.0.1' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      input: includeComponentLibrary
        ? { app: 'index.html', componentLibrary: 'component-library.html' }
        : { app: 'index.html' },
    },
  },
});
