/*
 * Every environment variable the web reads, in one list (story 13-01). `next.config.ts` checks
 * it when a Vercel deployment builds: a missing or malformed variable stops the build, naming
 * each one. `__tests__/env-list.test.ts` fails when the code reads a variable not listed here,
 * and when `apps/web/.env.example` or `docs/deployment.md` disagree with the list.
 *
 * `NEXT_PUBLIC_*` values are written into the browser bundle at build: a change needs a rebuild.
 */
import { securityContactProblem } from "./security-contact.ts";

/** Who sets a variable: the operator (`.env.local`, Vercel's settings), the platform itself, or a tool. */
export type SetBy = "operator" | "platform" | "tooling";

/** When a Vercel build refuses to go on without it: every deployment, or the production one only. */
export type RequiredOn = "vercel" | "vercel-production";

export interface WebEnvVariable {
  name: string;
  setBy: SetBy;
  requiredOn?: RequiredOn;
  secret: boolean;
  /** Read by `next build` (rewrites, NEXT_PUBLIC_ inlining, source maps): set before the build. */
  atBuild: boolean;
  developmentDefault?: string;
  description: string;
  checkedBy?: string;
  /** Why a present value is refused, or null. Never echoes the value. */
  malformed?: (value: string) => string | null;
}

const httpsUrl = (value: string): string | null => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "must be an https URL";
    return value.endsWith("/") ? "must not end with « / »" : null;
  } catch {
    return "is not a URL";
  }
};

export const WEB_ENV: readonly WebEnvVariable[] = [
  { name: "NODE_ENV", setBy: "platform", secret: false, atBuild: true, description: "Set by Next: development under next dev, production in a build.", checkedBy: "next.config.ts" },
  { name: "NEXT_RUNTIME", setBy: "platform", secret: false, atBuild: false, description: "nodejs or edge, set by Next per runtime.", checkedBy: "instrumentation.ts" },
  { name: "VERCEL", setBy: "platform", secret: false, atBuild: true, description: "Set to 1 by Vercel: its headers name the visitor.", checkedBy: "lib/edge.ts" },
  { name: "VERCEL_ENV", setBy: "platform", secret: false, atBuild: true, description: "production, preview or development, set by Vercel: only production is indexed; Sentry's environment when NEXT_PUBLIC_SENTRY_ENVIRONMENT is unset.", checkedBy: "lib/seo.ts" },
  { name: "NEXT_PUBLIC_VERCEL_ENV", setBy: "platform", secret: false, atBuild: true, description: "VERCEL_ENV in the browser (Vercel): Sentry's environment when NEXT_PUBLIC_SENTRY_ENVIRONMENT is unset.", checkedBy: "lib/sentry-options.ts" },
  { name: "VERCEL_GIT_COMMIT_SHA", setBy: "platform", secret: false, atBuild: true, description: "The deployed commit (Vercel): Sentry's release on the server and the edge.", checkedBy: "sentry.server.config.ts" },
  { name: "NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", setBy: "platform", secret: false, atBuild: true, description: "The deployed commit in the browser (Vercel): Sentry's release.", checkedBy: "instrumentation-client.ts" },
  { name: "CI", setBy: "tooling", secret: false, atBuild: true, description: "Set by CI: Sentry's build output and the test workers.", checkedBy: "next.config.ts" },
  {
    name: "API_URL",
    setBy: "operator",
    requiredOn: "vercel",
    secret: false,
    atBuild: true,
    developmentDefault: "http://localhost:8000",
    description: "Where the API listens, read by the server and baked into the /api/v1 rewrite at build. A preview points at the preview API, never production.",
    checkedBy: "lib/api-url.ts",
    malformed: httpsUrl,
  },
  {
    name: "EDGE_PROXY_SECRET",
    setBy: "operator",
    requiredOn: "vercel",
    secret: true,
    atBuild: false,
    developmentDefault: "unset: the API keys every visitor on this server's address",
    description: "Shared with the API: proves the visitor address the site names. Same value as the API's.",
    checkedBy: "lib/edge.ts",
    malformed: (value) => (value.length >= 32 ? null : "must be at least 32 characters long"),
  },
  {
    name: "PRODUCTION_API_URL",
    setBy: "operator",
    secret: false,
    atBuild: true,
    description: "The production API's address, set on Vercel Preview: a preview build whose API_URL reaches it is refused.",
    checkedBy: "lib/env.ts",
  },
  {
    name: "NEXT_PUBLIC_SITE_URL",
    setBy: "operator",
    requiredOn: "vercel-production",
    secret: false,
    atBuild: true,
    developmentDefault: "http://localhost:3000",
    description: "Public address of the site, without a final « / »: canonical, sitemap, hreflang.",
    checkedBy: "lib/seo.ts",
    malformed: httpsUrl,
  },
  { name: "NEXT_PUBLIC_SENTRY_DSN", setBy: "operator", secret: false, atBuild: true, description: "Sentry project of the web (browser, server, edge); unset, nothing is sent.", checkedBy: "lib/sentry-options.ts" },
  { name: "NEXT_PUBLIC_SENTRY_ENVIRONMENT", setBy: "operator", secret: false, atBuild: true, developmentDefault: "NODE_ENV", description: "Sentry's environment name; unset on Vercel: VERCEL_ENV.", checkedBy: "lib/sentry-options.ts" },
  { name: "NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", setBy: "operator", secret: false, atBuild: true, developmentDefault: "0", description: "Share of traced navigations, 0 to 1.", checkedBy: "lib/sentry-tracing.ts" },
  { name: "SENTRY_AUTH_TOKEN", setBy: "operator", secret: true, atBuild: true, description: "Uploads source maps to Sentry at build; never needed for a build.", checkedBy: "next.config.ts" },
  { name: "SENTRY_ORG", setBy: "operator", secret: false, atBuild: true, description: "Sentry organisation of the source maps.", checkedBy: "next.config.ts" },
  { name: "SENTRY_PROJECT", setBy: "operator", secret: false, atBuild: true, description: "Sentry project of the source maps (binah-web).", checkedBy: "next.config.ts" },
  { name: "SUPPORT_WHATSAPP", setBy: "operator", secret: false, atBuild: false, developmentDefault: "« Contact bientôt disponible »", description: "Support WhatsApp number on /help, international format.", checkedBy: "lib/support-contact.ts" },
  { name: "SUPPORT_PHONE", setBy: "operator", secret: false, atBuild: false, description: "Support phone number on /help.", checkedBy: "lib/support-contact.ts" },
  {
    name: "CSP_ENFORCE",
    setBy: "operator",
    requiredOn: "vercel-production",
    secret: false,
    atBuild: false,
    developmentDefault: "unset: report-only (development sends no CSP)",
    description: "true enforces the pages' Content-Security-Policy, false sends it report-only (a rollback); a production build refuses anything else. Production: true once the preview shows no violation.",
    checkedBy: "lib/security-headers.ts",
    malformed: (value) => (value === "true" || value === "false" ? null : "must be true or false"),
  },
  {
    name: "SECURITY_CONTACT",
    setBy: "operator",
    requiredOn: "vercel-production",
    secret: false,
    atBuild: true,
    developmentDefault: "the repository's vulnerability report form",
    description: "Contact of /.well-known/security.txt: a mailto:, tel: or https: URI (security@<domain>), never a placeholder address.",
    checkedBy: "lib/security-txt.ts",
    malformed: securityContactProblem,
  },
  { name: "SUPPORT_HOURS", setBy: "operator", secret: false, atBuild: false, description: "Support hours on /help, as 8-20.", checkedBy: "lib/support-contact.ts" },
];

/**
 * Each variable missing or malformed for a Vercel build, by name and reason, never by value.
 * Empty off Vercel (a local or CI build has the development defaults).
 */
export function vercelBuildProblems(env: Record<string, string | undefined>, list: readonly WebEnvVariable[] = WEB_ENV): string[] {
  if (!env.VERCEL) return [];
  const production = env.VERCEL_ENV === "production";
  const problems: string[] = [];
  for (const variable of list) {
    if (!variable.requiredOn || (variable.requiredOn === "vercel-production" && !production)) continue;
    const value = env[variable.name]?.trim() ?? "";
    if (!value) {
      problems.push(`${variable.name} is missing`);
      continue;
    }
    const reason = variable.malformed?.(value);
    if (reason) problems.push(`${variable.name} ${reason}`);
  }
  if (env.VERCEL_ENV === "preview" && sameOrigin(env.API_URL, env.PRODUCTION_API_URL))
    problems.push("API_URL is the production API (PRODUCTION_API_URL): a preview never points at production");
  return problems;
}

/** Whether two addresses share an origin; false when either is unset or unreadable. */
function sameOrigin(a: string | undefined, b: string | undefined): boolean {
  try {
    return Boolean(a?.trim() && b?.trim()) && new URL(a!.trim()).origin === new URL(b!.trim()).origin;
  } catch {
    return false;
  }
}

/** Throws, naming every problem, when a Vercel build lacks a variable. Called by `next.config.ts`. */
export function assertVercelBuildEnvironment(env: Record<string, string | undefined> = process.env): void {
  const problems = vercelBuildProblems(env);
  if (problems.length)
    throw new Error(
      [`The web build refuses to go on: ${problems.length} variable(s) to fix (docs/deployment.md lists them all).`, ...problems.map((p) => `  - ${p}`)].join("\n"),
    );
}
