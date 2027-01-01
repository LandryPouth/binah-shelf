import { render } from "@testing-library/react";
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 13-03, review round 1: an account that has not accepted is answered 403 by every private
 * route, so no page reads anything of its own behind the step, and a page reached without the root
 * layout being read again (a soft navigation after the version rose) asks for it to be.
 */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/shelf",
  redirect: vi.fn(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  getFormatter: async () => ({}),
  getLocale: async () => "fr",
  setRequestLocale: vi.fn(),
}));
const user = { id: "u1", name: "Aïcha Ngono", email: "a@example.com", role: "READER", emailVerified: true, locale: "fr", termsAccepted: false };
// Who is signed in, for the seller space and the guichet (review round 2); the reader's own pages use `user`.
let current: Omit<typeof user, "role"> & { role: string } = user;
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user }),
  requireAdmin: async () => ({ kind: "hidden" }),
  getSessionUser: async () => current,
  canRefreshSession: async () => false,
}));
const get = vi.fn(async (path: string) => {
  // The public list of requests is the only read left: everything of the account's is refused.
  if (path === "/v1/requests") return { data: { items: [], nextCursor: null, counts: { found: 0 } }, response: new Response() };
  return { data: undefined, response: new Response(null, { status: 403 }) };
});
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({ GET: get }) }));

const { TermsPending } = await import("@/components/legal/terms-pending");

const params = Promise.resolve({ ref: "BNH-1212-0001", id: "00000000-0000-4000-8000-0000000000d1", draftId: "00000000-0000-4000-8000-0000000000e1", locale: "fr" });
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

const sellerPages = [
  ["/seller", () => import("@/app/[locale]/(seller)/seller/page")],
  ["/seller/books", () => import("@/app/[locale]/(seller)/seller/books/page")],
  ["/seller/books/new", () => import("@/app/[locale]/(seller)/seller/books/new/page")],
  ["/seller/books/<id>", () => import("@/app/[locale]/(seller)/seller/books/[id]/page")],
  ["/seller/money", () => import("@/app/[locale]/(seller)/seller/money/page")],
  ["/seller/ratings", () => import("@/app/[locale]/(seller)/seller/ratings/page")],
  ["/seller/orders", () => import("@/app/[locale]/(seller)/seller/orders/page")],
  ["/seller/orders/<ref>", () => import("@/app/[locale]/(seller)/seller/orders/[ref]/page")],
  ["/seller/requests", () => import("@/app/[locale]/(seller)/seller/requests/page")],
  ["/seller/settings", () => import("@/app/[locale]/(seller)/seller/settings/page")],
  ["/seller/studio/<draft>", () => import("@/app/[locale]/(seller)/seller/studio/[draftId]/page")],
] as const;
const adminPages = [
  ["/admin", () => import("@/app/[locale]/(admin)/admin/page")],
  ["/admin/catalogue", () => import("@/app/[locale]/(admin)/admin/catalogue/page")],
  ["/admin/disputes", () => import("@/app/[locale]/(admin)/admin/disputes/page")],
  ["/admin/disputes/<id>", () => import("@/app/[locale]/(admin)/admin/disputes/[id]/page")],
  ["/admin/ideas", () => import("@/app/[locale]/(admin)/admin/ideas/page")],
  ["/admin/journal", () => import("@/app/[locale]/(admin)/admin/journal/page")],
  ["/admin/orders", () => import("@/app/[locale]/(admin)/admin/orders/page")],
  ["/admin/orders/<ref>", () => import("@/app/[locale]/(admin)/admin/orders/[ref]/page")],
  ["/admin/settings", () => import("@/app/[locale]/(admin)/admin/settings/page")],
  ["/admin/translation", () => import("@/app/[locale]/(admin)/admin/translation/page")],
] as const;

type Page = (props: unknown) => Promise<ReactNode>;
const open = async (load: () => Promise<{ default: unknown }>) => ((await load()).default as Page)({ params, searchParams });
const leftToTheStep = (element: ReactNode) => isValidElement(element) && element.type === TermsPending;

beforeEach(() => {
  refresh.mockClear();
  get.mockClear();
  current = user;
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

/**
 * Review round 2: the layouts of the seller space and of the guichet do not run again on a soft
 * navigation either, so each of their pages asks for itself. `get` has no `POST`: a page that
 * opened a draft before asking would fail here.
 */
describe("the seller space and the guichet, before the terms are accepted", () => {
  it.each(sellerPages)("%s, a bookseller: reads nothing and leaves the screen to the step", async (_path, load) => {
    current = { ...user, role: "SELLER" };
    expect(leftToTheStep(await open(load))).toBe(true);
    expect(get).not.toHaveBeenCalled();
  });

  it.each([...sellerPages, ...adminPages])("%s, an admin with a confirmed address: the same", async (_path, load) => {
    current = { ...user, role: "ADMIN" };
    expect(leftToTheStep(await open(load))).toBe(true);
    expect(get).not.toHaveBeenCalled();
  });

  /** Anyone else gets what the page gave before: nothing tells them a guichet page exists. */
  it.each(adminPages)("%s, anyone else: never the step", async (_path, load) => {
    for (const other of [user, { ...user, role: "SELLER" }, { ...user, role: "ADMIN", emailVerified: false }]) {
      current = other;
      // These reads are refused to them: the page is empty (or its static frame), as before.
      expect(leftToTheStep(await open(load).catch(() => null))).toBe(false);
    }
  });

  it("the guichet's layout: the step for a confirmed admin, the site's 404 for anyone else", async () => {
    const layout = (await import("@/app/[locale]/(admin)/admin/layout")).default;
    current = { ...user, role: "ADMIN" };
    expect(leftToTheStep(await layout({ children: <p /> }))).toBe(true);
    for (const other of [user, { ...user, role: "SELLER" }, { ...user, role: "ADMIN", emailVerified: false }]) {
      current = other;
      await expect(layout({ children: <p /> })).rejects.toThrow("NEXT_NOT_FOUND");
    }
    // An accepted admin the gate refused for another reason: the 404 too.
    current = { ...user, role: "ADMIN", termsAccepted: true };
    await expect(layout({ children: <p /> })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(get).not.toHaveBeenCalled();
  });
});
