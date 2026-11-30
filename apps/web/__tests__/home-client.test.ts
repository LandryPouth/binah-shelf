import { createApiClient, type HomeData } from "@binah/openapi-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getHome, HOME_FETCH_TIMEOUT_MS, HOME_REVALIDATE_S } from "@/lib/home";

const data: HomeData = { shelf: [], arrivals: { thisWeek: false, items: [] }, example: null, stores: [] };

type NextOptions = { revalidate?: number | false };
type Seen = { input: Request & { next?: NextOptions }; init?: RequestInit & { next?: NextOptions } };

/** A client whose fetch records exactly what it was called with, and answers `status`. */
function recordingClient(status = 200) {
  const calls: Seen[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input: input as Seen["input"], init: init as Seen["init"] });
    return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  };
  return { client: createApiClient("http://api.test", { fetch: fetch as typeof globalThis.fetch }), calls };
}

/**
 * The option as Next's patched fetch reads it (next/dist/server/lib/patch-fetch.js,
 * `getNextField`): `init.next`, otherwise the `next` of the Request passed as input.
 */
const nextField = ({ input, init }: Seen, field: keyof NextOptions) => init?.next?.[field] ?? input.next?.[field];

describe("getHome", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks Next to reuse the answer 60 s: next.revalidate reaches fetch", async () => {
    const { client, calls } = recordingClient();
    await expect(getHome(client)).resolves.toEqual(data);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.input.url).toBe("http://api.test/v1/home");
    expect(nextField(calls[0]!, "revalidate")).toBe(HOME_REVALIDATE_S);
    expect(HOME_REVALIDATE_S).toBe(60);
  });

  it("gives up after 3 s, so a slow API shows the error state instead of holding the page", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { client, calls } = recordingClient();
    await getHome(client);
    expect(timeout).toHaveBeenCalledWith(HOME_FETCH_TIMEOUT_MS);
    expect(HOME_FETCH_TIMEOUT_MS).toBe(3_000);
    // The Request follows the timeout's signal: aborting it aborts the call.
    expect(calls[0]!.input.signal).toBeInstanceOf(AbortSignal);
  });

  it("throws on a failed answer, naming the status", async () => {
    await expect(getHome(recordingClient(503).client)).rejects.toThrow(/status 503/);
  });
});
