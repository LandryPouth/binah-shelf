import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stand-ins: each wiring test checks that a piece is mounted where it must be, with
// what it must receive. The pieces themselves are tested in their own files.
const PrivateSection = vi.fn(({ children }: { section: string; children: ReactNode }) => <>{children}</>);
vi.mock("@/components/auth/private-section", () => ({ PrivateSection }));
const SessionRefresh = vi.fn(() => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));

const session = { user: null as unknown, renew: false };
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.user,
  canRefreshSession: async () => session.renew,
}));
vi.mock("next-intl/server", () => ({ getLocale: async () => "fr", getTranslations: async () => (key: string) => key }));
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font" });
  return { Geist: font, Geist_Mono: font, Instrument_Serif: font };
});
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/overlays/global-overlays", () => ({ GlobalOverlays: () => null }));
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
    const { default: Layout } = await import(`@/app/(reader)/${name}/layout`);
    const tree = Layout({ children: <p>page</p> }) as ReactElement<{ section: string; children: ReactNode }>;
    expect(tree.type).toBe(PrivateSection);
    expect(tree.props.section).toBe(section);
    expect(elements(tree.props.children).some((el) => el.type === "p")).toBe(true);
  });
});

describe("root layout: the quiet renewal is mounted on every page that can renew", () => {
  beforeEach(() => {
    session.user = null;
    session.renew = false;
  });

  it("a session to renew (access cookie gone, hint left): SessionRefresh is mounted", async () => {
    session.renew = true;
    const { default: RootLayout } = await import("@/app/layout");
    const tree = await RootLayout({ children: <p>page</p> });
    expect(elements(tree).some((el) => el.type === SessionRefresh)).toBe(true);
  });

  it("nothing to renew: no SessionRefresh, so no refresh request", async () => {
    const { default: RootLayout } = await import("@/app/layout");
    const tree = await RootLayout({ children: <p>page</p> });
    expect(elements(tree).some((el) => el.type === SessionRefresh)).toBe(false);
  });
});
