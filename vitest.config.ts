import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __DEMO_ONLY__: 'false' },
  test: {
    include: ['shared/**/*.test.ts', 'discovery/**/*.test.ts', 'server/**/*.test.ts', 'probe/**/*.test.ts', 'web/**/*.test.{ts,tsx}'],
    environment: 'node',
    testTimeout: 20_000,
  },
});
