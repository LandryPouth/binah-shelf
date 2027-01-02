import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupRemote, prepareRemote } from "./remote-cleanup";

/** Story 13-07, review round 1: which database a snapshot restores, and what the probes accept. No network, no database. */
// The directory is named here: the modules under test read `authState` as they load.
const mocks = vi.hoisted(() => ({ dir: `${process.env.TMPDIR || "/tmp"}/e2e-cleanup-${process.pid}`, connects: 0, queries: [] as string[], failOn: "" }));

vi.mock("./db-sql", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db-sql")>()),
  withE2eDb: (_url: string, run: (db: unknown) => unknown) => {
    mocks.connects++;
    return run({
      query: async (sql: string) => {
        mocks.queries.push(sql);
        if (mocks.failOn && sql.includes(mocks.failOn)) throw new Error("connection lost");
        if (sql.includes('FROM "Store" s LEFT JOIN')) return { rows: [{ id: "shop-1", ownerId: null, ownerEmail: null }] };
        if (sql.startsWith("SELECT l.id FROM")) return { rows: [{ id: "copy-1" }] };
        return { rows: [] };
      },
    });
  },
}));
vi.mock("./test-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./test-data")>()),
  authState: (name: string) => join(mocks.dir, `${name}.json`),
}));

mkdirSync(mocks.dir, { recursive: true });
afterAll(() => rmSync(mocks.dir, { recursive: true, force: true }));

const snapshotFile = () => join(mocks.dir, "remote-snapshot.json");
const HOST = "ep-preview-1.eu-central-1.aws.neon.tech";
const OTHER = "ep-preview-2.eu-central-1.aws.neon.tech";
const url = (host: string, name = "binah") => `postgresql://owner:s3cret@${host}/${name}`;

const fetched = vi.fn();
const offers = () => new Response(JSON.stringify({ offers: [{ listingId: "copy-1", store: { slug: "page-237" } }] }), { status: 200 });

beforeEach(() => {
  rmSync(snapshotFile(), { force: true });
  Object.assign(mocks, { connects: 0, queries: [], failOn: "" });
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries({
    E2E_REMOTE: "1",
    E2E_WEB_URL: "https://preview.example.com",
    E2E_API_URL: "https://api.example.com",
    E2E_DB_HOSTS: `${HOST},${OTHER}`,
    PRODUCTION_DB_HOST: "ep-prod-9.eu-central-1.aws.neon.tech",
    DATABASE_URL: url(HOST),
  })) {
    vi.stubEnv(name, value);
  }
  fetched.mockReset().mockImplementation(async () => offers());
  vi.stubGlobal("fetch", fetched);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

describe("the snapshot's database", () => {
  it("is recorded as endpoint and name, without the URL or its password", async () => {
    await prepareRemote(url(HOST));
    const written = readFileSync(snapshotFile(), "utf8");
    expect(JSON.parse(written)).toMatchObject({ database: "neon:ep-preview-1/binah", shop: { id: "shop-1" } });
    expect(written).not.toMatch(/s3cret|postgresql:/);
  });

  it.each([
    ["another endpoint", url(OTHER)],
    ["another database", url(HOST, "other")],
  ])("refuses to restore or strip %s, before connecting", async (_name, target) => {
    await prepareRemote(url(HOST));
    mocks.connects = 0;
    await expect(cleanupRemote(target)).rejects.toThrow(/autre base/);
    expect(mocks.connects).toBe(0);
    expect(existsSync(snapshotFile())).toBe(true);
  });

  it("refuses a snapshot that names no database", async () => {
    writeFileSync(snapshotFile(), JSON.stringify({ shop: { id: "shop-1" }, hours: [], copies: [] }));
    await expect(cleanupRemote(url(HOST))).rejects.toThrow(/autre base/);
    expect(mocks.connects).toBe(0);
  });

  it("restores the same database by its pooled spelling, then forgets the snapshot", async () => {
    await prepareRemote(url(HOST));
    await cleanupRemote(url("ep-preview-1-pooler.eu-central-1.aws.neon.tech"));
    expect(mocks.queries).toContain("COMMIT");
    expect(existsSync(snapshotFile())).toBe(false);
  });

  it("a repair that fails half-way is rolled back and keeps the snapshot", async () => {
    await prepareRemote(url(HOST));
    Object.assign(mocks, { queries: [], failOn: 'UPDATE "Store"' });
    await expect(prepareRemote(url(HOST))).rejects.toThrow("connection lost");
    expect(mocks.queries).toContain("ROLLBACK");
    expect(mocks.queries).not.toContain("COMMIT");
    expect(existsSync(snapshotFile())).toBe(true);
  });
});

describe("the probes", () => {
  it("never follow a redirect", async () => {
    await prepareRemote(url(HOST));
    expect(fetched.mock.calls.length).toBeGreaterThanOrEqual(4);
    for (const [, init] of fetched.mock.calls) expect(init).toMatchObject({ redirect: "manual" });
  });

  it("refuse an address that redirects, at once and before any query", async () => {
    fetched.mockImplementation(async () => new Response(null, { status: 307, headers: { location: "https://elsewhere.example.com" } }));
    await expect(prepareRemote(url(HOST))).rejects.toThrow(/redirige/);
    expect(mocks.connects).toBe(0);
  });
});
