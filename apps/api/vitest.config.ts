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
      // Never DeepL from a test, even with DEEPL_API_KEY in apps/api/.env (story 12-04): the deterministic fake;
      // a test of « no provider » clears TRANSLATION_PROVIDER itself.
      DEEPL_API_KEY: '',
      TRANSLATION_PROVIDER: 'fake',
      // Never a real email from a test, even with a key in apps/api/.env: the dev sink, or a fake.
      RESEND_API_KEY: '',
      // Never a report to Sentry from a test, even with a DSN in apps/api/.env (story 14-01).
      SENTRY_DSN: '',
      // Never MMGate from a test, even with MMGATE_API_TOKEN in apps/api/.env (story 08-01): the simulated provider.
      PAYMENT_PROVIDER: 'simulated',
      MMGATE_API_TOKEN: '',
      // No Google or Facebook keys from apps/api/.env: tests that need a provider configure a fake one.
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      FACEBOOK_APP_ID: '',
      FACEBOOK_APP_SECRET: '',
      // Never a real WhatsApp message from a test, even with Meta's variables in apps/api/.env: the dev sender, or a fake.
      WHATSAPP_ACCESS_TOKEN: '',
      WHATSAPP_PHONE_NUMBER_ID: '',
      WHATSAPP_TEMPLATE_NAME: '',
      // Test-only pepper for the phone codes' hashes (never a real one).
      PHONE_CODE_PEPPER: 'test-only-phone-code-pepper-of-32-chars-or-more',
      // Never Cloudinary from a test, even with its variables in apps/api/.env (story 04-03).
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      CLOUDINARY_LISTING_PRESET: '',
      // Never Open Library from a test, even with OPEN_LIBRARY_CONTACT in apps/api/.env (story 15-01): the
      // source has no network under NODE_ENV=test, and cover tests replace it with a fake.
      OPEN_LIBRARY_CONTACT: '',
      CLOUDINARY_FOLDER: '',
    },
  },
});
