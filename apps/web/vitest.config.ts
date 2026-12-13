import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // A browser-like page for component tests.
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // `pnpm coverage`: every source file counts, tested or not, except the
    // tests' own helpers.
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', 'src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
      reporter: ['text', 'text-summary'],
    },
    // Dates show in the user's time zone; tests pin one so results don't depend on the machine.
    // The Google button is off unless a test turns it on: a developer's own
    // apps/web/.env (which Vite loads) must not change test results.
    env: { TZ: 'Asia/Kolkata', VITE_GOOGLE_CLIENT_ID: '' },
  },
});
