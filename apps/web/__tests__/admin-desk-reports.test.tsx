import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const replace = vi.fn();
const url = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace }),
  useSearchParams: () => url.params,
  usePathname: () => "/admin",
}));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
/** A message the browser would miss: the segment's provider sends only its own groups (review of the browser check). */
const missing = vi.hoisted(() => ({ errors: [] as string[] }));
vi.mock("@/components/shell/client-messages", async () => {
  const { NextIntlClientProvider } = await import("next-intl");
  const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");
  const fr = (await import("../messages/fr.json")).default;
  return {
    ClientMessages: ({ segment, children }: { segment: keyof typeof CLIENT_NAMESPACES; children: ReactNode }) => (
      <NextIntlClientProvider locale="fr" messages={pickMessages(fr, CLIENT_NAMESPACES[segment])} onError={(error) => missing.errors.push(error.message)}>
        {children}
      </NextIntlClientProvider>
    ),
  };
});
const pageLocale = vi.hoisted(() => ({ value: "fr" }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => pageLocale.value,
  getTranslations: async (namespace: string) =>
    pageLocale.value === "en"
      ? createTranslator({ locale: "en", messages: enMessages, namespace: namespace as "adminDesk" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "adminDesk" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Answer = { status: number; data?: unknown };
const answers: Record<string, Answer> = {};
const client = {
  GET: async (path: string) => {
    const answer = answers[path] ?? { status: 200, data: { items: [] } };
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: AdminPage } = await import("@/app/[locale]/(admin)/admin/page");

const NOW = new Date("2026-12-02T10:05:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

/** The board's « Ville cruelle » at Feuillets, reported 3 times since 6 h. */
const VILLE_CRUELLE = {
  listingId: "11111111-1111-4111-8111-111111111111",
  status: "PUBLISHED",
  title: "Ville cruelle",
  author: "Mongo Beti",
  bookSlug: "ville-cruelle",
  shopName: "Feuillets",
  shopSlug: "feuillets",
  condition: "GOOD",
  priceXaf: 4300,
  photoUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
  photos: ["https://res.cloudinary.com/demo/image/upload/a.jpg", "https://res.cloudinary.com/demo/image/upload/b.jpg"],
  count: 3,
  reasons: [
    { reason: "OTHER_COPY_PHOTOS", count: 2 },
    { reason: "MISLEADING_CONDITION", count: 1 },
  ],
  notes: [
    { reason: "OTHER_COPY_PHOTOS", note: "<b>Couverture</b> d’une autre édition", reporter: "Aïcha N." },
    { reason: "MISLEADING_CONDITION", note: "Pages manquantes", reporter: null },
  ],
  since: hoursAgo(6),
  lastAt: hoursAgo(1),
};

function reported(items: unknown[], total = items.length) {
  answers["/v1/admin/reports"] = { status: 200, data: { items, total } };
}

const desk = async () => renderWithIntl(await AdminPage());
const rowOf = (title: string) => screen.getByText(title).closest("li")!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const key of Object.keys(answers)) delete answers[key];
  refresh.mockReset();
  replace.mockReset();
  url.params = new URLSearchParams();
  for (const fn of Object.values(toast)) fn.mockReset();
  pageLocale.value = "fr";
  missing.errors = [];
  setViewport(1440);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/admin: « Signalement » rows (story 10-05)", () => {
  it("review round 2 (P3): the sentence and the chip count every reported copy (the API's total), not the 200 rows the list carries", async () => {
    reported([VILLE_CRUELLE], 230);
    await desk();
    expect(screen.getByText("230 exemplaires signalés par des lecteurs.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Signalements · 230" })).toBeInTheDocument();
    expect(within(document.getElementById("queue")!).getAllByRole("listitem")).toHaveLength(1);
  });

  it("criterion 4: one row per copy — « 3 signalements », the reasons with their counts, the notes as text, the sentence counts 1 copy", async () => {
    reported([VILLE_CRUELLE]);
    await desk();
    expect(screen.getByText("1 exemplaire signalé par des lecteurs.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Signalements · 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tout · 1" })).toBeChecked();
    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    const row = rowOf("Ville cruelle");
    expect(row).toHaveTextContent("Signalement");
    expect(row).toHaveTextContent("depuis 6 h");
    expect(row).toHaveTextContent("Feuillets · Bon état · 4 300 F");
    expect(row).toHaveTextContent("3 signalements");
    expect(row).toHaveTextContent("Photos d’un autre exemplaire ×2 · État trompeur");
    // A note is text, never HTML; a deleted reporter has no name.
    expect(row).toHaveTextContent("« <b>Couverture</b> d’une autre édition » — Aïcha N.");
    expect(row.querySelector("b")).toBeNull();
    expect(row).toHaveTextContent("« Pages manquantes » — ancien compte");
    expect(within(row).getAllByRole("img")).toHaveLength(2);
    expect(row).not.toHaveTextContent("retiré par la boutique");
    // Every word comes from the admin segment's own messages, as the browser gets them.
    expect(missing.errors).toEqual([]);
  });

  it("edge: a copy its shop withdrew says « retiré par la boutique »", async () => {
    reported([{ ...VILLE_CRUELLE, status: "WITHDRAWN" }]);
    await desk();
    expect(rowOf("Ville cruelle")).toHaveTextContent("retiré par la boutique");
  });

  it("criterion 5: « Retirer » asks the reason, prefilled with the main one, then removes and refreshes", async () => {
    reported([VILLE_CRUELLE]);
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ listingId: VILLE_CRUELLE.listingId, outcome: "REMOVED", closed: 3 }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Retirer l’exemplaire de Ville cruelle chez Feuillets" }));
    const dialog = await screen.findByRole("alertdialog");
    const field = within(dialog).getByLabelText("Raison, lue par la boutique");
    expect(field).toHaveValue("Photos d’un autre exemplaire");
    fireEvent.change(field, { target: { value: "non" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Retirer" }));
    expect(await within(dialog).findByText("Au moins 5 caractères.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "  Photos  d’un autre exemplaire " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe(`/api/v1/admin/reports/${VILLE_CRUELLE.listingId}/remove`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ reason: "Photos d’un autre exemplaire" });
    expect(toast.success).toHaveBeenCalledWith("« Ville cruelle » retiré chez Feuillets.");
  });

  it("criterion 5: « Ignorer » closes the reports; already handled says so", async () => {
    reported([VILLE_CRUELLE]);
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: { code: "REPORT_NOT_FOUND" } }, { status: 404 }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Ignorer les signalements de Ville cruelle chez Feuillets" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch.mock.calls[0]![0]).toBe(`/api/v1/admin/reports/${VILLE_CRUELLE.listingId}/dismiss`);
    expect(toast.info).toHaveBeenCalledWith("Ces signalements ont déjà été traités : la liste est à jour.");
  });

  it("« Signalements » shows the reported copies only; none says so", async () => {
    answers["/v1/admin/callback-requests"] = { status: 200, data: { items: [{ id: "c-1", requestedAt: hoursAgo(3), name: "Paul Ateba", phoneMasked: "+237 6•• •• •• 21", phone: "+237699124021" }] } };
    reported([VILLE_CRUELLE]);
    url.params = new URLSearchParams("kind=reports");
    const view = await desk();
    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Ville cruelle")]);
    view.unmount();
    reported([]);
    await desk();
    expect(screen.getByText("Aucun exemplaire n’a été signalé.")).toBeInTheDocument();
  });

  it("on /en the row and the sentence read in English", async () => {
    pageLocale.value = "en";
    reported([VILLE_CRUELLE]);
    renderWithIntl(await AdminPage(), "en");
    expect(screen.getByText("1 copy reported by readers.")).toBeInTheDocument();
  });
});
