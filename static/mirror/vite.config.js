import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { factsPlugin } from '../shared/facts-plugin.js';

// The dashboard on the public site, opened by the landing page at #/app. Same source as in Jira, static/dashboard/src. It runs
// src/ and the hook in the browser, so the few node: imports they make get stand-ins.
// `npm --prefix static run build:web` writes dist/, and scripts/pages.mjs copies it next to the landing page as dash/.
const here = path.dirname(fileURLToPath(import.meta.url));
const at = (p) => path.resolve(here, p);
export default defineConfig({
  root: here,
  base: './',
  plugins: [react(), factsPlugin()],
  define: { __SHIM__: JSON.stringify('mirror'), 'process.argv': '[]', 'process.env.NODE_ENV': '"production"' },
  resolve: { alias: { '@forge/bridge': at('../shared/mirror-bridge.js'), 'node:crypto': at('src/node/crypto.js'), 'node:fs': at('src/node/hook-io.js'), 'node:url': at('src/node/hook-io.js') } },
  build: {
    outDir: at('dist'), emptyOutDir: true, sourcemap: false, cssCodeSplit: false, chunkSizeWarningLimit: 900,
    // Fixed names: the landing page is one hand-written file and has to know what to load.
    rollupOptions: { input: at('src/main.jsx'), output: { entryFileNames: 'app.js', chunkFileNames: '[name].js', assetFileNames: (a) => (a.names?.[0]?.endsWith('.css') ? 'app.css' : '[name][extname]') } },
  },
});
