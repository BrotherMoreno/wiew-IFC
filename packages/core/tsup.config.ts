import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { index: 'src/index.ts', element: 'src/element.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    sourcemap: true,
    target: 'es2022',
    external: ['three', /^three\//],
  },
  {
    entry: { 'ifc.worker': 'src/worker/ifc.worker.ts' },
    format: ['esm'],
    platform: 'browser',
    target: 'es2022',
    sourcemap: true,
    minify: true,
    noExternal: ['web-ifc'],
    clean: false,
  },
]);
