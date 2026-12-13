import { defineConfig } from 'vitest/config';

// The bundle-size check (bundle/bundle.test.ts): a real production build, in
// Node rather than the jsdom page the component tests use. `pnpm test` runs it
// after the component tests.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['bundle/**/*.test.ts'],
  },
});
