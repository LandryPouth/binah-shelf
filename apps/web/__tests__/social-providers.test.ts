import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
vi.mock("@/lib/api", () => ({ api: { GET } }));

const { getSocialProviders } = await import("@/lib/social-providers");

describe("getSocialProviders", () => {
  beforeEach(() => GET.mockReset());

  it("reads the configured services, kept a minute", async () => {
    GET.mockResolvedValueOnce({ data: { providers: ["google", "facebook"] } });
    await expect(getSocialProviders()).resolves.toEqual(["google", "facebook"]);
    expect(GET).toHaveBeenCalledWith("/v1/auth/providers", { next: { revalidate: 60 } });
  });

  it("drops a name the web does not know (no button without a label and a mark)", async () => {
    GET.mockResolvedValueOnce({ data: { providers: ["twitter", "google"] } });
    await expect(getSocialProviders()).resolves.toEqual(["google"]);
  });

  it("an API that answers an error or cannot be reached: none, the email form stays", async () => {
    GET.mockResolvedValueOnce({ error: { error: { code: "INTERNAL" } } });
    await expect(getSocialProviders()).resolves.toEqual([]);
    GET.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(getSocialProviders()).resolves.toEqual([]);
  });
});
