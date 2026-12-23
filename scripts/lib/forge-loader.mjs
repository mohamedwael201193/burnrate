// Resolves the two Forge platform packages to the offline stand-in, for this process only.
import { registerHooks } from 'node:module';

const FAKE = new URL('./fake-forge.mjs', import.meta.url).href;
registerHooks({
  resolve: (name, context, next) => (name === '@forge/api' || name === '@forge/kvs' ? { url: FAKE, shortCircuit: true } : next(name, context)),
});
