// Copia el WASM de web-ifc junto al worker para poder autoalojarlo.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('web-ifc'));
mkdirSync('dist', { recursive: true });
copyFileSync(join(pkgDir, 'web-ifc.wasm'), 'dist/web-ifc.wasm');
console.log('[view-ifc] web-ifc.wasm copiado a dist/');
