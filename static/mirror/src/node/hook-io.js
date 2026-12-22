// hooks/burnrate-hook.mjs imports these two for its command-line entry, which never runs in a page.
export const realpathSync = (p) => p;
export const fileURLToPath = (u) => String(u);
