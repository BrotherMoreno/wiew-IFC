import { defineConfig } from 'vite';

// En GitHub Pages el sitio vive en /<repo>/; el workflow define VITE_BASE.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  worker: { format: 'es' },
});
