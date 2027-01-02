import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import globalSetup from "./global-setup";
import globalTeardown from "./global-teardown";

/**
 * What runs the cleanup (story 13-07, review round 1). Playwright runs the global teardown even
 * when the global setup throws: a refused preview must not be written to by either.
 */
// The directory is named here: the modules under test read `authState` as they load.
const mocks = vi.hoisted(() => ({ prepare: vi.fn(), cleanup: vi.fn(), post: vi.fn(), dir: `${process.env.TMPDIR || "/tmp"}/e2e-setup-${process.pid}` }));

vi.mock("./remote-cleanup", () => ({ prepareRemote: mocks.prepare, cleanupRemote: mocks.cleanup }));
vi.mock("./db-sql", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./db-sql")>()),
  withE2eDb: (_url: string, run: (db: unknown) => unknown) => run({ query: async (_sql: string, values?: unknown[]) => ({ rowCount: Array.isArray(values?.[0]) ? values[0].length : 1 }) }),
}));
vi.mock("./test-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./test-data")>()),
  authState: (name: string) => join(mocks.dir, `${name}.json`),
}));
vi.mock("@playwright/test", () => ({ request: { newContext: async () => ({ post: mocks.post, storageState: async () => {}, dispose: async () => {} }) } }));

mkdirSync(mocks.dir, { recursive: true });
afterAll(() => rmSync(mocks.dir, { recursive: true, force: true }));

const HOST = "ep-preview-1.eu-central-1.aws.neon.tech";

beforeEach(() => {
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries({
    E2E_REMOTE: "1",
    E2E_WEB_URL: "https://preview.example.com",
    E2E_API_URL: "https://api.example.com",
    E2E_DB_HOSTS: HOST,
    PRODUCTION_DB_HOST: "ep-prod-9.eu-central-1.aws.neon.tech",
    DATABASE_URL: `postgresql://owner:s3cret@${HOST}/binah`,
    E2E_KEEP_ACCOUNTS: "",
  })) {
    vi.stubEnv(name, value);
  }
  mocks.prepare.mockReset().mockResolvedValue(undefined);
  mocks.cleanup.mockReset().mockResolvedValue(undefined);
  mocks.post.mockReset().mockResolvedValue({ ok: () => true, status: () => 200, json: async () => ({ secret: "JBSWY3DPEHPK3PXP" }) });
});

describe("the remote run's cleanup", () => {
  it("a refused preview: neither the setup nor the teardown cleans anything", async () => {
    mocks.prepare.mockRejectedValue(new Error("refused"));
    await expect(globalSetup()).rejects.toThrow("refused");
    await globalTeardown();
    expect(mocks.cleanup).not.toHaveBeenCalled();
  });

  it("a refusal after a run that succeeded in this process still cleans nothing", async () => {
    await globalSetup();
    mocks.prepare.mockRejectedValue(new Error("refused"));
    await expect(globalSetup()).rejects.toThrow("refused");
    await globalTeardown();
    expect(mocks.cleanup).not.toHaveBeenCalled();
  });

  it("a setup that fails half-way undoes its writes, once", async () => {
    mocks.post.mockResolvedValue({ ok: () => false, status: () => 500, text: async () => "boom" });
    await expect(globalSetup()).rejects.toThrow(/inscription/);
    await globalTeardown();
    expect(mocks.cleanup).toHaveBeenCalledTimes(1);
  });

  it("a setup that fails and cannot clean leaves the cleanup to the teardown", async () => {
    mocks.post.mockResolvedValue({ ok: () => false, status: () => 500, text: async () => "boom" });
    mocks.cleanup.mockRejectedValueOnce(new Error("database away"));
    await expect(globalSetup()).rejects.toThrow("database away");
    await globalTeardown();
    expect(mocks.cleanup).toHaveBeenCalledTimes(2);
  });

  it("after a setup that succeeded, the teardown cleans", async () => {
    await globalSetup();
    expect(mocks.cleanup).not.toHaveBeenCalled();
    await globalTeardown();
    expect(mocks.cleanup).toHaveBeenCalledTimes(1);
  });

  it("E2E_KEEP_ACCOUNTS=1 keeps the accounts", async () => {
    vi.stubEnv("E2E_KEEP_ACCOUNTS", "1");
    await globalSetup();
    await globalTeardown();
    expect(mocks.cleanup).not.toHaveBeenCalled();
  });
});
