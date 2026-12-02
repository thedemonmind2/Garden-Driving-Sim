import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  preview: {
    allowedHosts: true
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 2500
  }
});
