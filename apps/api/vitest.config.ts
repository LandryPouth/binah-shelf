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
    env: {
      // Test-only signing secret (never a real one); the API refuses to start without JWT_SECRET.
      JWT_SECRET: 'test-only-secret-of-at-least-thirty-two-bytes!!',
      DATABASE_URL: 'postgresql://unit-tests:never@127.0.0.1:1/no_database',
      // Never a real email from a test, even with a key in apps/api/.env: the dev sink, or a fake.
      RESEND_API_KEY: '',
      // No Google or Facebook keys from apps/api/.env: tests that need a provider configure a fake one.
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      FACEBOOK_APP_ID: '',
      FACEBOOK_APP_SECRET: '',
    },
  },
});
