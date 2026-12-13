import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { E2E_DB_NAME, e2eDatabaseUrl, e2eDatabaseRefusal, resolveDbUrl } from "./e2e-env";

const LOCAL = "postgresql://postgres:password@localhost:5433/binah";

describe("e2eDatabaseUrl", () => {
  it("points the dev database at binah_e2e, same server", () => {
    expect(e2eDatabaseUrl(LOCAL)).toBe(`postgresql://postgres:password@localhost:5433/${E2E_DB_NAME}`);
  });

  it("points binah_test at binah_e2e too: the Jest suites' database is never borrowed", () => {
    expect(e2eDatabaseUrl("postgresql://postgres:password@localhost:5433/binah_test")).toMatch(/\/binah_e2e$/);
  });

  it("keeps the query string", () => {
    expect(e2eDatabaseUrl(`${LOCAL}?schema=public`)).toMatch(/\/binah_e2e\?schema=public$/);
  });

  it("is undefined without a URL", () => {
    expect(e2eDatabaseUrl(undefined)).toBeUndefined();
  });
});

describe("e2eDatabaseRefusal", () => {
  it("accepts the local binah_e2e", () => {
    expect(e2eDatabaseRefusal("postgresql://postgres:password@localhost:5433/binah_e2e")).toBeNull();
  });

  it("refuses binah_test", () => {
    expect(e2eDatabaseRefusal("postgresql://postgres:password@localhost:5433/binah_test")).toMatch(/binah_test/);
  });

  it("refuses the dev database", () => {
    expect(e2eDatabaseRefusal(LOCAL)).toMatch(/binah_e2e/);
  });

  it("refuses a hosted database before anything else, without printing the URL", () => {
    const refusal = e2eDatabaseRefusal("postgresql://user:hunter2@db.example.com:5432/binah_e2e");
    expect(refusal).toMatch(/db\.example\.com/);
    expect(refusal).toMatch(/non local|not local/);
    expect(refusal).not.toContain("hunter2");
  });

  it("refuses a missing URL", () => {
    expect(e2eDatabaseRefusal(undefined)).toMatch(/DATABASE_URL/);
  });
});

describe("resolveDbUrl", () => {
  const envFile = () => {
    const dir = mkdtempSync(join(tmpdir(), "e2e-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, '# comment\nOTHER=1\nDATABASE_URL="postgresql://postgres:password@localhost:5433/binah"\n');
    return file;
  };

  it("prefers the real environment", () => {
    expect(resolveDbUrl({ DATABASE_URL: "postgresql://x@localhost/one" }, envFile())).toBe("postgresql://x@localhost/one");
  });

  it("falls back to the API's .env, quotes removed", () => {
    expect(resolveDbUrl({}, envFile())).toBe(LOCAL);
  });

  it("is undefined when neither has it", () => {
    expect(resolveDbUrl({}, "/nonexistent/.env")).toBeUndefined();
  });
});
