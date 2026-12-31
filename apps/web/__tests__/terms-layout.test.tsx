import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/** Story 13-03: the root layout puts the acceptance step around every page. */
vi.mock("next/font/google", () => {
  const face = () => ({ variable: "" });
  return { Geist: face, Geist_Mono: face, Instrument_Serif: face };
});
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key, setRequestLocale: vi.fn() }));
vi.mock("@/lib/social-providers", () => ({ getSocialProviders: async () => [] }));
let termsAccepted: boolean | null = true;
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => (termsAccepted === null ? null : { id: "u1", termsAccepted, locale: "fr" }),
  canRefreshSession: async () => false,
}));

const { default: RootLayout } = await import("@/app/[locale]/layout");
const { TermsGate } = await import("@/components/legal/terms-gate");

/** The first element of `type` in a tree of elements not rendered yet. */
function find(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | null {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === type) return child as ReactElement<Record<string, unknown>>;
    const found = find(child.props.children, type);
    if (found) return found;
  }
  return null;
}

describe("the root layout", () => {
  it.each([
    ["an account that has not accepted", false, true],
    ["an account that has", true, false],
    ["a signed-out visitor", null, false],
  ] as const)("wraps the page in the acceptance step: %s", async (_label, accepted, needsTerms) => {
    termsAccepted = accepted;
    const page = <p>La page</p>;
    const tree = await RootLayout({ children: page, params: Promise.resolve({ locale: "fr" }) });
    const gate = find(tree, TermsGate);
    expect(gate?.props).toEqual({ needsTerms, children: page });
  });
});
