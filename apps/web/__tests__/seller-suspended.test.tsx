import { setViewport } from "@binah/ui/test/viewport";
import { render, screen } from "@testing-library/react";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-03: « Ma boutique » of a suspended shop says since when, why (as typed), and how to reach the team. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller" }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const pageLocale = vi.hoisted(() => ({ value: "fr" as "fr" | "en" }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: pageLocale.value, timeZone: "Africa/Douala" }),
  getLocale: async () => pageLocale.value,
  getTranslations: async (namespace: string) =>
    pageLocale.value === "en"
      ? createTranslator({ locale: "en", messages: enMessages, namespace: namespace as "storefront" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "storefront" }),
}));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ name: "Brice Mballa" }) }));

const REASON = "Vend des copies piratées — vu le 23 déc.";
const answers: Record<string, { status: number; data?: unknown }> = {};
const client = {
  GET: async (path: string) => {
    const answer = answers[path] ?? { status: 404 };
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: SellerPage } = await import("@/app/[locale]/(seller)/seller/page");

beforeEach(() => {
  pageLocale.value = "fr";
  for (const key of Object.keys(answers)) delete answers[key];
  answers["/v1/seller/store"] = { status: 404 };
  setViewport(390);
});

describe("« Ma boutique » of a suspended shop (story 10-03)", () => {
  it("shows reason and contact", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    renderWithIntl(await SellerPage());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre boutique est suspendue depuis le 24 déc.");
    expect(screen.getByText(`Raison donnée par Binah Shelf : ${REASON}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nous contacter" })).toHaveAttribute("href", "/help#contact");
    // No « create a shop » offer: the shop exists, it is suspended.
    expect(screen.queryByRole("link", { name: messages.storefront.none.action })).toBeNull();
  });

  it("on /en: the words in English, the reason as the owner typed it (never translated)", async () => {
    pageLocale.value = "en";
    setViewport(1440);
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Africa/Douala">
        {await SellerPage()}
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Your shop has been suspended since/);
    expect(screen.getByText(`Reason given by Binah Shelf: ${REASON}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/help#contact");
  });

  it("no shop and not suspended: the usual « no shop yet »", async () => {
    renderWithIntl(await SellerPage());
    expect(screen.getByRole("link", { name: messages.storefront.none.action })).toBeInTheDocument();
    expect(screen.queryByText(/suspendue/)).toBeNull();
  });
});
