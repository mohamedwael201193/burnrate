import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
// Two extra modes swap @forge/bridge for a stand-in and name themselves in __SHIM__. Everything else is the same source.
//   shim    -> dist-shim, for the local harness (scripts/local-harness.mjs)
//   mirror  -> mirror/dist/<app>, framed by the public demo mirror (static/mirror)
// Production: __SHIM__ is false, so no stand-in code or label reaches dist.
const MODES = {
  shim: { name: 'harness', bridge: '../shared/shim-bridge.js', out: () => 'dist-shim' },
  mirror: { name: 'mirror', bridge: '../shared/mirror-bridge.js', out: (here) => `../mirror/dist/${path.basename(here)}` },
};
export const base = (here) => defineConfig(({ mode }) => {
  const m = MODES[mode];
  return {
    root: here,
    base: './',
    publicDir: path.resolve(here, '../shared/public'), // icon.svg, named in manifest.yml
    plugins: [react()],
    define: { __SHIM__: JSON.stringify(m ? m.name : false) },
    resolve: { alias: m ? { '@forge/bridge': path.resolve(here, m.bridge) } : {} },
    server: { fs: { allow: [path.resolve(here, '../..')] } },
    build: { outDir: path.resolve(here, m ? m.out(here) : 'dist'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 700 },
  };
});
