import { render } from "@testing-library/react";
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 13-03, review round 1: an account that has not accepted is answered 403 by every private
 * route, so no page reads anything of its own behind the step, and a page reached without the root
 * layout being read again (a soft navigation after the version rose) asks for it to be.
 */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/shelf", redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  getFormatter: async () => ({}),
  getLocale: async () => "fr",
  setRequestLocale: vi.fn(),
}));
const user = { id: "u1", name: "Aïcha Ngono", email: "a@example.com", role: "READER", emailVerified: true, locale: "fr", termsAccepted: false };
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user }),
  getSessionUser: async () => user,
  canRefreshSession: async () => false,
}));
const get = vi.fn(async (path: string) => {
  // The public list of requests is the only read left: everything of the account's is refused.
  if (path === "/v1/requests") return { data: { items: [], nextCursor: null, counts: { found: 0 } }, response: new Response() };
  return { data: undefined, response: new Response(null, { status: 403 }) };
});
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({ GET: get }) }));

const { TermsPending } = await import("@/components/legal/terms-pending");

const params = Promise.resolve({ ref: "BNH-1212-0001", locale: "fr" });
const searchParams = Promise.resolve({});
const pages = [
  ["/account", () => import("@/app/[locale]/(reader)/account/page")],
  ["/shelf", () => import("@/app/[locale]/(reader)/shelf/page")],
  ["/cart", () => import("@/app/[locale]/(reader)/cart/page")],
  ["/checkout", () => import("@/app/[locale]/(reader)/checkout/page")],
  ["/orders", () => import("@/app/[locale]/(reader)/orders/page")],
  ["/orders/<ref>", () => import("@/app/[locale]/(reader)/orders/[ref]/page")],
  ["/orders/<ref>/dispute", () => import("@/app/[locale]/(reader)/orders/[ref]/dispute/page")],
  ["/sell/onboarding", () => import("@/app/[locale]/(onboarding)/sell/onboarding/page")],
] as const;

beforeEach(() => {
  refresh.mockClear();
  get.mockClear();
});

describe("the account's own pages, before the terms are accepted", () => {
  it.each(pages)("%s reads nothing and leaves the screen to the step", async (_path, load) => {
    const page = (await load()).default as (props: unknown) => Promise<ReactNode>;
    const element = await page({ params, searchParams });
    expect(isValidElement(element) && element.type).toBe(TermsPending);
    expect(get).not.toHaveBeenCalled();
  });

  it("asks for the layout to be read again, so the step shows after a soft navigation", () => {
    const view = render(<TermsPending />);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(view.container.firstElementChild).toHaveClass("min-h-svh");
  });

  it("/requests, a public page, reads the public list only, never the reader's own", async () => {
    const page = (await import("@/app/[locale]/(reader)/requests/page")).default;
    await page();
    expect(get.mock.calls.map(([path]) => path)).toEqual(["/v1/requests"]);
  });
});
