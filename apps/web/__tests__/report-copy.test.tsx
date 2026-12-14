import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/books/ville-cruelle",
  useSearchParams: () => new URLSearchParams("edition=poche"),
}));
vi.mock("@/lib/loading", () => ({ useTrackLoading: () => <T,>(promise: Promise<T>) => promise }));
const toast = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { ReportCopy } = await import("@/components/catalog/report-copy");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const LISTING = "11111111-1111-4111-8111-111111111111";
const LABEL = "Signaler l’exemplaire de Feuillets, Bon état, 4 300 F";

/** As the browser gets it on a book page: only the root segment's message groups, so a missing one shows. */
function renderPage(ui: ReactElement, locale: "fr" | "en" = "fr") {
  const onError = vi.fn();
  render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale === "fr" ? messages : enMessages, CLIENT_NAMESPACES.root)} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { onError };
}

beforeEach(() => {
  push.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  setViewport(1440);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("« Signaler » a copy (story 10-05)", () => {
  it("criterion 3: signed out opens sign-in with `next` back to the copy, nothing sent", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderPage(<ReportCopy listingId={LISTING} userId={null} label={LABEL} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    expect(push).toHaveBeenCalledTimes(1);
    const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
    expect(target.searchParams.get("modal")).toBe("login");
    const next = new URL(target.searchParams.get("next")!, "https://binah.test");
    expect(next.pathname).toBe("/books/ville-cruelle");
    expect(next.searchParams.get("listing")).toBe(LISTING);
    expect(next.searchParams.get("edition")).toBe("poche");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("criterion 1: the overlay's 4 reasons, « Envoyer » once a reason is chosen, the thank-you toast", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "r-1" }, { status: 201 }));
    const { onError } = renderPage(<ReportCopy listingId={LISTING} userId="reader-a" label={LABEL} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    const dialog = await screen.findByRole("dialog", { name: "Signaler cet exemplaire" });
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    const reasons = within(dialog).getAllByRole("radio");
    expect(reasons.map((radio) => radio.closest("label")?.textContent)).toEqual(["Photos d’un autre exemplaire", "État trompeur", "Édition piratée", "Autre chose"]);
    const send = within(dialog).getByRole("button", { name: "Envoyer" });
    expect(send).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Photos d’un autre exemplaire" }));
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Merci, nous allons regarder."));
    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe(`/api/v1/listings/${LISTING}/reports`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ reason: "OTHER_COPY_PHOTOS" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onError).not.toHaveBeenCalled();
  });

  it("criterion 2: « Autre chose » needs a note; the daily cap and one's own copy are said", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ error: { code: "RATE_LIMITED", details: { limit: "perUserReport" } } }, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ error: { code: "OWN_LISTING" } }, { status: 409 }));
    renderPage(<ReportCopy listingId={LISTING} userId="reader-a" label={LABEL} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Autre chose" }));
    const send = within(dialog).getByRole("button", { name: "Envoyer" });
    expect(send).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Dites-nous ce qui ne va pas"), { target: { value: "  Couverture   d’une autre édition " } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Vous avez déjà envoyé 10 signalements aujourd’hui. Revenez demain."));
    expect(JSON.parse(fetch.mock.calls[0]![1]?.body as string)).toEqual({ reason: "OTHER", note: "Couverture d’une autre édition" });
    fireEvent.click(send);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("C’est un exemplaire de votre boutique : vous ne pouvez pas le signaler."));
    // Still open: nothing was saved.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("the session gone meanwhile: the sign-in modal opens", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: { code: "UNAUTHENTICATED" } }, { status: 401 }));
    renderPage(<ReportCopy listingId={LISTING} userId="reader-a" label={LABEL} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: "État trompeur" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(new URL(push.mock.calls[0]![0] as string, "https://binah.test").searchParams.get("modal")).toBe("login");
  });

  it("on a phone it is the drawer; on /en it reads in English", async () => {
    setViewport(390);
    const { onError } = renderPage(<ReportCopy listingId={LISTING} userId="reader-a" label="Report the copy" />, "en");
    expect(screen.getByRole("button", { name: "Report the copy" })).toHaveTextContent("Report");
    fireEvent.click(screen.getByRole("button", { name: "Report the copy" }));
    const drawer = await screen.findByRole("dialog", { name: "Report this copy" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByRole("radio", { name: "Pirated edition" })).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });
});
