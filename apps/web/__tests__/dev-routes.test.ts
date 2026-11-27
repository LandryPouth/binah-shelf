import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const { default: DesignPage } = await import("@/app/(dev)/design/page.dev");
const { pageExtensions } = await import("@/lib/page-extensions");

describe("dev-only routes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("a production build does not read page.dev.tsx as a route", () => {
    expect(pageExtensions("production")).not.toContain("dev.tsx");
    expect(pageExtensions("production")).toContain("tsx");
    expect(pageExtensions("development")).toContain("dev.tsx");
    expect(pageExtensions(undefined)).toContain("dev.tsx");
  });

  it("design route hidden in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => DesignPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("design route shows the gallery in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(DesignPage()).toBeTruthy();
  });
});
