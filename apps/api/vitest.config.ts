import { defineConfig } from 'vitest/config';

// Unit tests never reach a database: the URL points at a closed port, so a unit test
// that queries by mistake fails instead of writing into the development database.
// Integration tests (vitest.config.e2e.ts) get the real `<db>_test` URL.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    env: { DATABASE_URL: 'postgresql://unit-tests:never@127.0.0.1:1/no_database' },
  },
});
