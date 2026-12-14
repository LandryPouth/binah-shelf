import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loader } from "./top-loader-mock";

const push = vi.fn();
const replace = vi.fn();
// Next's router is one object for the page's life: the mock hands the same one each render.
const nextRouter = { push, replace, refresh: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => nextRouter, usePathname: () => "/fr" }));

const { UrlLocaleProvider, useRouter } = await import("@/i18n/navigation");
const { useRefreshWithLoading, useTrackLoading } = await import("@/lib/loading");

const inFrench = ({ children }: { children: ReactNode }) => <UrlLocaleProvider locale="fr">{children}</UrlLocaleProvider>;

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  loader.start.mockReset();
  loader.done.mockReset();
});

describe("the app router lights the top bar (story 16-02)", () => {
  it("push: the bar starts first, then the page in the page's language", () => {
    const { result } = renderHook(() => useRouter(), { wrapper: inFrench });
    result.current.push("/books/x");
    expect(push).toHaveBeenCalledWith("/fr/books/x");
    expect(loader.start).toHaveBeenCalledTimes(1);
    expect(loader.start.mock.invocationCallOrder[0]!).toBeLessThan(push.mock.invocationCallOrder[0]!);
  });

  it("replace to another language (the language switch): the bar starts, the prefixed address goes as it is", () => {
    const { result } = renderHook(() => useRouter(), { wrapper: inFrench });
    result.current.replace("/en/search?q=amal", { scroll: false });
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal", { scroll: false });
    expect(loader.start.mock.invocationCallOrder[0]!).toBeLessThan(replace.mock.invocationCallOrder[0]!);
  });

  it("the router stays the same object across renders (effects that depend on it do not run again)", () => {
    const { result, rerender } = renderHook(() => useRouter(), { wrapper: inFrench });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("trackLoading around an action (story 16-02)", () => {
  it("a resolved action: start, then done, and the value comes back", async () => {
    const { result } = renderHook(() => useTrackLoading());
    let value: number | undefined;
    await act(async () => {
      value = await result.current(Promise.resolve(7));
    });
    expect(value).toBe(7);
    expect(loader.start).toHaveBeenCalledTimes(1);
    expect(loader.done).toHaveBeenCalledTimes(1);
    expect(loader.start.mock.invocationCallOrder[0]!).toBeLessThan(loader.done.mock.invocationCallOrder[0]!);
  });

  it("a rejected action: the bar still finishes, and the rejection reaches the caller", async () => {
    const { result } = renderHook(() => useTrackLoading());
    const failure = new Error("refused");
    await expect(result.current(Promise.reject(failure))).rejects.toBe(failure);
    expect(loader.start).toHaveBeenCalledTimes(1);
    expect(loader.done).toHaveBeenCalledTimes(1);
  });
});

describe("a refresh after an action keeps the bar until the new page (story 16-02, review round 1)", () => {
  it("start, then Next's refresh inside a transition, then done once it has rendered", () => {
    nextRouter.refresh.mockReset();
    const { result } = renderHook(() => useRefreshWithLoading(), { wrapper: inFrench });
    act(() => result.current());
    expect(nextRouter.refresh).toHaveBeenCalledTimes(1);
    expect(loader.start).toHaveBeenCalledTimes(1);
    expect(loader.done).toHaveBeenCalledTimes(1);
    expect(loader.start.mock.invocationCallOrder[0]!).toBeLessThan(nextRouter.refresh.mock.invocationCallOrder[0]!);
    expect(nextRouter.refresh.mock.invocationCallOrder[0]!).toBeLessThan(loader.done.mock.invocationCallOrder[0]!);
  });
});
