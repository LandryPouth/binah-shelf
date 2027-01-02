import { randomBytes } from 'node:crypto';
import { defineConfig } from 'vitest/config';
import { e2eGroups, testDatabaseUrl } from './test/test-database-url.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/worker-database.ts'],
    env: {
      // Test-only signing secret (never a real one); the API refuses to start without JWT_SECRET.
      JWT_SECRET: 'test-only-secret-of-at-least-thirty-two-bytes!!',
      DATABASE_URL: testDatabaseUrl(),
      // Tests name their client as the web server does: x-binah-client-ip with this proof.
      EDGE_PROXY_SECRET: 'test-only-edge-proof',
      // A random handover-code key per run (story 09-01): production-mode tests boot the API, which
      // refuses to start without one; never a literal key in the source.
      HANDOVER_CODE_SECRET: randomBytes(32).toString('hex'),
      // The rates of « Frais de service » (story 08-03), never those of apps/api/.env: 10 % + 3 %, on the reader.
      COMMISSION_RATE_BPS: '1000',
      PROVIDER_FEE_BPS: '300',
      // The suite signs in many times from one address within a minute.
      LOGIN_IP_LIMIT: '1000',
      // The suite places many orders from one address (the per-reader cap of pending orders still applies).
      ORDER_IP_LIMIT: '1000',
      // The suite writes carts, places orders and creates listings from few accounts in a minute
      // (story 14-03); per-account-limits.e2e-spec.ts runs the real limits.
      CART_ACCOUNT_LIMIT: '1000',
      ORDER_ACCOUNT_LIMIT_MINUTE: '1000',
      ORDER_ACCOUNT_LIMIT_HOUR: '1000',
      LISTING_ACCOUNT_LIMIT: '1000',
      REQUEST_ACCOUNT_LIMIT: '1000',
      REQUEST_REPORT_ACCOUNT_LIMIT: '1000',
      REQUEST_SUPPORT_ACCOUNT_LIMIT: '1000',
      COVER_ACCOUNT_LIMIT: '1000',
      COVER_STATE_ACCOUNT_LIMIT: '1000',
      HANDOVER_ACCOUNT_LIMIT: '1000',
      HANDOVER_RENEW_ACCOUNT_LIMIT: '1000',
      DRAFT_SAVE_ACCOUNT_LIMIT: '1000',
      TASTES_ACCOUNT_LIMIT: '1000',
      VIEW_ACCOUNT_LIMIT: '1000',
      ISBN_LOOKUP_ACCOUNT_LIMIT: '1000',
      ISBN_PREFIX_ACCOUNT_LIMIT: '1000',
      FACTS_REPORT_ACCOUNT_LIMIT: '1000',
      REPORT_ACCOUNT_LIMIT: '1000',
      DISPUTE_ACCOUNT_LIMIT: '1000',
      RATING_ACCOUNT_LIMIT: '1000',
      PAYMENT_ACCOUNT_LIMIT: '1000',
      PAYOUT_NUMBER_ACCOUNT_LIMIT: '1000',
      PAYMENT_NUMBER_LIMIT: '1000',
      // The suite asks and types many phone codes from one address (per-account limits still apply).
      PHONE_CODE_IP_LIMIT_ISSUE: '1000',
      PHONE_CODE_IP_LIMIT_CHECK: '1000',
      PHONE_CODE_IP_LIMIT_CALLBACK: '1000',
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
      // The money going out as its defaults say (story 08-14), whatever apps/api/.env holds.
      MONEY_OUT: '',
      MONEY_OUT_DAILY_MAX_XAF: '',
      // The comparison's fee limit at its default (story 08-09), whatever apps/api/.env holds.
      RECONCILIATION_FEE_MAX_BPS: '',
      PAYOUT_BATCH_ENABLED: '',
      REFUND_TO_ORANGE: '',
      MMGATE_V1_USER: '',
      MMGATE_V1_PASSWORD: '',
      // No Google or Facebook keys from apps/api/.env: tests that need a provider configure a fake one.
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      FACEBOOK_APP_ID: '',
      FACEBOOK_APP_SECRET: '',
      // Never a real WhatsApp message from a test, even with Meta's variables in apps/api/.env: the dev sender, or a fake.
      WHATSAPP_ACCESS_TOKEN: '',
      WHATSAPP_PHONE_NUMBER_ID: '',
      WHATSAPP_TEMPLATE_NAME: '',
      // Nor a real message template (story 11-01): the dev message sender, or a fake.
      WHATSAPP_TEMPLATE_REQUEST_ANSWERED: '',
      WHATSAPP_TEMPLATE_REQUEST_FOUND: '',
      WHATSAPP_TEMPLATE_SHELF_PRICE_DROP: '',
      WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK: '',
      WHATSAPP_TEMPLATE_ORDER_ACCEPTED: '',
      WHATSAPP_TEMPLATE_ORDER_READY: '',
      WHATSAPP_TEMPLATE_ORDER_HANDED_OVER: '',
      WHATSAPP_TEMPLATE_DISPUTE_OPENED: '',
      WHATSAPP_TEMPLATE_DISPUTE_ANSWERED: '',
      WHATSAPP_TEMPLATE_DISPUTE_DECIDED: '',
      WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING: '',
      WHATSAPP_TEMPLATE_PAYOUT_SENT: '',
      WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED: '',
      WHATSAPP_TEMPLATE_REFUND_SENT: '',
      // The webhook is off unless a test turns it on with its own test-only secret (story 03-06).
      WHATSAPP_APP_SECRET: '',
      WHATSAPP_VERIFY_TOKEN: '',
      // Test-only pepper for the phone codes' hashes (never a real one).
      PHONE_CODE_PEPPER: 'test-only-phone-code-pepper-of-32-chars-or-more',
      // The platform's Cloudinary cloud, as the photo allow-list reads it (never a real account's name),
      // and test-only values for the rest (story 04-03): never the keys of apps/api/.env. Under
      // NODE_ENV=test the real asset store has no network; photo tests replace it with a fake.
      CLOUDINARY_CLOUD_NAME: 'binah-test',
      CLOUDINARY_API_KEY: 'test-only-key',
      CLOUDINARY_API_SECRET: 'test-only-cloudinary-secret',
      CLOUDINARY_LISTING_PRESET: 'binah_test_listings',
      // Never Open Library from a test, even with OPEN_LIBRARY_CONTACT in apps/api/.env (story 15-01): the
      // source has no network under NODE_ENV=test, and cover tests replace it with a fake.
      OPEN_LIBRARY_CONTACT: '',
      CLOUDINARY_FOLDER: 'binah-test',
    },
    // Groups of files at the same time, each on its own database and one file at a time inside a
    // group (test/worker-database.ts). E2E_GROUPS sets their number, 2 by default: many targeted
    // runs share the development machine. CI (ci.yml) and `ai-flow verify` (.coding-flow) ask for 3.
    // The `test` script runs search.e2e-spec.ts then works-speed.e2e-spec.ts after them, each alone:
    // their timings (the search's p95 in CI, the writes' 200 ms) need a quiet machine, and went over
    // beside a second group.
    maxWorkers: e2eGroups(),
    // Real database and scrypt hashing: 5 s is too short when two stories run their
    // suites at once (02-02 beside 06-01 on 29/11, load ~24). Assertions are unchanged.
    testTimeout: 20_000,
    // Hooks seed and clean the 20 000-book p95 corpus: 10 s ran out on a slow CI runner (05/12).
    hookTimeout: 60_000,
  },
});
