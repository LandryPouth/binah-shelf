import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/auth/renew/route";
import { RENEW_TIMEOUT_MS } from "@/lib/session-renew";

const cleared = ["access_token=; Path=/; HttpOnly", "refresh_token=; Path=/api/v1/auth; HttpOnly", "signed_in=; Path=/; HttpOnly"];

function upstream(status: number, body: string | null, cookies: string[]) {
  const headers = new Headers(body ? { "content-type": "application/json" } : {});
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(body, { status, headers });
}

describe("POST /api/v1/auth/renew (the browser's session renewal)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("forwards the refresh cookie to the API's refresh, and its renewal with the new cookies", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(upstream(200, '{"id":"u1"}', ["access_token=new; Path=/"]));
    vi.stubGlobal("fetch", fetch);
    const res = await POST(
      new Request("http://localhost:3000/api/v1/auth/renew", {
        method: "POST",
        headers: {
          cookie: "refresh_token=r1; signed_in=1",
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
          "x-other": "dropped",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "u1" });
    expect(res.headers.getSetCookie()).toEqual(["access_token=new; Path=/"]);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/v1\/auth\/refresh$/);
    const sent = new Headers(init!.headers);
    expect(sent.get("cookie")).toBe("refresh_token=r1; signed_in=1");
    // The API's CSRF check reads it as the browser sent it.
    expect(sent.get("sec-fetch-site")).toBe("same-origin");
    expect(sent.get("x-other")).toBeNull();
  });

  it("nothing to renew: the API's 401 becomes a 204 that still clears the cookies (no failed request logged)", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockResolvedValue(upstream(401, '{"error":{}}', cleared)));
    const res = await POST(new Request("http://localhost:3000/api/v1/auth/renew", { method: "POST", headers: { cookie: "signed_in=1" } }));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.getSetCookie()).toEqual(cleared);
  });

  it("keeps the request id both ways, so a failed renewal can be found in the API's logs", async () => {
    const answer = upstream(401, '{"error":{}}', []);
    answer.headers.set("x-request-id", "req-42");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(answer);
    vi.stubGlobal("fetch", fetch);
    const res = await POST(
      new Request("http://localhost:3000/api/v1/auth/renew", {
        method: "POST",
        headers: { cookie: "signed_in=1", "x-request-id": "req-41" },
      }),
    );
    expect(new Headers(fetch.mock.calls[0]![1]!.headers).get("x-request-id")).toBe("req-41");
    expect(res.headers.get("x-request-id")).toBe("req-42");
  });

  it("a server error stays an error, cookies kept", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>().mockResolvedValue(upstream(500, '{"error":{}}', [])));
    const res = await POST(new Request("http://localhost:3000/api/v1/auth/renew", { method: "POST" }));
    expect(res.status).toBe(500);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("the API unreachable or too slow: 502 in the API's error shape, uncached, with the request id", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetch);
    const res = await POST(
      new Request("http://localhost:3000/api/v1/auth/renew", { method: "POST", headers: { "x-request-id": "req-7" } }),
    );
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).toBe("req-7");
    expect(await res.json()).toEqual({ error: expect.objectContaining({ code: "UPSTREAM_UNAVAILABLE", requestId: "req-7" }) });
    // Bounded: the call carries a timeout signal.
    const signal = fetch.mock.calls[0]![1]!.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(RENEW_TIMEOUT_MS).toBe(5_000);
  });

  it("a hung API is given up on after the timeout", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn<typeof globalThis.fetch>(
          (_url, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
        ),
      );
      const pending = POST(new Request("http://localhost:3000/api/v1/auth/renew", { method: "POST" }));
      await vi.advanceTimersByTimeAsync(RENEW_TIMEOUT_MS + 1);
      const res = await pending;
      expect(res.status).toBe(502);
      expect(res.headers.get("x-request-id")).toEqual(expect.any(String));
    } finally {
      vi.useRealTimers();
    }
  });
});
