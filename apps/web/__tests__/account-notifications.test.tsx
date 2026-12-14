import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "@binah/ui/test/viewport";
import type { AccountProfile } from "@/components/account/my-account/types";
import type { MyNotifications } from "@/lib/notifications-client";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => "/account",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { AccountView } = await import("@/components/account/my-account/account-view");
const { RequestForm } = await import("@/components/requests/request-form");

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body?: unknown) =>
  fetchMock.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status }));

const PROFILE: AccountProfile = {
  name: "Aïcha Ngono",
  email: "aicha@example.com",
  emailVerified: true,
  hasPassword: true,
  providers: [],
  memberSince: "mars 2026",
};
const KINDS = ["ORDER_TRACKING", "SHELF_PRICE_DROP", "SHELF_BACK_IN_STOCK", "REQUEST_ANSWERED"] as const;
const LABELS = ["Suivi de commande sur WhatsApp", "Prix en baisse sur mon étagère", "Livre de retour en stock", "Réponses à mes demandes"];
const PHASE_2 = ["Nouveautés de mes libraires", "Rencontres et dédicaces près de chez moi"];
const MASKED = "+237 6•• •• •• 12";

const kinds = (enabled: boolean | Partial<Record<(typeof KINDS)[number], boolean>>) =>
  KINDS.map((kind) => ({ kind, enabled: typeof enabled === "boolean" ? enabled : (enabled[kind] ?? true) }));
const CONSENTED: MyNotifications = {
  phone: { phoneMasked: MASKED, verifiedAt: "2026-12-01T10:00:00.000Z" },
  consent: { phoneMasked: MASKED, consentedAt: "2026-12-01T10:01:00.000Z", current: true },
  optedOut: false,
  kinds: kinds(true),
};
const VERIFIED_ONLY: MyNotifications = { ...CONSENTED, consent: null, kinds: kinds(false) };

const show = (notifications: MyNotifications | null, profile: Partial<AccountProfile> = {}) =>
  renderWithIntl(<AccountView profile={{ ...PROFILE, ...profile }} devices={[]} sellLabel={messages.onboarding.entry} notifications={notifications} />);
const section = () => within(document.getElementById("notifications")!);

describe("/account « Ce qu’on vous envoie » (story 11-03)", () => {
  beforeEach(() => {
    cleanup();
    for (const fn of [refresh, fetchMock, toast.success, toast.info, toast.error]) fn.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    setViewport(1440);
  });

  it("an approved seller's link goes to the seller space, at both widths (story 16-04)", () => {
    for (const width of [1440, 390]) {
      setViewport(width);
      const { unmount } = renderWithIntl(
        <AccountView profile={PROFILE} devices={[]} sellLabel={messages.myAccount.sellerSpace} sellHref="/seller" notifications={CONSENTED} />,
      );
      const links = screen.getAllByRole("link", { name: "Aller à mon espace vendeur" });
      expect(links.map((link) => new URL(link.getAttribute("href") ?? "", "http://x").pathname)).toEqual(links.map(() => expect.stringMatching(/\/seller$/)));
      expect(screen.queryByRole("link", { name: /Ouvrir ma boutique/ })).toBeNull();
      unmount();
    }
  });

  // The four kinds of board Compte, the Phase 2 lines off and disabled; a switch saves the caller's own kind.
  it("section and switches", async () => {
    show(CONSENTED);
    expect(section().getByRole("heading", { level: 2, name: "Ce qu’on vous envoie" })).toBeInTheDocument();
    // No longer « à venir ».
    expect(section().queryByText("À venir")).toBeNull();
    expect(section().getByText(MASKED)).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Changer le numéro WhatsApp" })).toBeInTheDocument();
    const switches = section().getAllByRole("switch");
    expect(switches.map((s) => s.getAttribute("aria-label"))).toEqual([...LABELS, ...PHASE_2]);
    for (const label of LABELS) {
      const toggle = section().getByRole("switch", { name: label });
      expect(toggle).toBeChecked();
      expect(toggle).toBeEnabled();
    }
    expect(section().getByRole("switch", { name: "Suivi de commande sur WhatsApp" })).toHaveAccessibleDescription("Acceptée, en route, code prêt");
    for (const label of PHASE_2) {
      const later = section().getByRole("switch", { name: label });
      expect(later).not.toBeChecked();
      expect(later).toBeDisabled();
    }

    answer(200, { ...CONSENTED, kinds: kinds({ REQUEST_ANSWERED: false }) });
    fireEvent.click(section().getByRole("switch", { name: "Réponses à mes demandes" }));
    await waitFor(() => expect(section().getByRole("switch", { name: "Réponses à mes demandes" })).not.toBeChecked());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/me/notifications",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ kind: "REQUEST_ANSWERED", enabled: false }) }),
    );
    // Only the kind and its state go: never a user id.
    expect(fetchMock.mock.calls[0]![1]!.body as string).not.toMatch(/user/i);

    // A refused change says so and leaves the switch as the API last said.
    answer(500);
    fireEvent.click(section().getByRole("switch", { name: "Prix en baisse sur mon étagère" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Le changement n’a pas été enregistré. Réessayez."));
    expect(section().getByRole("switch", { name: "Prix en baisse sur mon étagère" })).toBeChecked();
  });

  it("a verified number without a yes: switches off and disabled until « Oui, sur WhatsApp », which turns the four on", async () => {
    show(VERIFIED_ONLY);
    for (const label of LABELS) expect(section().getByRole("switch", { name: label })).toBeDisabled();
    expect(section().getByText(/Recevoir ces messages sur WhatsApp au/)).toHaveTextContent(`Recevoir ces messages sur WhatsApp au ${MASKED} ?`);
    answer(200, CONSENTED);
    fireEvent.click(section().getByRole("button", { name: "Oui, sur WhatsApp" }));
    await waitFor(() => expect(section().getByRole("switch", { name: "Livre de retour en stock" })).toBeChecked());
    // The yes names the number shown (review 11-03): its verifiedAt goes with it.
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/me/notifications/consent",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ verifiedAt: VERIFIED_ONLY.phone!.verifiedAt }) }),
    );
    expect(toast.success).toHaveBeenCalledWith("C’est noté : ces messages arrivent sur WhatsApp.");
    expect(section().queryByRole("button", { name: "Oui, sur WhatsApp" })).toBeNull();
  });

  // Review 11-03 round 1: the number may be the one confirmed for a shop; the prompt says so.
  it("the yes prompt says the number is the last one confirmed, a shop's included", () => {
    show(VERIFIED_ONLY);
    expect(section().getByText(/Le dernier numéro confirmé sur Binah Shelf, y compris pour une boutique/)).toBeInTheDocument();
  });

  // Review 11-03 round 1: another number verified in another tab since the page was read.
  it("another number verified since the page was read: no yes for it, the page shows the new one to accept", async () => {
    show(VERIFIED_ONLY);
    const NEW = { ...VERIFIED_ONLY, phone: { phoneMasked: "+237 6•• •• •• 77", verifiedAt: "2026-12-11T09:00:00.000Z" } };
    answer(409, { error: { code: "PHONE_CHANGED", message: "changed" } });
    answer(200, NEW);
    fireEvent.click(section().getByRole("button", { name: "Oui, sur WhatsApp" }));
    await waitFor(() => expect(section().getByText(/Recevoir ces messages sur WhatsApp au/)).toHaveTextContent("+237 6•• •• •• 77"));
    expect(toast.error).toHaveBeenCalledWith("Votre numéro a changé entre-temps : voici celui à accepter.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  // Review 11-03 round 1: a yes that still holds once its verification is purged (30 days) is a number in use.
  it("a yes that holds with its verification purged: « Changer », never « Confirmer mon numéro »", () => {
    show({ ...CONSENTED, phone: null });
    expect(section().getByText(MASKED)).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Changer le numéro WhatsApp" })).toBeInTheDocument();
    expect(section().queryByRole("button", { name: "Confirmer mon numéro" })).toBeNull();
  });

  it("a new number since the yes: say yes again, nothing is switchable meanwhile", () => {
    show({ ...CONSENTED, phone: { phoneMasked: "+237 6•• •• •• 99", verifiedAt: "2026-12-10T10:00:00.000Z" }, consent: { ...CONSENTED.consent!, current: false } });
    expect(section().getByText(/Nouveau numéro/)).toHaveTextContent("Nouveau numéro : redites oui pour recevoir ces messages au +237 6•• •• •• 99.");
    for (const label of LABELS) expect(section().getByRole("switch", { name: label })).not.toBeChecked();
  });

  it("no number: « Confirmer mon numéro » opens epic 03's code step, in the reader's words", () => {
    show({ phone: null, consent: null, optedOut: false, kinds: kinds(false) });
    expect(section().getByText("Aucun numéro confirmé. Tout part sur WhatsApp.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Confirmer mon numéro" }));
    expect(section().getByText("Votre numéro")).toBeInTheDocument();
    expect(section().getByText(/Le numéro où Binah Shelf vous écrit sur WhatsApp/)).toBeInTheDocument();
    expect(section().getByRole("button", { name: "Recevoir le code sur WhatsApp" })).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Annuler" }));
    expect(section().getByRole("button", { name: "Confirmer mon numéro" })).toBeInTheDocument();
  });

  it("« STOP » on WhatsApp: said, the switches disabled, and « Réactiver » tells START is the only way", () => {
    show({ ...CONSENTED, optedOut: true });
    expect(section().getByText("Vous avez répondu STOP sur WhatsApp")).toBeInTheDocument();
    for (const label of LABELS) expect(section().getByRole("switch", { name: label })).toBeDisabled();
    fireEvent.click(section().getByRole("button", { name: "Réactiver" }));
    expect(section().getByText(/Envoyez START à Binah Shelf sur WhatsApp/)).toHaveTextContent(/C’est le seul moyen/);
  });

  it("« Ne plus rien recevoir » withdraws the yes", async () => {
    show(CONSENTED);
    answer(204);
    answer(200, { ...CONSENTED, consent: null });
    fireEvent.click(section().getByRole("button", { name: "Ne plus rien recevoir" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plus aucun message ne vous sera envoyé."));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/me/notifications/consent", expect.objectContaining({ method: "DELETE" }));
    expect(section().getByRole("button", { name: "Oui, sur WhatsApp" })).toBeInTheDocument();
  });

  it("unreadable: its own error state, the rest of the page still works", () => {
    show(null);
    expect(section().getByText("Vos préférences n’ont pas pu être lues. Rechargez la page.")).toBeInTheDocument();
    fireEvent.click(section().getByRole("button", { name: "Réessayer" }));
    expect(refresh).toHaveBeenCalled();
  });

  it("at 390 px: « Ce qu’on vous envoie » under Préférences says how many alerts are on, and opens the drawer of board Compte-notifs-mobile", async () => {
    setViewport(390);
    show({ ...CONSENTED, kinds: kinds({ SHELF_PRICE_DROP: false }) });
    const mobile = within(document.querySelector<HTMLElement>('[data-slot="account-mobile"]')!);
    fireEvent.click(mobile.getByRole("button", { name: /Ce qu’on vous envoie.*3 alertes actives sur 4/ }));
    const drawer = await screen.findByRole("dialog", { name: "Ce qu’on vous envoie" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByRole("switch", { name: "Prix en baisse sur mon étagère" })).not.toBeChecked();
    for (const label of PHASE_2) expect(within(drawer).getByRole("switch", { name: label })).toBeDisabled();
  });

  it("in English on /en, and no SMS wording left in either language", () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AccountView profile={PROFILE} devices={[]} sellLabel={enMessages.onboarding.entry} notifications={CONSENTED} />
      </NextIntlClientProvider>,
    );
    expect(section().getByRole("heading", { level: 2, name: "What we send you" })).toBeInTheDocument();
    expect(section().getByRole("switch", { name: "Answers to my requests" })).toBeChecked();
    expect(section().getByRole("switch", { name: "Meetings and signings near me" })).toBeDisabled();
    for (const catalogue of [messages, enMessages]) {
      expect(JSON.stringify(catalogue.notificationPrefs)).not.toMatch(/SMS|text message/i);
      expect(JSON.stringify(catalogue.myAccount)).not.toMatch(/SMS|text message/i);
    }
  });

  it("/requests: « Me prévenir sur WhatsApp au … » ticked with a yes, unticking turns off the answers only; otherwise « Confirmer mon numéro »", async () => {
    const send = vi.fn();
    const ticked = renderWithIntl(<RequestForm signedIn send={send} whatsapp={CONSENTED} />);
    const box = screen.getByRole("checkbox", { name: `Me prévenir sur WhatsApp au ${MASKED}` });
    expect(box).toBeChecked();
    answer(200, { ...CONSENTED, kinds: kinds({ REQUEST_ANSWERED: false }) });
    fireEvent.click(box);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: `Me prévenir sur WhatsApp au ${MASKED}` })).not.toBeChecked());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/me/notifications",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ kind: "REQUEST_ANSWERED", enabled: false }) }),
    );
    ticked.unmount();

    for (const without of [VERIFIED_ONLY, { ...CONSENTED, consent: { ...CONSENTED.consent!, current: false } }]) {
      const line = renderWithIntl(<RequestForm signedIn send={send} whatsapp={without} />);
      // The form has its own « Programme scolaire » box (story 11-04): no WhatsApp one.
      expect(screen.queryByRole("checkbox", { name: /WhatsApp/ })).toBeNull();
      expect(screen.getByRole("link", { name: "Confirmer mon numéro" })).toHaveAttribute("href", "/account#notifications");
      line.unmount();
    }
    const stopped = renderWithIntl(<RequestForm signedIn send={send} whatsapp={{ ...CONSENTED, optedOut: true }} />);
    expect(screen.getByText(/Vous avez répondu STOP sur WhatsApp/)).toBeInTheDocument();
    stopped.unmount();
    // Signed out: no line at all.
    renderWithIntl(<RequestForm signedIn={false} send={send} whatsapp={null} />);
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
