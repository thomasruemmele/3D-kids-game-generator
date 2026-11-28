import { defineConfig } from 'vite';

// base './' damit das gebaute Spiel unter /spiel/<projekt>/vN/ funktioniert
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
});
