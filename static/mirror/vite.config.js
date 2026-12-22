import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The page around the two app frames. It runs src/ and the hook in the browser, so the few node: imports they make get
// stand-ins. `npm --prefix static run build:mirror` builds this first, then the two apps into dist/issue-panel and dist/dashboard.
const here = path.dirname(fileURLToPath(import.meta.url));
const at = (p) => path.resolve(here, p);
export default defineConfig({
  root: here,
  base: './',
  plugins: [react()],
  define: { __SHIM__: JSON.stringify('mirror'), 'process.argv': '[]' },
  resolve: { alias: { '@forge/bridge': at('../shared/mirror-bridge.js'), 'node:crypto': at('src/node/crypto.js'), 'node:fs': at('src/node/hook-io.js'), 'node:url': at('src/node/hook-io.js') } },
  build: { outDir: at('dist'), emptyOutDir: true, sourcemap: false },
});
