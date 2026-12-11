import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins: each wiring test checks that a piece is mounted where it must be, with
// what it must receive. The pieces themselves are tested in their own files.
const PrivateSection = vi.fn(({ children }: { section: string; children: ReactNode }) => <>{children}</>);
vi.mock("@/components/auth/private-section", () => ({ PrivateSection }));
const SessionRefresh = vi.fn(() => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const session = { user: null as unknown, renew: false };
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.user,
  canRefreshSession: async () => session.renew,
}));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => {},
}));
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font" });
  return { Geist: font, Geist_Mono: font, Instrument_Serif: font };
});
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/overlays/global-overlays", () => ({ GlobalOverlays: () => null }));
vi.mock("@/lib/social-providers", () => ({ getSocialProviders: async () => [] }));
vi.mock("@binah/ui/components/sonner", () => ({ Toaster: () => null }));

const { routes } = await import("@/lib/navigation");

/** Every element of a server component's returned tree, depth first. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
}

describe("private sections: each layout puts its pages behind the session gate", () => {
  it.each([
    ["cart", routes.cart],
    ["account", routes.account],
    ["shelf", routes.shelf],
    ["orders", routes.orders],
  ] as const)("/%s renders its pages inside PrivateSection for that section", async (name, section) => {
    const { default: Layout } = await import(`@/app/[locale]/(reader)/${name}/layout`);
    const tree = Layout({ children: <p>page</p> }) as ReactElement<{ section: string; children: ReactNode }>;
    expect(tree.type).toBe(PrivateSection);
    expect(tree.props.section).toBe(section);
    expect(elements(tree.props.children).some((el) => el.type === "p")).toBe(true);
  });
});

describe("root layout in its language (story 12-01)", () => {
  beforeEach(() => {
    session.user = null;
    session.renew = false;
  });

  it("<html lang> is the page's language: fr on /fr/…, en on /en/…; another first segment is not a page", async () => {
    const { default: RootLayout } = await import("@/app/[locale]/layout");
    for (const locale of ["fr", "en"]) {
      const tree = (await RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale }) })) as ReactElement<{ lang: string }>;
      expect(tree.type).toBe("html");
      expect(tree.props.lang).toBe(locale);
    }
    await expect(RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale: "de" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("link previews say the page's language", async () => {
    const { generateMetadata } = await import("@/app/[locale]/layout");
    expect((await generateMetadata({ params: Promise.resolve({ locale: "en" }) })).openGraph).toEqual({ locale: "en_GB" });
    expect((await generateMetadata({ params: Promise.resolve({ locale: "fr" }) })).openGraph).toEqual({ locale: "fr_FR" });
  });

  it("a signed-in reader's page lines its language up with the account (LocaleSync); a visitor's does not", async () => {
    const { LocaleSync } = await import("@/components/shell/locale-sync");
    const { default: RootLayout } = await import("@/app/[locale]/layout");
    const visitor = await RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale: "en" }) });
    expect(elements(visitor).some((el) => el.type === LocaleSync)).toBe(false);
    session.user = { id: "u1", name: "Aïcha", email: "a@b.c", role: "READER", emailVerified: true, locale: "fr" };
    const reader = await RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale: "en" }) });
    const sync = elements(reader).find((el) => el.type === LocaleSync) as ReactElement<Record<string, unknown>> | undefined;
    expect(sync?.props).toEqual({ userId: "u1", accountLocale: "fr", pageLocale: "en" });
  });
});

describe("root layout: the quiet renewal is mounted on every page that can renew", () => {
  beforeEach(() => {
    session.user = null;
    session.renew = false;
  });

  it("a session to renew (access cookie gone, hint left): SessionRefresh is mounted", async () => {
    session.renew = true;
    const { default: RootLayout } = await import("@/app/[locale]/layout");
    const tree = await RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale: "fr" }) });
    expect(elements(tree).some((el) => el.type === SessionRefresh)).toBe(true);
  });

  it("nothing to renew: no SessionRefresh, so no refresh request", async () => {
    const { default: RootLayout } = await import("@/app/[locale]/layout");
    const tree = await RootLayout({ children: <p>page</p>, params: Promise.resolve({ locale: "fr" }) });
    expect(elements(tree).some((el) => el.type === SessionRefresh)).toBe(false);
  });
});
