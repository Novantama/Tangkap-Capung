import { defineConfig } from 'vite';

export function manualChunks(id: string): string | undefined {
  const norm = id.replace(/\\/g, '/');
  if (!norm.includes('node_modules')) return undefined;
  if (norm.includes('node_modules/three/')) return 'three-core';
  if (norm.includes('node_modules/n8ao/')) return 'postfx-n8ao';
  if (norm.includes('node_modules/postprocessing/')) return 'postfx-core';
  return 'vendor';
}

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
});
