// Site statique : la carte (page d'accueil) et une page HTML par commune et par département.
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Adresse du site : GitHub Pages du dépôt par défaut. Le workflow de publication fournit SITE_URL et BASE_PATH
// (nom de domaine sur Cloudflare : variable du dépôt DOMAINE, voir le README).
const site = process.env.SITE_URL || 'https://florian4444.github.io';
const base = process.env.BASE_PATH || '/Hexascop/';

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never' },
  // Le sitemap est découpé automatiquement au-delà de 45 000 adresses.
  integrations: [sitemap()],
  vite: { build: { target: 'es2022', chunkSizeWarningLimit: 1500 } },
});
