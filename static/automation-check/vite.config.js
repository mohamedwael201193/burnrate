import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { base } from '../shared/vite.base.js';
export default base(path.dirname(fileURLToPath(import.meta.url)));
