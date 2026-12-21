import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
// mode "shim": dev-only build that swaps @forge/bridge for shared/shim-bridge.js (local harness) and sets __SHIM__ = true.
// Production: __SHIM__ is false, so no shim code or label reaches dist.
export const base = (here) => defineConfig(({ mode }) => ({
  root: here,
  base: './',
  plugins: [react()],
  define: { __SHIM__: JSON.stringify(mode === 'shim') },
  resolve: { alias: mode === 'shim' ? { '@forge/bridge': path.resolve(here, '../shared/shim-bridge.js') } : {} },
  server: { fs: { allow: [path.resolve(here, '../..')] } },
  build: { outDir: path.resolve(here, mode === 'shim' ? 'dist-shim' : 'dist'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 700 },
}));
