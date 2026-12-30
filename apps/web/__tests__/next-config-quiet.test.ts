// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

// The Sentry plugin talks in CI only (`silent: !CI`). Once `next/server` has patched the console,
// a line printed while next.config.ts loads throws and fails every test importing it: green on a
// laptop, red in CI (story 13-05, PR 157).
it("loads next.config.ts in CI without printing anything", async () => {
  vi.stubEnv("CI", "true");
  vi.stubEnv("SENTRY_AUTH_TOKEN", "");
  vi.resetModules();
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  await import("../next.config");
  expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
});
