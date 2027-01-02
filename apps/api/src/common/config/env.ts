/*
 * Every environment variable the API reads, in one list (story 13-01). The start-up check
 * (`startup-check.ts`) refuses a production start naming each required variable that is missing
 * or malformed; `env-list.spec.ts` fails when the code reads a variable that is not listed here,
 * and when `apps/api/.env.example`, `render.yaml` or `docs/deployment.md` disagree with the list.
 *
 * The modules that read a variable keep their own checks (`checkedBy`): this list only adds the
 * one place where a deploy learns, at once, everything it lacks.
 */

import { connectionHost, MALFORMED_PRODUCTION_DB_HOST, productionDatabaseHost, sameDatabaseEndpoint } from './database-host.js';

/** Who sets a variable: the operator (`.env`, Render's settings), the platform itself, or a test or tool. */
export type SetBy = 'operator' | 'platform' | 'tooling';

export interface EnvVariable {
  name: string;
  setBy: SetBy;
  /** A production start (NODE_ENV neither development nor test) refuses to go on without it. */
  requiredInProduction: boolean;
  /** Its value is never written in a committed file, a log or a message. */
  secret: boolean;
  /** What stands in when it is unset in development, in words. */
  developmentDefault?: string;
  /** What it does, in one line. */
  description: string;
  /** The module that reads and checks it further. */
  checkedBy?: string;
  /** Why a present value is refused in production, or null when it is fine. Never echoes the value. */
  malformed?: (value: string) => string | null;
}

const isUrl = (protocols: string[]) => (value: string) => {
  try {
    return protocols.includes(new URL(value).protocol) ? null : `must be a ${protocols.join(' or ')} URL`;
  } catch {
    return 'is not a URL';
  }
};
const atLeast = (length: number) => (value: string) => (value.length >= length ? null : `must be at least ${length} characters long`);
const base64Bytes = (bytes: number) => (value: string) =>
  Buffer.from(value, 'base64').length === bytes ? null : `must be ${bytes} bytes in base64 (openssl rand -base64 ${bytes})`;
const origins = (value: string) => {
  const list = value.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!list.length) return 'must name at least one origin';
  // Production and the preview are public: cookies and CORS over https only (story 13-02).
  return list.map(isUrl(['https:'])).find(Boolean) ?? null;
};

const operator = (variable: Omit<EnvVariable, 'setBy'>): EnvVariable => ({ setBy: 'operator', ...variable });
const limit = (name: string, description: string, checkedBy: string): EnvVariable => ({
  name,
  setBy: 'tooling',
  requiredInProduction: false,
  secret: false,
  description: `${description} Honoured in development and tests only (the e2e suite raises it).`,
  developmentDefault: 'the built-in limit',
  checkedBy,
});

const PER_ACCOUNT = 'common/throttler/per-user-limits.ts';
const PER_ACCOUNT_LIMITS = [
  'CART_ACCOUNT_LIMIT',
  'ORDER_ACCOUNT_LIMIT_MINUTE',
  'ORDER_ACCOUNT_LIMIT_HOUR',
  'LISTING_ACCOUNT_LIMIT',
  'REQUEST_ACCOUNT_LIMIT',
  'REQUEST_REPORT_ACCOUNT_LIMIT',
  'REQUEST_SUPPORT_ACCOUNT_LIMIT',
  'IDEA_ACCOUNT_LIMIT',
  'REPORT_ACCOUNT_LIMIT',
  'COVER_ACCOUNT_LIMIT',
  'COVER_STATE_ACCOUNT_LIMIT',
  'SECOND_FACTOR_SETUP_ACCOUNT_LIMIT',
  'HANDOVER_ACCOUNT_LIMIT',
  'HANDOVER_RENEW_ACCOUNT_LIMIT',
  'DRAFT_SAVE_ACCOUNT_LIMIT',
  'TASTES_ACCOUNT_LIMIT',
  'VIEW_ACCOUNT_LIMIT',
  'ISBN_LOOKUP_ACCOUNT_LIMIT',
  'ISBN_PREFIX_ACCOUNT_LIMIT',
  'FACTS_REPORT_ACCOUNT_LIMIT',
  'DISPUTE_ACCOUNT_LIMIT',
  'PAYMENT_ACCOUNT_LIMIT',
  'PAYOUT_NUMBER_ACCOUNT_LIMIT',
  'PAYOUT_CANCEL_ACCOUNT_LIMIT',
  'PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT',
  'RATING_ACCOUNT_LIMIT',
];

const WHATSAPP_TEMPLATES = [
  'WHATSAPP_TEMPLATE_REQUEST_ANSWERED',
  'WHATSAPP_TEMPLATE_REQUEST_FOUND',
  'WHATSAPP_TEMPLATE_SHELF_PRICE_DROP',
  'WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK',
  'WHATSAPP_TEMPLATE_ORDER_ACCEPTED',
  'WHATSAPP_TEMPLATE_ORDER_READY',
  'WHATSAPP_TEMPLATE_ORDER_HANDED_OVER',
  'WHATSAPP_TEMPLATE_DISPUTE_OPENED',
  'WHATSAPP_TEMPLATE_DISPUTE_ANSWERED',
  'WHATSAPP_TEMPLATE_DISPUTE_DECIDED',
  'WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING',
  'WHATSAPP_TEMPLATE_PAYOUT_SENT',
  'WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED',
  'WHATSAPP_TEMPLATE_REFUND_SENT',
];

export const API_ENV: readonly EnvVariable[] = [
  // Running
  operator({
    name: 'NODE_ENV',
    requiredInProduction: true,
    secret: false,
    description: 'development, test or production. Unset counts as production everywhere in the API.',
    developmentDefault: 'development (apps/api/.env)',
    malformed: (value) => (['production', 'development', 'test'].includes(value) ? null : 'must be production, development or test'),
  }),
  { name: 'PORT', setBy: 'platform', requiredInProduction: false, secret: false, description: 'The port the API listens on (Render sets it).', developmentDefault: '8000', checkedBy: 'main.ts' },
  operator({
    name: 'DATABASE_URL',
    requiredInProduction: true,
    secret: true,
    description: "PostgreSQL connection string. On Neon, the direct one (host without -pooler): the migrations run through it and need a session lock the pooler drops.",
    developmentDefault: 'none: copy apps/api/.env.example (local compose base, port 5433)',
    checkedBy: 'prisma/prisma.service.ts',
    malformed: isUrl(['postgresql:', 'postgres:']),
  }),
  operator({
    name: 'FRONTEND_URL',
    requiredInProduction: true,
    secret: false,
    description: 'Every origin of the web site, comma-separated (CORS, CSRF); the first is the one emailed links point to.',
    developmentDefault: 'http://localhost:3000',
    checkedBy: 'identity/identity.config.ts',
    malformed: origins,
  }),
  operator({ name: 'TRUST_PROXY_HOPS', requiredInProduction: false, secret: false, description: 'Proxies of the API platform appending X-Forwarded-For (Render: 1), for direct calls.', developmentDefault: '0 (the socket address)', checkedBy: 'common/client-ip.ts' }),
  operator({ name: 'LOG_FORMAT', requiredInProduction: false, secret: false, description: 'pretty or json logs.', developmentDefault: 'pretty in development, json elsewhere', checkedBy: 'common/logging/pretty-format.ts' }),
  { name: 'NO_COLOR', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Turns colours off in pretty logs (the convention of no-color.org).', checkedBy: 'common/logging/pretty-format.ts' },
  { name: 'RENDER_GIT_COMMIT', setBy: 'platform', requiredInProduction: false, secret: false, description: "The deployed commit (Render sets it): Sentry's release.", checkedBy: 'common/reporting/sentry-options.ts' },
  { name: 'OPENAPI_OUT', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Where `generate:openapi` writes openapi.json.', developmentDefault: 'packages/openapi-client/openapi.json', checkedBy: 'openapi/export.ts' },

  // Accounts and sessions
  operator({
    name: 'JWT_SECRET',
    requiredInProduction: true,
    secret: true,
    description: 'HS256 secret of the access tokens, 32 bytes or more (openssl rand -base64 48). Rotating it voids the access tokens in flight (refreshed at once) and social sign-ins under way.',
    developmentDefault: 'none: required everywhere',
    checkedBy: 'identity/identity.config.ts',
    malformed: (value) => (Buffer.byteLength(value) >= 32 ? null : 'must be at least 32 bytes long'),
  }),
  operator({
    name: 'EDGE_PROXY_SECRET',
    requiredInProduction: true,
    secret: true,
    description: 'Shared with the web server: proves the visitor address it names (per-visitor limits). Same value in the web.',
    developmentDefault: 'unset: every visitor through the site shares one limit',
    checkedBy: 'common/client-ip.ts',
    malformed: atLeast(32),
  }),
  operator({
    name: 'SECOND_FACTOR_KEY',
    requiredInProduction: true,
    secret: true,
    description: "AES-256-GCM key of the admins' second-factor secrets, 32 bytes in base64. Losing it means resetting every admin.",
    developmentDefault: 'a fixed test key',
    checkedBy: 'identity/second-factor/second-factor-secrets.ts',
    malformed: base64Bytes(32),
  }),
  operator({ name: 'GOOGLE_CLIENT_ID', requiredInProduction: false, secret: false, description: 'Google sign-in; with GOOGLE_CLIENT_SECRET, or neither (no button).', checkedBy: 'identity/social/social.config.ts' }),
  operator({ name: 'GOOGLE_CLIENT_SECRET', requiredInProduction: false, secret: true, description: 'Google sign-in secret.', checkedBy: 'identity/social/social.config.ts' }),
  operator({ name: 'FACEBOOK_APP_ID', requiredInProduction: false, secret: false, description: 'Facebook sign-in; with FACEBOOK_APP_SECRET, or neither (no button).', checkedBy: 'identity/social/social.config.ts' }),
  operator({ name: 'FACEBOOK_APP_SECRET', requiredInProduction: false, secret: true, description: 'Facebook sign-in secret.', checkedBy: 'identity/social/social.config.ts' }),
  operator({ name: 'THROTTLE_LIMIT', requiredInProduction: false, secret: false, description: 'Requests per minute and client on /v1.', developmentDefault: '120', checkedBy: 'common/throttler/throttler-options.ts' }),
  operator({ name: 'LOGIN_IP_LIMIT', requiredInProduction: false, secret: false, description: 'Sign-ins per minute and address.', developmentDefault: '30', checkedBy: 'common/throttler/throttler-options.ts' }),
  operator({ name: 'ORDER_IP_LIMIT', requiredInProduction: false, secret: false, description: 'Orders per minute and address.', developmentDefault: 'the built-in limit', checkedBy: 'orders/orders.controller.ts' }),

  // Emails
  operator({ name: 'RESEND_API_KEY', requiredInProduction: true, secret: true, description: 'Resend key of the account emails.', developmentDefault: 'links printed in the API terminal', checkedBy: 'common/mail/mail.module.ts' }),
  operator({ name: 'EMAIL_FROM', requiredInProduction: true, secret: false, description: 'Sender of the emails, on a domain verified at Resend.', developmentDefault: 'Binah Shelf <onboarding@resend.dev>', checkedBy: 'common/mail/mail.module.ts' }),

  // WhatsApp (Meta Cloud API)
  operator({ name: 'WHATSAPP_ACCESS_TOKEN', requiredInProduction: true, secret: true, description: 'Permanent token of a Meta system user.', developmentDefault: 'codes and messages printed in the API terminal', checkedBy: 'common/phone-messages/phone-messages.module.ts' }),
  operator({ name: 'WHATSAPP_PHONE_NUMBER_ID', requiredInProduction: true, secret: false, description: 'The WhatsApp Business number id.', checkedBy: 'common/phone-messages/phone-messages.module.ts' }),
  operator({ name: 'WHATSAPP_TEMPLATE_NAME', requiredInProduction: true, secret: false, description: 'Approved authentication template of the phone codes.', checkedBy: 'common/phone-messages/phone-messages.module.ts' }),
  ...WHATSAPP_TEMPLATES.map((name) =>
    operator({ name, requiredInProduction: false, secret: false, description: 'Approved Meta template of a WhatsApp message: all fourteen or none.', developmentDefault: 'messages printed in the API terminal', checkedBy: 'common/phone-messages/meta-constants.ts' }),
  ),
  operator({ name: 'WHATSAPP_APP_SECRET', requiredInProduction: true, secret: true, description: 'Meta app secret: the signature key of the WhatsApp webhook.', checkedBy: 'meta-webhook/config.ts' }),
  operator({ name: 'WHATSAPP_VERIFY_TOKEN', requiredInProduction: true, secret: true, description: 'Verify token of the WhatsApp webhook, the same in the Meta app.', checkedBy: 'meta-webhook/config.ts' }),
  operator({
    name: 'PHONE_CODE_PEPPER',
    requiredInProduction: true,
    secret: true,
    description: 'Pepper of the phone-code hashes, 32+ characters. Rotating it voids the codes in flight.',
    developmentDefault: 'a fixed development pepper',
    checkedBy: 'phone-verification/code-rules.ts',
    malformed: atLeast(32),
  }),
  limit('PHONE_CODE_IP_LIMIT_ISSUE', 'Phone codes asked per minute and address (10).', 'phone-verification/phone-verification.controller.ts'),
  limit('PHONE_CODE_IP_LIMIT_CHECK', 'Phone codes typed per minute and address (30).', 'phone-verification/phone-verification.controller.ts'),
  limit('PHONE_CODE_IP_LIMIT_CALLBACK', 'Phone-code callbacks per minute and address (10).', 'phone-verification/phone-verification.controller.ts'),
  limit('WHATSAPP_WEBHOOK_FAILURE_LIMIT', 'Failed webhook signatures per minute (60).', 'meta-webhook/meta-webhook.controller.ts'),

  // Photos (Cloudinary)
  operator({ name: 'CLOUDINARY_CLOUD_NAME', requiredInProduction: true, secret: false, description: 'Cloudinary cloud of the photos and covers.', developmentDefault: 'photos « unavailable »', checkedBy: 'common/images/images.config.ts' }),
  operator({ name: 'CLOUDINARY_API_KEY', requiredInProduction: true, secret: false, description: 'Cloudinary API key.', checkedBy: 'common/images/images.config.ts' }),
  operator({ name: 'CLOUDINARY_API_SECRET', requiredInProduction: true, secret: true, description: 'Cloudinary API secret: signs the uploads, never leaves the API.', checkedBy: 'common/images/images.config.ts' }),
  operator({ name: 'CLOUDINARY_LISTING_PRESET', requiredInProduction: true, secret: false, description: 'Signed upload preset of the listing photos.', checkedBy: 'common/images/images.config.ts' }),
  operator({ name: 'CLOUDINARY_FOLDER', requiredInProduction: true, secret: false, description: 'Root folder of the photos and covers.', checkedBy: 'common/images/images.config.ts' }),

  // Orders
  operator({ name: 'HANDOVER_CODE_SECRET', requiredInProduction: true, secret: true, description: 'Key of the 4-digit handover codes, 32+ characters. Rotating it changes the codes of every order waiting.', developmentDefault: 'a random key per process', checkedBy: 'orders/handover.config.ts', malformed: atLeast(32) }),
  operator({ name: 'ESCROW_RELEASE_HOURS', requiredInProduction: false, secret: false, description: 'Hours after the handover before the money held is released (24–720). Below 24 the API does not start: a dispute would find its money gone.', developmentDefault: '24', checkedBy: 'payments/escrow-rule.ts' }),
  operator({ name: 'ESCROW_RELEASE_ENABLED', requiredInProduction: false, secret: false, description: '`false` stops the releases (the money stays held) until set back and restarted.', developmentDefault: 'true', checkedBy: 'payments/escrow-rule.ts' }),
  operator({ name: 'ORDER_ACCEPT_HOURS', requiredInProduction: false, secret: false, description: 'Hours a shop has to accept a paid order (1–48).', developmentDefault: '2', checkedBy: 'orders/payment.config.ts' }),
  operator({ name: 'COMMISSION_RATE_BPS', requiredInProduction: false, secret: false, description: 'Our commission on the books, in basis points (0–3 000, steps of 50): part of the « Frais de service ». The default while no rates are saved in the guichet (`/admin/settings`).', developmentDefault: '1000 (10 %)', checkedBy: 'pricing/pricing.config.ts' }),
  operator({ name: 'PROVIDER_FEE_BPS', requiredInProduction: false, secret: false, description: "MMGate's fee on the books, in basis points (0–1 500, steps of 10): added to the commission in the « Frais de service ». The default while no rates are saved in the guichet.", developmentDefault: '0 (until the real fees are read)', checkedBy: 'pricing/pricing.config.ts' }),
  operator({ name: 'STOCK_HOLD_MINUTES', requiredInProduction: false, secret: false, description: 'Minutes a stock hold lasts during a payment (1–60).', developmentDefault: '15', checkedBy: 'inventory/stock-holds.config.ts' }),
  ...PER_ACCOUNT_LIMITS.map((name) => limit(name, 'A per-account limit.', PER_ACCOUNT)),
  limit('PAYMENT_NUMBER_LIMIT', 'Payment requests an hour to one paying number, whatever the account.', PER_ACCOUNT),

  // Catalogue and translation
  operator({ name: 'OPEN_LIBRARY_CONTACT', requiredInProduction: true, secret: false, description: "The contact Open Library asks of identified clients (in the User-Agent); unset, no cover or fact is looked up.", developmentDefault: 'contact@example.org (apps/api/.env.example)', checkedBy: 'common/open-library/open-library-identity.ts' }),
  operator({ name: 'DEEPL_API_KEY', requiredInProduction: false, secret: true, description: "DeepL key of the shops' texts translation; unset, texts show as written.", checkedBy: 'translation/translation.config.ts' }),
  operator({ name: 'TRANSLATION_PROVIDER', requiredInProduction: false, secret: false, description: 'fake (development and tests only) or deepl.', developmentDefault: 'none', checkedBy: 'translation/translation.config.ts' }),
  operator({ name: 'TRANSLATION_DAILY_CHARACTERS', requiredInProduction: false, secret: false, description: 'Billed characters a day for the app.', developmentDefault: '200000', checkedBy: 'translation/translation.config.ts' }),
  operator({ name: 'TRANSLATION_SHOP_DAILY_CHARACTERS', requiredInProduction: false, secret: false, description: 'Billed characters a day for one shop.', developmentDefault: '20000', checkedBy: 'translation/translation.config.ts' }),
  operator({ name: 'TRANSLATION_MONTHLY_CHARACTERS', requiredInProduction: false, secret: false, description: 'The month shown on /admin/translation.', developmentDefault: '500000', checkedBy: 'translation/translation.config.ts' }),

  // Payment (epic 08, story 08-01)
  operator({
    name: 'PAYMENT_PROVIDER',
    requiredInProduction: false,
    secret: false,
    description: 'simulated (development and tests only, refused in production) or mmgate.',
    developmentDefault: 'simulated (no money moves); mmgate in production',
    checkedBy: 'payments/provider/provider.config.ts',
  }),
  operator({
    name: 'MMGATE_API_TOKEN',
    requiredInProduction: true,
    secret: true,
    description: 'X-Partner-Token of the « binah-api » MMGate user (v2 API). Read by the payment adapter only, never logged.',
    developmentDefault: 'unused: the simulated provider pays (set PAYMENT_PROVIDER=mmgate to use it)',
    checkedBy: 'payments/provider/provider.config.ts',
  }),
  operator({
    name: 'MMGATE_V1_USER',
    requiredInProduction: true,
    secret: true,
    description: 'v1 user of « binah-api » (never the owner’s login): reads a payout number’s holder name (story 08-05).',
    developmentDefault: 'unused: the simulated provider names the holder',
    checkedBy: 'payments/provider/holder-names.ts',
  }),
  operator({
    name: 'MMGATE_V1_PASSWORD',
    requiredInProduction: true,
    secret: true,
    description: 'Its v1 password: MMGate wants it inside the URL, so it is never logged, traced nor reported.',
    developmentDefault: 'unused: the simulated provider names the holder',
    checkedBy: 'payments/provider/holder-names.ts',
  }),
  operator({
    name: 'MMGATE_BASE_URL',
    requiredInProduction: false,
    secret: false,
    description: "MMGate's base, if MMGate moves it (an https URL).",
    developmentDefault: 'https://www.mmgate.org/mmgweb',
    checkedBy: 'payments/provider/provider.config.ts',
  }),

  // The comparison with MMGate's balance (story 08-09)
  operator({ name: 'RECONCILIATION_FEE_MAX_BPS', requiredInProduction: false, secret: false, description: 'The most MMGate takes of an operation, in basis points (0–1 000): below that, a balance short of the ledger reads as fees not recorded, not as a gap. To set from the real-money test.', developmentDefault: '300 (3 %, unconfirmed)', checkedBy: 'payments/reconciliation/reconciliation-rule.ts' }),
  // Money going out (story 08-14)
  operator({
    name: 'MONEY_OUT',
    requiredInProduction: false,
    secret: false,
    description: 'on or off: whether payouts and refunds may leave. on in production needs SENTRY_DSN.',
    developmentDefault: 'on with the simulated provider in development and tests, off in every other case',
    checkedBy: 'payments/disbursements/money-out.config.ts',
  }),
  operator({
    name: 'MONEY_OUT_DAILY_MAX_XAF',
    requiredInProduction: false,
    secret: false,
    description: 'Francs that may leave in 24 h, all kinds together; above, everything stops.',
    developmentDefault: '1000000',
    checkedBy: 'payments/disbursements/money-out.config.ts',
  }),
  operator({
    name: 'PAYOUT_BATCH_ENABLED',
    requiredInProduction: false,
    secret: false,
    description: 'false stops the 10:00 payouts to the shops (story 08-06), the money staying available; true or unset runs them. Nothing leaves without MONEY_OUT.',
    developmentDefault: 'true',
    checkedBy: 'payments/payouts/payout-batch.config.ts',
  }),
  operator({
    name: 'REFUND_TO_ORANGE',
    requiredInProduction: false,
    secret: false,
    description: 'on or off: whether a refund to an Orange number leaves by itself (story 08-07). off: it waits for the owner, until MMGate says another SIM may pay an Orange code.',
    developmentDefault: 'off',
    checkedBy: 'payments/refunds/refund-rule.ts',
  }),

  // Error reporting
  operator({ name: 'SENTRY_DSN', requiredInProduction: false, secret: false, description: 'Sentry project of the API; unset, nothing is sent.', checkedBy: 'common/reporting/sentry-options.ts' }),
  operator({ name: 'SENTRY_ENVIRONMENT', requiredInProduction: false, secret: false, description: "Sentry's environment name (preview, production).", developmentDefault: 'NODE_ENV', checkedBy: 'common/reporting/sentry-options.ts' }),
  operator({ name: 'SENTRY_RELEASE', requiredInProduction: false, secret: false, description: "Sentry's release.", developmentDefault: 'RENDER_GIT_COMMIT', checkedBy: 'common/reporting/sentry-options.ts' }),
  operator({ name: 'SENTRY_TRACES_SAMPLE_RATE', requiredInProduction: false, secret: false, description: 'Share of traced requests, 0 to 1.', developmentDefault: '0', checkedBy: 'common/tracing/traces-sampler.ts' }),

  // Development scripts and the seed (never set in production)
  { name: 'BINAH_DEV_SCRIPT_ALLOW_REMOTE_DB', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Lets a development script reach a non-local, non-production database.', checkedBy: 'common/dev-script-guard.ts' },
  { name: 'SEED_ALLOW', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Lets the seed write to a non-local database (the preview).', checkedBy: 'prisma/seed.ts' },
  { name: 'SEED_ALLOW_PRODUCTION', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Lets the seed run under NODE_ENV=production; never against PRODUCTION_DB_HOST.', checkedBy: 'prisma/seed.ts' },
  { name: 'PRODUCTION_DB_HOST', setBy: 'tooling', requiredInProduction: false, secret: false, description: "The production database's host (direct or pooled spelling; a host, host:port or a whole connection string, anything else is refused): the seed and the development scripts refuse it whatever else is set, need it to reach any remote database, and the preview refuses to start on it.", checkedBy: 'common/config/database-host.ts' },
  { name: 'BINAH_DEV_ROUTES', setBy: 'tooling', requiredInProduction: false, secret: false, description: 'Set to 1 on a developer machine to open the dev pages\' API routes (/v1/dev/whatsapp). Off unless set; never set on Render.', developmentDefault: 'off (tests open them on their own)', checkedBy: 'notifications/dev-whatsapp.controller.ts' },
];

/** Development and tests; anything else, an unset NODE_ENV included, counts as production. */
export const isDevelopmentLike = (env: NodeJS.ProcessEnv): boolean => env.NODE_ENV === 'development' || env.NODE_ENV === 'test';

const valueOf = (env: NodeJS.ProcessEnv, name: string) => env[name]?.trim() ?? '';

/**
 * Variables required only by another one's value (review round 1, P2): the module that reads them
 * would otherwise throw on the first one at start, after the check said all was well.
 */
const REQUIRED_WHEN: readonly { name: string; when: (env: NodeJS.ProcessEnv) => boolean; because: string }[] = [
  { name: 'DEEPL_API_KEY', when: (env) => valueOf(env, 'TRANSLATION_PROVIDER') === 'deepl', because: 'TRANSLATION_PROVIDER is deepl' },
  // Story 08-14: a stopped or unknown payment out is told through Sentry only.
  { name: 'SENTRY_DSN', when: (env) => valueOf(env, 'MONEY_OUT') === 'on', because: 'MONEY_OUT is on' },
];

/** Values a production start refuses (story 08-01): production never pays through the simulated provider. */
const REFUSED_IN_PRODUCTION: readonly { name: string; refused: (value: string) => boolean; because: string }[] = [
  { name: 'PAYMENT_PROVIDER', refused: (value) => value.toLowerCase() === 'simulated', because: 'simulated is for development and tests only: production pays through MMGate' },
];

/** Sets that work all together or not at all: a half-filled one is named in full. */
export const ALL_OR_NONE: readonly (readonly string[])[] = [
  WHATSAPP_TEMPLATES,
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
];

function conditionalProblems(env: NodeJS.ProcessEnv): string[] {
  const problems: string[] = [];
  for (const rule of REQUIRED_WHEN) if (rule.when(env) && !valueOf(env, rule.name)) problems.push(`${rule.name} is missing (${rule.because})`);
  for (const rule of REFUSED_IN_PRODUCTION) if (rule.refused(valueOf(env, rule.name))) problems.push(`${rule.name} is refused (${rule.because})`);
  for (const group of ALL_OR_NONE) {
    const set = group.filter((name) => valueOf(env, name));
    if (set.length && set.length < group.length)
      for (const name of group.filter((name) => !set.includes(name))) problems.push(`${name} is missing (set together with ${set.join(', ')}, or none of them)`);
  }
  return problems;
}

/**
 * Each required variable missing or malformed for a production start, by name and reason, never
 * by value. Empty outside production, or when all is well.
 */
export function productionProblems(env: NodeJS.ProcessEnv, list: readonly EnvVariable[] = API_ENV): string[] {
  if (isDevelopmentLike(env)) return [];
  const problems: string[] = [];
  for (const variable of list) {
    if (!variable.requiredInProduction) continue;
    const value = env[variable.name]?.trim() ?? '';
    if (!value) {
      problems.push(`${variable.name} is missing`);
      continue;
    }
    const reason = variable.malformed?.(value);
    if (reason) problems.push(`${variable.name} ${reason}`);
  }
  return [...problems, ...conditionalProblems(env)];
}

/**
 * The preview (`SENTRY_ENVIRONMENT=preview`, review round 1) runs in development mode on a public
 * address, migrating its database at start: it must name its site, know where production lives
 * and never point at it, and never open the dev routes. Checked whatever NODE_ENV says.
 */
export function previewProblems(env: NodeJS.ProcessEnv): string[] {
  if (valueOf(env, 'SENTRY_ENVIRONMENT') !== 'preview') return [];
  const problems: string[] = [];
  const frontend = valueOf(env, 'FRONTEND_URL');
  if (!frontend) problems.push('FRONTEND_URL is missing (the preview site\'s address)');
  else {
    const reason = origins(frontend);
    if (reason) problems.push(`FRONTEND_URL ${reason}`);
  }
  const production = productionDatabaseHost(valueOf(env, 'PRODUCTION_DB_HOST'));
  const database = valueOf(env, 'DATABASE_URL');
  const host = database ? connectionHost(database) : null;
  if (production === undefined) problems.push('PRODUCTION_DB_HOST is missing (the preview must know which database it may never migrate)');
  else if (production === null) problems.push(MALFORMED_PRODUCTION_DB_HOST);
  if (!database) problems.push('DATABASE_URL is missing');
  else if (!host) problems.push('DATABASE_URL does not name its host in the URL');
  else if (production && sameDatabaseEndpoint(host, production)) problems.push('DATABASE_URL is the production database (PRODUCTION_DB_HOST): the preview never runs on it');
  if (valueOf(env, 'BINAH_DEV_ROUTES')) problems.push('BINAH_DEV_ROUTES is set: the dev routes never open on a public address');
  return problems;
}

/** The refusal printed before the API exits, or null when it may start. */
export function startupRefusal(env: NodeJS.ProcessEnv): string | null {
  const problems = [...productionProblems(env), ...previewProblems(env)];
  if (!problems.length) return null;
  const where = valueOf(env, 'SENTRY_ENVIRONMENT') === 'preview' ? 'as the preview' : 'in production';
  return [
    `The API refuses to start ${where}: ${problems.length} variable(s) to fix (docs/deployment.md lists them all).`,
    ...problems.map((problem) => `  - ${problem}`),
  ].join('\n');
}
