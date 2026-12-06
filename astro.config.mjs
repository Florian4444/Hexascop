// Site statique : la carte (page d'accueil) et une page HTML par commune et par département.
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://florian4444.github.io',
  base: '/Hexascop/',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never' },
  // Le sitemap est découpé automatiquement au-delà de 45 000 adresses.
  integrations: [sitemap()],
  vite: { build: { target: 'es2022', chunkSizeWarningLimit: 1500 } },
});
