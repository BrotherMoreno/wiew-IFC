import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
mkdirSync('public', { recursive: true });
copyFileSync(join(dirname(require.resolve('web-ifc')), 'web-ifc.wasm'), 'public/web-ifc.wasm');
