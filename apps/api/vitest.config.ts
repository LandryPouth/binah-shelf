import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/test-database-url.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    env: { DATABASE_URL: testDatabaseUrl() },
  },
});
