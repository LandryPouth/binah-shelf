import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-04: « Catalogue » of the guichet, `/admin/catalogue`. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/catalogue",
}));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => "session-refresh" }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminCatalogue" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const VILLE = {
  id: "0c0c0c0c-0000-4000-8000-000000000001",
  status: "PUBLISHED",
  title: "Ville cruelle",
  author: "Mongo Beti",
  bookSlug: "ville-cruelle",
  shopName: "Feuillets",
  shopSlug: "feuillets",
  condition: "GOOD",
  priceXaf: 4300,
  photoUrl: "https://res.cloudinary.com/binah/image/upload/v1/listings/ville.jpg",
  removal: null,
};
const BOY = { ...VILLE, id: "0c0c0c0c-0000-4000-8000-000000000002", title: "Une vie de boy", author: "Ferdinand Oyono", bookSlug: "une-vie-de-boy", photoUrl: null };
const REMOVED = { ...BOY, status: "REMOVED", removal: { reason: "photos d’un autre exemplaire", removedAt: "2026-12-14T09:30:00.000Z" } };

const server = vi.hoisted(() => ({ status: 200 }));
const client = {
  GET: async () => (server.status === 200 ? { data: { items: [VILLE, BOY], nextCursor: null }, response: new Response(null, { status: 200 }) } : { data: undefined, response: new Response(null, { status: server.status }) }),
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: CataloguePage } = await import("@/app/[locale]/(admin)/admin/catalogue/page");
const { removalReasonFits } = await import("@/lib/admin-listings");

type Call = { url: string; method: string; body: unknown };
const calls: Call[] = [];
let listed: unknown[] = [VILLE];
let actionReply: () => Response = () => Response.json({ id: VILLE.id, status: "REMOVED" });

beforeEach(() => {
  calls.length = 0;
  server.status = 200;
  listed = [VILLE];
  actionReply = () => Response.json({ id: VILLE.id, status: "REMOVED" });
  for (const fn of Object.values(toast)) fn.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      calls.push({ url: input, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
      if ((init?.method ?? "GET") === "GET") return Response.json({ items: listed, nextCursor: null });
      return actionReply();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const page = async () => renderWithIntl(await CataloguePage());
const lists = () => calls.filter((c) => c.method === "GET").map((c) => c.url);

describe("« Catalogue » (story 10-04)", () => {
  it("search and remove", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    expect(screen.getByRole("heading", { level: 1, name: "Catalogue" })).toBeInTheDocument();
    // The server's first page: no request from the browser yet.
    const row = screen.getByText("Ville cruelle · Mongo Beti").closest("li")!;
    expect(within(row).getByText("Feuillets · Bon état · 4 300 F")).toBeInTheDocument();
    const see = within(row).getByRole("link", { name: "Voir « Ville cruelle » chez Feuillets sur la fiche du livre (nouvel onglet)" });
    expect(see).toHaveAttribute("target", "_blank");
    expect(see.getAttribute("href")).toMatch(/\/books\/ville-cruelle\?listing=0c0c0c0c-0000-4000-8000-000000000001$/);
    // No photo: the generated spine, never a fake picture.
    expect(screen.getByText("Une vie de boy · Ferdinand Oyono").closest("li")!.querySelector("img")).toBeNull();
    expect(lists()).toEqual([]);

    // The search waits for a pause in typing, then reads the list again.
    fireEvent.change(screen.getByRole("searchbox", { name: "Chercher un exemplaire" }), { target: { value: "ville" } });
    await waitFor(() => expect(lists()).toEqual(["/api/v1/admin/listings?status=online&q=ville"]));

    await user.click(await screen.findByRole("button", { name: "Retirer « Ville cruelle » de Feuillets" }));
    const alert = await screen.findByRole("alertdialog", { name: "Retirer « Ville cruelle » ?" });
    expect(alert).toHaveAttribute("data-overlay-mode", "alert");
    // A reason too short: said under the field, nothing sent, the dialog stays.
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "abcd");
    await user.click(within(alert).getByRole("button", { name: "Retirer" }));
    expect(within(alert).getByRole("alert")).toHaveTextContent("Écrivez au moins 5 caractères.");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await user.clear(within(alert).getByRole("textbox", { name: "Raison" }));
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "  photos d’un autre   exemplaire");
    await user.click(within(alert).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Ville cruelle » est retiré de la vente."));
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { url: `/api/v1/admin/listings/${VILLE.id}/remove`, method: "POST", body: { reason: "photos d’un autre exemplaire" } },
    ]);
    // The list is read again, under the same search.
    await waitFor(() => expect(lists()).toHaveLength(2));
  });

  it("restoring on a phone: the reason in a bottom drawer", async () => {
    setViewport(390);
    const user = userEvent.setup();
    listed = [REMOVED];
    actionReply = () => Response.json({ id: REMOVED.id, status: "PUBLISHED" });
    await page();
    await user.click(screen.getByRole("radio", { name: "Retirés" }));
    await waitFor(() => expect(lists()).toEqual(["/api/v1/admin/listings?status=removed"]));
    const row = (await screen.findByText("Une vie de boy · Ferdinand Oyono")).closest("li")!;
    expect(within(row).getByText("Retiré le 14 déc. : photos d’un autre exemplaire")).toBeInTheDocument();
    // A removed copy has no book page to see.
    expect(within(row).queryByRole("link")).toBeNull();
    await user.click(within(row).getByRole("button", { name: "Remettre « Une vie de boy » de Feuillets" }));
    const drawer = await screen.findByRole("alertdialog", { name: "Remettre « Une vie de boy » ?" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    await user.type(within(drawer).getByRole("textbox", { name: "Raison" }), "photos refaites");
    await user.click(within(drawer).getByRole("button", { name: "Remettre" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Une vie de boy » est remis."));
    expect(calls.find((c) => c.method === "POST")?.url).toBe(`/api/v1/admin/listings/${REMOVED.id}/restore`);
  });

  it("a copy gone meanwhile: an info toast and the list read again; a failed read offers a retry", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    actionReply = () => Response.json({ error: { code: "LISTING_NOT_FOUND" } }, { status: 404 });
    await page();
    await user.click(screen.getByRole("button", { name: "Retirer « Ville cruelle » de Feuillets" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "édition piratée");
    await user.click(within(alert).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(messages.adminCatalogue.errors.notFound));
    await waitFor(() => expect(lists()).toHaveLength(1));

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    await user.click(screen.getByRole("radio", { name: "Retirés" }));
    expect(await screen.findByText("Les exemplaires n’ont pas pu être lus.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("nothing matches: an honest empty state", async () => {
    setViewport(1440);
    listed = [];
    await page();
    fireEvent.change(screen.getByRole("searchbox", { name: "Chercher un exemplaire" }), { target: { value: "zzz" } });
    expect(await screen.findByText("Aucun exemplaire ne correspond.")).toBeInTheDocument();
  });

  it("signed out or not an admin: no page", async () => {
    server.status = 401;
    expect(await CataloguePage()).toBeTruthy();
    server.status = 403;
    expect(await CataloguePage()).toBeNull();
  });

  it("the reason holds 5 to 300 characters once tidied", () => {
    expect(removalReasonFits("  ab  c ")).toBe(false);
    expect(removalReasonFits("abcde")).toBe(true);
    expect(removalReasonFits("x".repeat(301))).toBe(false);
  });
});
