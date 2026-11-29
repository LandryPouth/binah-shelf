import { fireEvent, screen, waitFor } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

// Stand-ins: each wiring test checks that a piece is mounted where it must be, with
// what it must receive. The pieces themselves are tested in their own files.
const PrivateSection = vi.fn(({ children }: { section: string; children: ReactNode }) => <>{children}</>);
vi.mock("@/components/auth/private-section", () => ({ PrivateSection }));
const SessionRefresh = vi.fn(() => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const signOut = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/session-client", () => ({ signOut: () => signOut() }));
const toast = { info: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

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

describe("SignOutButton", () => {
  beforeEach(() => {
    signOut.mockReset();
    router.replace.mockReset();
    router.refresh.mockReset();
    toast.info.mockReset();
    toast.error.mockReset();
  });

  it("signed out: a toast, then the home page rendered signed out", async () => {
    signOut.mockResolvedValue(true);
    const { SignOutButton } = await import("@/components/auth/sign-out-button");
    renderWithIntl(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("the sign-out failed: an error toast, the reader stays, the button works again", async () => {
    signOut.mockResolvedValue(false);
    const { SignOutButton } = await import("@/components/auth/sign-out-button");
    renderWithIntl(<SignOutButton />);
    const button = screen.getByRole("button", { name: "Se déconnecter" });
    fireEvent.click(button);
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(router.replace).not.toHaveBeenCalled();
    expect(button).toBeEnabled();
  });
});
