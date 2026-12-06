import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // localStorage, location et history pour les modules d'état et d'adresse.
    environment: 'happy-dom',
  },
});
