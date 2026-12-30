import { act, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COVER_POLL_MS, EditionCover, useEditionCover } from "@/components/seller/edition-cover";
import { coverImageOf } from "@/lib/edition-covers";
import { renderWithIntl } from "./intl";

/** Story 15-08: the cover fetched in the background, asked again while PENDING, then LATER. */

const ISBN = "9781544512273";
const PREVIEW = `/v1/seller/editions/cover/preview?isbn=${ISBN}`;
let lookups: string[] = [];
let states: string[] = [];
/** What `/cover/state` answers, in order; the last one repeats. */
let stateAnswers: unknown[] = [];
/** What `/cover` answers, in order; the last one repeats. */
let lookupAnswers: unknown[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  lookups = [];
  states = [];
  stateAnswers = [{ status: "PENDING", url: null, previewUrl: null }];
  lookupAnswers = [{ status: "PENDING", url: null, previewUrl: null }];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = input as string;
    if (url.startsWith("/api/v1/seller/editions/cover/state?")) {
      states.push(url);
      const answer = stateAnswers.length > 1 ? stateAnswers.shift() : stateAnswers[0];
      return answer === "error" ? new Response("socket hang up", { status: 500 }) : Response.json(answer);
    }
    if (url.startsWith("/api/v1/seller/editions/cover?")) {
      lookups.push(url);
      return Response.json(lookupAnswers.length > 1 ? lookupAnswers.shift() : lookupAnswers[0]);
    }
    return new Response(null, { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Lets the pending fetches answer, then moves the clock by `ms`. */
async function wait(ms: number) {
  // Step by step: each answer re-renders, and the next turn's timer is set by that render.
  for (let left = ms; left >= 0; left -= 1_000) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(left, 1_000));
    });
    if (left <= 1_000) break;
  }
}

describe("useEditionCover while the cover is fetched (story 15-08)", () => {
  it("PENDING with the photos step open: asked again every 4 s, never queued again, FOUND with the held image once fetched", async () => {
    stateAnswers = [
      { status: "PENDING", url: null, previewUrl: null },
      { status: "FOUND", url: null, previewUrl: PREVIEW },
    ];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    expect(result.current).toMatchObject({ status: "PENDING" });
    await wait(COVER_POLL_MS.open - 1);
    expect(states).toHaveLength(0);
    await wait(1);
    expect(states).toEqual([`/api/v1/seller/editions/cover/state?isbn=${ISBN}`]);
    expect(result.current).toMatchObject({ status: "PENDING" });
    await wait(COVER_POLL_MS.open);
    expect(result.current).toEqual({ status: "FOUND", url: null, previewUrl: PREVIEW });
    expect(coverImageOf(result.current as never)).toBe(`/api${PREVIEW}`);
    // FOUND: no more asking; the lookup itself (which may queue) was sent once.
    await wait(COVER_POLL_MS.closed * 2);
    expect(states).toHaveLength(2);
    expect(lookups).toHaveLength(1);
  });

  it("the photos step closed: every 15 s; still PENDING after 3 minutes: LATER and no more asking", async () => {
    const { result } = renderHook(() => useEditionCover(ISBN, false));
    await wait(0);
    await wait(COVER_POLL_MS.open);
    expect(states).toHaveLength(0);
    await wait(COVER_POLL_MS.closed - COVER_POLL_MS.open);
    expect(states).toHaveLength(1);
    await wait(COVER_POLL_MS.for);
    expect(result.current).toEqual({ status: "LATER" });
    const asked = states.length;
    expect(asked).toBeLessThanOrEqual(COVER_POLL_MS.for / COVER_POLL_MS.closed);
    await wait(COVER_POLL_MS.for);
    expect(states).toHaveLength(asked);
  });

  it.each([
    ["found meanwhile", { status: "FOUND", url: null, previewUrl: PREVIEW }, { status: "FOUND", url: null, previewUrl: PREVIEW }],
    ["still being fetched", { status: "PENDING", url: null, previewUrl: null }, { status: "LATER" }],
    ["not answering", "error", { status: "LATER" }],
  ])("a timer firing late (locked phone), the cover %s: the server is asked once more first", async (_name, reply, expected) => {
    stateAnswers = [reply];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    vi.setSystemTime(Date.now() + COVER_POLL_MS.for * 2);
    await wait(COVER_POLL_MS.open);
    expect(states).toHaveLength(1);
    expect(result.current).toEqual(expected);
    await wait(COVER_POLL_MS.closed);
    expect(states).toHaveLength(1);
  });

  it("a poll that fails (a proxy error) keeps PENDING and asks again at the next turn", async () => {
    stateAnswers = ["error", { status: "FOUND", url: null, previewUrl: PREVIEW }];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    await wait(COVER_POLL_MS.open);
    expect(states).toHaveLength(1);
    expect(result.current).toMatchObject({ status: "PENDING" });
    await wait(COVER_POLL_MS.open);
    expect(result.current).toEqual({ status: "FOUND", url: null, previewUrl: PREVIEW });
  });

  it("the fetch failed twice meanwhile: UNKNOWN with « Réessayer », which looks it up again (and queues it)", async () => {
    stateAnswers = [{ status: "UNKNOWN", url: null, previewUrl: null }];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    await wait(COVER_POLL_MS.open);
    expect(result.current).toMatchObject({ status: "UNKNOWN" });
    act(() => (result.current as { retry: () => void }).retry());
    await wait(0);
    expect(lookups).toHaveLength(2);
  });

  const UNKNOWN = { status: "UNKNOWN", url: null, previewUrl: null };
  const PENDING = { status: "PENDING", url: null, previewUrl: null };

  it("« Réessayer » after a failed fetch: the lookup says the failure once and queues it, the studio shows the wait, then the cover", async () => {
    lookupAnswers = [PENDING, UNKNOWN];
    stateAnswers = [UNKNOWN, PENDING, PENDING, { status: "FOUND", url: null, previewUrl: PREVIEW }];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    await wait(COVER_POLL_MS.open);
    expect(result.current).toMatchObject({ status: "UNKNOWN" });
    act(() => (result.current as { retry: () => void }).retry());
    await wait(0);
    expect(result.current).toMatchObject({ status: "PENDING" });
    await wait(COVER_POLL_MS.open);
    expect(result.current).toMatchObject({ status: "PENDING" });
    await wait(COVER_POLL_MS.open);
    expect(result.current).toEqual({ status: "FOUND", url: null, previewUrl: PREVIEW });
    // One lookup per « Réessayer »: only it may queue.
    expect(lookups).toHaveLength(2);
  });

  it("« Réessayer » when nothing could be queued: still not known, with « Réessayer »; a first lookup's failure is said as it is", async () => {
    lookupAnswers = [UNKNOWN];
    stateAnswers = [UNKNOWN];
    const { result } = renderHook(() => useEditionCover(ISBN, true));
    await wait(0);
    expect(result.current).toMatchObject({ status: "UNKNOWN" });
    expect(states).toHaveLength(0);
    act(() => (result.current as { retry: () => void }).retry());
    await wait(0);
    expect(result.current).toMatchObject({ status: "UNKNOWN", retry: expect.any(Function) });
    await wait(COVER_POLL_MS.closed);
    expect(states).toHaveLength(1);
  });
});

describe("the cover box while the cover is fetched (story 15-08)", () => {
  it("PENDING: a skeleton in the cover's place, the sentence said politely, the box already offered", () => {
    renderWithIntl(<EditionCover id="c" lookup={{ status: "PENDING", url: null, previewUrl: null }} use onUse={() => {}} />);
    const line = screen.getByText("Recherche de la couverture… Vous pouvez continuer.");
    expect(line).toHaveAttribute("aria-live", "polite");
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Utiliser cette couverture" })).toBeChecked();
  });

  it("LATER: « ajoutez une photo pour publier maintenant »; FOUND and held: the image from our own API", () => {
    const { unmount } = renderWithIntl(<EditionCover id="c" lookup={{ status: "LATER" }} use onUse={() => {}} />);
    expect(screen.getByText("La couverture arrive plus tard ; ajoutez une photo pour publier maintenant.")).toBeInTheDocument();
    unmount();
    renderWithIntl(<EditionCover id="c" lookup={{ status: "FOUND", url: null, previewUrl: PREVIEW }} use onUse={() => {}} />);
    expect(screen.getByRole("img", { name: "Couverture de l'édition trouvée pour cet ISBN" })).toHaveAttribute("src", `/api${PREVIEW}`);
    expect(screen.queryByText("Recherche de la couverture… Vous pouvez continuer.")).not.toBeInTheDocument();
  });
});
