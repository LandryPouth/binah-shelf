import { beforeEach, describe, expect, it, vi } from "vitest";

let jar = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => jar.has(name) }) }));
const GET = vi.fn();
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({ GET }) }));

const { getSessionUser } = await import("@/lib/session");

describe("getSessionUser", () => {
  beforeEach(() => {
    GET.mockReset();
    jar = new Map();
  });

  it("a visitor without an access cookie costs the API nothing", async () => {
    expect(await getSessionUser()).toBeNull();
    expect(GET).not.toHaveBeenCalled();
  });

  it("with the cookie, asks /v1/auth/me; an unreachable API reads as signed out", async () => {
    jar.set("access_token", "x");
    GET.mockResolvedValueOnce({ data: { id: "u1", name: "Aïcha" } });
    expect(await getSessionUser()).toEqual({ id: "u1", name: "Aïcha" });
    expect(GET).toHaveBeenCalledWith("/v1/auth/me", { cache: "no-store" });
    GET.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect(await getSessionUser()).toBeNull();
  });
});
