import { render, screen } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

// The page reads `/v1/me` and `/v1/me/sessions` with the visitor's cookies and hands the
// view its props: the view is a stand-in here, its own file tests it.
const AccountView = vi.fn((_props: unknown) => null);
vi.mock("@/components/account/my-account/account-view", () => ({ AccountView }));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const sessionUser = { id: "u-1", role: "READER" };
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: sessionUser }) }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Africa/Douala" }),
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "myAccount" }),
}));

type Answer = { status: number; data?: unknown };
const answers: Record<string, Answer> = {};
vi.mock("@/lib/api", () => ({
  visitorApi: async () => ({
    GET: async (path: string) => {
      const answer = answers[path]!;
      return { data: answer.data, response: new Response(null, { status: answer.status }) };
    },
  }),
}));

const { default: AccountPage } = await import("@/app/[locale]/(reader)/account/page");
const { default: AccountLoading } = await import("@/app/[locale]/(reader)/account/loading");

const ME = {
  id: "u-1",
  name: "Aïcha Ngono",
  email: "aicha@example.com",
  emailVerified: true,
  hasPassword: true,
  providers: [],
  memberSince: "2026-03-04T10:00:00.000Z",
};
const HOUR = 60 * 60 * 1000;
const NOTIFICATIONS = { phone: null, consent: null, optedOut: false, kinds: [] };

/** The props the page gave the view, found in its tree. */
function viewProps(tree: unknown): { devices: unknown; notifications: unknown; sellLabel: string; sellHref: string } {
  const stack = [tree];
  while (stack.length) {
    const node = stack.pop();
    if (Array.isArray(node)) stack.push(...node);
    else if (isValidElement(node)) {
      const element = node as ReactElement<{ children?: unknown }>;
      if (element.type === AccountView) return element.props as ReturnType<typeof viewProps>;
      stack.push(element.props.children);
    }
  }
  throw new Error("no AccountView in the page");
}

describe("/account page", () => {
  beforeEach(() => {
    answers["/v1/me"] = { status: 200, data: ME };
    answers["/v1/me/notifications"] = { status: 200, data: NOTIFICATIONS };
  });

  it("« Cet appareil » reads « maintenant », however long ago its tokens last renewed", async () => {
    const old = new Date(Date.now() - 3 * HOUR).toISOString();
    answers["/v1/me/sessions"] = {
      status: 200,
      data: [
        { id: "s-other", device: "Firefox · Windows", lastUsedAt: old, createdAt: old, current: false },
        { id: "s-this", device: "Chrome · Android", lastUsedAt: old, createdAt: old, current: true },
      ],
    };
    const { devices } = viewProps(await AccountPage());
    expect(devices).toEqual([
      { id: "s-this", device: "Chrome · Android", lastUsed: null, current: true },
      { id: "s-other", device: "Firefox · Windows", lastUsed: "il y a 3 heures", current: false },
    ]);
  });

  it("the device list failing leaves the rest of the page: devices null, its own error state", async () => {
    answers["/v1/me/sessions"] = { status: 500 };
    const { devices } = viewProps(await AccountPage());
    expect(devices).toBeNull();
  });

  it("« Ce qu’on vous envoie » is read with the visitor's cookies; failing, it is null (its own error state), the page still renders (story 11-03)", async () => {
    answers["/v1/me/sessions"] = { status: 200, data: [] };
    expect(viewProps(await AccountPage()).notifications).toEqual(NOTIFICATIONS);
    answers["/v1/me/notifications"] = { status: 500 };
    expect(viewProps(await AccountPage()).notifications).toBeNull();
  });

  it("a seller whose shop is approved goes to the seller space, a reader to « Ouvrir ma boutique » (story 16-04)", async () => {
    answers["/v1/me/sessions"] = { status: 200, data: [] };
    expect(viewProps(await AccountPage())).toMatchObject({ sellLabel: "Ouvrir ma boutique sur Binah Shelf", sellHref: "/sell/onboarding" });
    sessionUser.role = "SELLER";
    try {
      expect(viewProps(await AccountPage())).toMatchObject({ sellLabel: "Aller à mon espace vendeur", sellHref: "/seller" });
      // An ADMIN enters the seller space too (review 16-04), never « Ouvrir ma boutique ».
      sessionUser.role = "ADMIN";
      expect(viewProps(await AccountPage())).toMatchObject({ sellLabel: "Aller à mon espace vendeur", sellHref: "/seller" });
    } finally {
      sessionUser.role = "READER";
    }
  });

  it("a 401 on either call (a token that does not name its session included) renews first", async () => {
    answers["/v1/me/sessions"] = { status: 401 };
    const tree = (await AccountPage()) as ReactElement;
    expect(tree.type).toBe(SessionRefresh);
  });

  it("the account itself failing is the page's error", async () => {
    answers["/v1/me"] = { status: 500 };
    answers["/v1/me/sessions"] = { status: 200, data: [] };
    await expect(AccountPage()).rejects.toThrow(/\/v1\/me answered 500/);
  });
});

describe("/account loading", () => {
  it("draws the page's shape while it loads, and says so to screen readers", async () => {
    render(await AccountLoading());
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de votre compte…");
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(5);
  });
});
