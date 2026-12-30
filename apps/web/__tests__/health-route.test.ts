// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { GET as probe } from "@/app/api/sentry-probe/route";

describe("web health (story 13-05)", () => {
  it("answers ok with nothing else, never cached, without calling anything", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const response = health();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("the Sentry probe is a 404 unless the environment is the preview", () => {
    for (const environment of ["", "production"]) {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", environment);
      expect(probe().status).toBe(404);
    }
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "preview");
    expect(() => probe()).toThrow("Sentry probe");
    vi.unstubAllEnvs();
  });
});
