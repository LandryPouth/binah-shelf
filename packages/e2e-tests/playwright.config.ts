import { defineConfig, devices } from "@playwright/test";
import { API_DIR } from "./fixtures/e2e-env";
import { isRemoteMode, journeyDatabaseUrl } from "./fixtures/remote-mode";
import { ports, urls } from "./fixtures/test-data";

/**
 * The browser journeys (story 14-07). `prepare-e2e-db.ts` has already refused a non-local
 * database and migrated `binah_e2e`; this config refuses again (the URL is read at load time) and
 * hands it to the API server it starts. Neither server reuses one already running: a dev server
 * would be connected to the dev database. One run at a time (through `heavy`): two runs share
 * binah_e2e and Page 237, and the web server takes `apps/web`'s Next dev lock, so a `pnpm dev`
 * already running in `apps/web` makes the run fail at start (no data at risk).
 *
 * Remote mode (story 13-07, `test:e2e:preview`, `fixtures/remote-mode.ts`): the same journeys
 * against the hosted preview. No server is started, nothing is migrated or seeded, and the global
 * teardown puts back what the journeys borrowed.
 */
const remote = isRemoteMode();
// Refused here, before anything starts, if the suite may not write to it.
const databaseUrl = journeyDatabaseUrl();
const webOrigins = `${urls.web},http://localhost:${ports.web}`;
const ci = Boolean(process.env.CI);
/**
 * `E2E_WEB=production` (story 13-02, `test:e2e:csp`): the site as Vercel serves it (`next build`,
 * `next start`) with its Content-Security-Policy enforced, for `csp.spec.ts` only. The journeys
 * keep the dev server, which sends no policy.
 */
const productionWeb = process.env.E2E_WEB === "production";

/** Phone 390×844 and desktop 1440×900, Chromium only. */
const phone = { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  // One retry in CI to collect a trace, but a journey that only passes on its retry still fails the job.
  // None on the hosted preview: a retry would write its accounts' orders again.
  retries: ci && !remote ? 1 : 0,
  failOnFlakyTests: ci,
  // Next compiles each route on its first visit in dev: the first journey pays for it.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  // The CSP run keeps its own folders: Playwright empties them at the start, a failed journey's trace included.
  outputDir: productionWeb ? "test-results-csp" : "test-results",
  reporter: [[ci ? "github" : "list"], ["html", { open: "never", outputFolder: productionWeb ? "playwright-report-csp" : "playwright-report" }]],
  globalSetup: "./fixtures/global-setup.ts",
  ...(remote ? { globalTeardown: "./fixtures/global-teardown.ts" } : {}),
  use: {
    baseURL: urls.web,
    // Optional, local only: a Chromium already on the machine instead of Playwright's own build.
    ...(process.env.E2E_CHROMIUM ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM } } : {}),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  testIgnore: productionWeb ? [] : /csp\.spec\.ts/,
  projects: productionWeb ? [
    { name: "csp-fr-390", use: { ...phone, locale: "fr-FR" }, metadata: { locale: "fr" }, testMatch: /csp\.spec\.ts/ },
    { name: "csp-fr-1440", use: { ...desktop, locale: "fr-FR" }, metadata: { locale: "fr" }, testMatch: /csp\.spec\.ts/ },
    { name: "csp-en-390", use: { ...phone, locale: "en-GB" }, metadata: { locale: "en" }, testMatch: /csp\.spec\.ts/ },
    { name: "csp-en-1440", use: { ...desktop, locale: "en-GB" }, metadata: { locale: "en" }, testMatch: /csp\.spec\.ts/ },
  ] : [
    { name: "fr-390", use: { ...phone, locale: "fr-FR" }, metadata: { locale: "fr" } },
    { name: "fr-1440", use: { ...desktop, locale: "fr-FR" }, metadata: { locale: "fr" } },
    // English: journey 1 only (the reader's order), at phone width.
    { name: "en-390", use: { ...phone, locale: "en-GB" }, metadata: { locale: "en" }, testMatch: /reader-orders\.spec\.ts/ },
  ],
  webServer: remote ? undefined : [
    {
      // Built to its own folder: a `pnpm dev` watching `dist/` is never rewritten (and restarted) by a run.
      command: "pnpm exec tsc -p tsconfig.build.json --outDir dist-e2e && node --env-file-if-exists=.env dist-e2e/main.js",
      cwd: API_DIR,
      url: `${urls.api}/v1/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: "pipe",
      env: {
        NODE_ENV: "development",
        PORT: String(ports.api),
        DATABASE_URL: databaseUrl,
        FRONTEND_URL: webOrigins,
        // No email, no DeepL, no Sentry from a journey: the dev sinks and the fake translator.
        RESEND_API_KEY: "",
        DEEPL_API_KEY: "",
        TRANSLATION_PROVIDER: "fake",
        SENTRY_DSN: "",
        // One address, three accounts, several orders a run: the per-address and per-account caps are lifted.
        THROTTLE_LIMIT: "10000",
        LOGIN_IP_LIMIT: "1000",
        CART_ACCOUNT_LIMIT: "1000",
        ORDER_ACCOUNT_LIMIT_MINUTE: "1000",
        ORDER_ACCOUNT_LIMIT_HOUR: "1000",
        // The form offers photos only when Cloudinary is configured: made-up values, so nothing can reach a real account.
        ...(productionWeb
          ? { CLOUDINARY_CLOUD_NAME: "e2e", CLOUDINARY_API_KEY: "e2e", CLOUDINARY_API_SECRET: "e2e", CLOUDINARY_LISTING_PRESET: "e2e", CLOUDINARY_FOLDER: "e2e" }
          : {}),
      },
    },
    {
      command: productionWeb
        ? `pnpm exec next build && pnpm exec next start -p ${ports.web} --hostname 127.0.0.1`
        : `pnpm exec next dev --webpack -p ${ports.web} --hostname 127.0.0.1`,
      cwd: `${API_DIR}/../web`,
      url: urls.web,
      reuseExistingServer: false,
      timeout: productionWeb ? 600_000 : 240_000,
      env: {
        NODE_OPTIONS: "--dns-result-order=ipv4first",
        API_URL: urls.api,
        SENTRY_DSN: "",
        NEXT_PUBLIC_SENTRY_DSN: "",
        NEXT_TELEMETRY_DISABLED: "1",
        ...(productionWeb ? { NODE_ENV: "production", CSP_ENFORCE: "true", NEXT_PUBLIC_SITE_URL: urls.web } : {}),
      },
    },
  ],
});
