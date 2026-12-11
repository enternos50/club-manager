import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/engine/test/**/*.test.ts'],
    exclude: ['packages/engine/test/long/**', '**/node_modules/**'],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
