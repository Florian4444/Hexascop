import { defineConfig } from 'vite';

// base relative : déployable tel quel sur GitHub Pages (sous-dossier) ou Netlify.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
