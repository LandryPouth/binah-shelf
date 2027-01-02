// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { unlisted } from "../../../scripts/env-reads.mjs";
import { WEB_ENV, assertVercelBuildEnvironment, vercelBuildProblems } from "@/lib/env";

const REPO = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(REPO, file), "utf8");
const names = (filter: (variable: (typeof WEB_ENV)[number]) => boolean = () => true) => WEB_ENV.filter(filter).map((variable) => variable.name);
const namedIn = (text: string) => new Set([...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1] ?? ""));

/** `ci/production.example.env`: placeholders for every required variable, what CI builds with. */
const productionExample = (): Record<string, string> =>
  Object.fromEntries(
    read("ci/production.example.env")
      .split("\n")
      .filter((line) => line.trim() && !line.startsWith("#"))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );

describe("the list of web variables (story 13-01)", () => {
  it("names every variable the web code reads", () => {
    // A failure names each variable and the files reading it: add it to WEB_ENV (lib/env.ts).
    expect(unlisted(path.join(REPO, "apps/web"), names())).toEqual([]);
  });

  it("matches apps/web/.env.example, both ways", () => {
    const example = namedIn(read("apps/web/.env.example"));
    expect(names((variable) => variable.setBy === "operator").filter((name) => !example.has(name)), "listed but missing from .env.example").toEqual([]);
    expect([...example].filter((name) => !names().includes(name)), "in .env.example but not listed").toEqual([]);
  });

  it("lists each web variable once in docs/deployment.md, with its service", () => {
    const doc = read("docs/deployment.md");
    for (const name of names()) {
      const rows = doc.split("\n").filter((line) => line.startsWith(`| \`${name}\` |`));
      expect(rows.length, `${name} rows in docs/deployment.md`).toBe(1);
      expect(rows[0], name).toMatch(/\| (API \+ )?Web \|/);
    }
  });

  it("hands turbo's web build every variable the build reads", () => {
    const task = JSON.parse(read("turbo.json")).tasks["@binah/web#build"];
    const declared: string[] = [...task.env, ...task.passThroughEnv];
    const reaches = (name: string) => declared.includes(name) || (name.startsWith("NEXT_PUBLIC_") && declared.includes("NEXT_PUBLIC_*"));
    const atBuild = names((variable) => (variable.atBuild || Boolean(variable.requiredOn)) && !["NODE_ENV", "CI"].includes(variable.name));
    expect(atBuild.filter((name) => !reaches(name))).toEqual([]);
  });

  it("keeps the Sentry token out of turbo's cache keys", () => {
    const task = JSON.parse(read("turbo.json")).tasks["@binah/web#build"];
    expect(task.passThroughEnv).toContain("SENTRY_AUTH_TOKEN");
    expect(task.env).not.toContain("SENTRY_AUTH_TOKEN");
  });

  it("accounts for the site's variables on the library builds too, without hashing them", () => {
    // Vercel warns for every task that does not name a variable set on its project; the libraries
    // are built on the way to the site and read none of them.
    const build = JSON.parse(read("turbo.json")).tasks.build;
    for (const name of ["API_URL", "EDGE_PROXY_SECRET", "SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"]) expect(build.passThroughEnv, name).toContain(name);
    expect(build.env).toBeUndefined();
  });

  it("builds on Vercel through turbo, next to the API (Frankfurt)", () => {
    const vercel = JSON.parse(read("apps/web/vercel.json"));
    expect(vercel.buildCommand).toBe("cd ../.. && pnpm turbo run build --filter=@binah/web");
    expect(vercel.regions).toEqual(["fra1"]);
  });
});

describe("the Vercel build check (story 13-01)", () => {
  it("checks nothing off Vercel: a local or CI build keeps the development defaults", () => {
    expect(vercelBuildProblems({ NODE_ENV: "production" })).toEqual([]);
  });

  it("names every variable a production deployment lacks", () => {
    expect(vercelBuildProblems({ VERCEL: "1", VERCEL_ENV: "production" })).toEqual([
      "API_URL is missing",
      "EDGE_PROXY_SECRET is missing",
      "NEXT_PUBLIC_SITE_URL is missing",
      "CSP_ENFORCE is missing",
      "SECURITY_CONTACT is missing",
    ]);
    expect(() => assertVercelBuildEnvironment({ VERCEL: "1", VERCEL_ENV: "production" })).toThrow(/API_URL is missing/);
  });

  it("asks a preview for its API, not for the public address", () => {
    expect(vercelBuildProblems({ VERCEL: "1", VERCEL_ENV: "preview" })).toEqual(["API_URL is missing", "EDGE_PROXY_SECRET is missing"]);
  });

  it("refuses a preview build whose API_URL is the production API (review round 2)", () => {
    const preview = { VERCEL: "1", VERCEL_ENV: "preview", EDGE_PROXY_SECRET: "x".repeat(32), PRODUCTION_API_URL: "https://binah-api.onrender.com" };
    expect(vercelBuildProblems({ ...preview, API_URL: "https://BINAH-API.onrender.com" })).toEqual([
      "API_URL is the production API (PRODUCTION_API_URL): a preview never points at production",
    ]);
    expect(vercelBuildProblems({ ...preview, API_URL: "https://binah-api-preview.onrender.com" })).toEqual([]);
    expect(vercelBuildProblems({ ...preview, VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://binah.cm", CSP_ENFORCE: "true", SECURITY_CONTACT: "mailto:security@binah.cm", API_URL: "https://binah-api.onrender.com" })).toEqual([]);
  });

  it("goes on with every required variable present", () => {
    expect(vercelBuildProblems(productionExample())).toEqual([]);
    expect(() => assertVercelBuildEnvironment(productionExample())).not.toThrow();
  });

  it("a production build says true or false for CSP_ENFORCE: a typo never goes out as report-only in silence (story 13-02)", () => {
    for (const typo of ["True", "TRUE", "1", "yes", "on"])
      expect(vercelBuildProblems({ ...productionExample(), CSP_ENFORCE: typo }), typo).toEqual(["CSP_ENFORCE must be true or false"]);
    // `false` is the rollback of the guide: said, not forgotten.
    expect(vercelBuildProblems({ ...productionExample(), CSP_ENFORCE: "false" })).toEqual([]);
    expect(vercelBuildProblems({ ...productionExample(), VERCEL_ENV: "preview", CSP_ENFORCE: "" })).toEqual([]);
  });

  it("refuses a malformed value by name and reason, never echoing it", () => {
    const problems = vercelBuildProblems({
      ...productionExample(),
      API_URL: "http://api.internal.example",
      EDGE_PROXY_SECRET: "too-short-proof",
      NEXT_PUBLIC_SITE_URL: "https://www.example.org/",
    });
    expect(problems).toEqual([
      "API_URL must be an https URL",
      "EDGE_PROXY_SECRET must be at least 32 characters long",
      "NEXT_PUBLIC_SITE_URL must not end with « / »",
    ]);
    expect(problems.join(" ")).not.toMatch(/too-short-proof|api\.internal/);
  });
});
