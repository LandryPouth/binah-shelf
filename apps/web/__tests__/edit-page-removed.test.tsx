import { screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/**
 * Story 10-04, criteria 2 and 7 (review round 4 P2): `/seller/books/{id}` (« Modifier ») on a copy
 * the owner removed renders « Retiré par Binah Shelf » with the reason and « Nous contacter », and
 * never sends the seller to the studio, even when the copy itself cannot be read.
 */
const redirect = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`redirect ${to}`); }));
vi.mock("next/navigation", () => ({ redirect, useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller/books/c" }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => "session-refresh" }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "studio" }),
}));

const COPY_ID = "00000000-0000-4000-8000-000000000201";
const REMOVAL = { reason: "photos d’un autre exemplaire", removedAt: "2026-12-14T09:30:00.000Z" };
const copy = { id: COPY_ID, state: "REMOVED", status: "REMOVED", book: { title: "Ville cruelle" }, removal: REMOVAL };

const server = vi.hoisted(() => ({ draftStatus: 409, copyStatus: 200 }));
const client = {
  POST: vi.fn(async () =>
    server.draftStatus === 409
      ? { data: undefined, error: { error: { code: "LISTING_REMOVED" } }, response: new Response(null, { status: 409 }) }
      : { data: { id: "22222222-2222-4222-8222-000000000201" }, response: new Response(null, { status: 200 }) },
  ),
  GET: vi.fn(async () =>
    server.copyStatus === 200
      ? { data: copy, response: new Response(null, { status: 200 }) }
      : { data: undefined, error: undefined, response: new Response(null, { status: server.copyStatus }) },
  ),
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: EditBookPage } = await import("@/app/[locale]/(seller)/seller/books/[id]/page");
const page = async () => renderWithIntl(await EditBookPage({ params: Promise.resolve({ id: COPY_ID, locale: "fr" }) }));

beforeEach(() => {
  server.draftStatus = 409;
  server.copyStatus = 200;
  client.GET.mockClear();
  redirect.mockClear();
});

describe("« Modifier » on a removed copy (story 10-04)", () => {
  it("shows why the copy was removed, with the reason and « Nous contacter », never the studio", async () => {
    await page();
    expect(screen.getByRole("heading", { name: "Binah Shelf a retiré « Ville cruelle » de la vente." })).toBeInTheDocument();
    expect(screen.getByText("Raison : photos d’un autre exemplaire")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nous contacter" })).toHaveAttribute("href", "/help#contact");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("a removed copy that cannot be read still never opens the studio", async () => {
    server.copyStatus = 404;
    await page();
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Ville cruelle/ })).toBeNull();
  });

  it("a copy on sale goes to its studio draft", async () => {
    server.draftStatus = 200;
    await expect(page()).rejects.toThrow(/redirect .*\/seller\/studio\//);
    expect(client.GET).not.toHaveBeenCalled();
  });
});
