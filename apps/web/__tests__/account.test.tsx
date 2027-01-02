import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "@binah/ui/test/viewport";
import type { AccountDevice, AccountProfile } from "@/components/account/my-account/types";
import type { MyNotifications } from "@/lib/notifications-client";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";
import enMessages from "../messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import { render } from "@testing-library/react";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
  usePathname: () => "/account",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { AccountView } = await import("@/components/account/my-account/account-view");
const { changePassword, checkName, deleteAccount, rename } = await import("@/lib/account-client");
const { resendConfirmation } = await import("@/lib/account-emails-client");
const { signupSchema } = await import("@binah/shared");

const fetchMock = vi.fn<typeof fetch>();
const noContent = () => fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
const answer = (status: number, body?: unknown) =>
  fetchMock.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status }));
const apiError = (status: number, code: string) => answer(status, { error: { code } });
const passwordChanged = (staysSignedIn = true) => answer(200, { staysSignedIn });

const PROFILE: AccountProfile = {
  name: "Aïcha Ngono",
  email: "aicha@example.com",
  emailVerified: false,
  hasPassword: true,
  providers: [],
  memberSince: "mars 2026",
};
const DEVICES: AccountDevice[] = [
  { id: "s-phone", device: "Chrome · Android", lastUsed: null, current: true },
  { id: "s-laptop", device: "Firefox · Windows", lastUsed: "il y a 3 jours", current: false },
  { id: "s-other", device: null, lastUsed: "il y a 2 semaines", current: false },
];

/** « Ce qu'on vous envoie » (story 11-03): a yes for the verified number, every kind on. */
const NOTIFICATIONS: MyNotifications = {
  phone: { phoneMasked: "+237 6•• •• •• 12", verifiedAt: "2026-12-01T10:00:00.000Z" },
  consent: { phoneMasked: "+237 6•• •• •• 12", consentedAt: "2026-12-01T10:01:00.000Z", current: true },
  optedOut: false,
  kinds: (["ORDER_TRACKING", "SHELF_PRICE_DROP", "SHELF_BACK_IN_STOCK", "REQUEST_ANSWERED"] as const).map((kind) => ({ kind, enabled: true })),
};

const show = (profile: Partial<AccountProfile> = {}, devices: AccountDevice[] | null = DEVICES) =>
  renderWithIntl(<AccountView profile={{ ...PROFILE, ...profile }} devices={devices} sellLabel={messages.onboarding.entry} notifications={NOTIFICATIONS} />);
const desktop = () => within(document.querySelector<HTMLElement>('[data-slot="account-desktop"]')!);
const mobile = () => within(document.querySelector<HTMLElement>('[data-slot="account-mobile"]')!);

describe("/account", () => {
  beforeEach(() => {
    for (const fn of [replace, refresh, fetchMock, toast.success, toast.info, toast.error]) fn.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    setViewport(1440);
  });

  it("no figures without orders: who the reader is, and no sentence of numbers", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Aïcha Ngono" })).toBeInTheDocument();
    expect(screen.getByText("aicha@example.com · membre depuis mars 2026")).toBeInTheDocument();
    // « Mes commandes » is a link (story 07-05); a count of orders (« 12 commandes ») is not shown.
    expect(document.body.textContent).not.toMatch(/Cette année|livres lus|économisé|\d+\s*commandes\b/);
    expect(screen.queryByText(/^\d+$/)).toBeNull();
  });

  it("« Ouvrir ma boutique sur Binah Shelf » leads to the steps of story 03-03, at both widths (board Compte)", () => {
    show();
    expect(desktop().getByRole("link", { name: "Ouvrir ma boutique sur Binah Shelf" })).toHaveAttribute("href", "/sell/onboarding");
    expect(mobile().getByRole("link", { name: "Ouvrir ma boutique sur Binah Shelf" })).toHaveAttribute("href", "/sell/onboarding");
  });

  it("« Mes commandes » opens /orders at both widths (story 07-05): a row under « Acheter » on a phone, beside « Mon étagère » on a wide screen", () => {
    show();
    expect(mobile().getByRole("link", { name: /Mes commandes/ })).toHaveAttribute("href", "/orders");
    expect(desktop().getByRole("link", { name: "Mes commandes ↗" })).toHaveAttribute("href", "/orders");
  });

  it("« Ma fiabilité » opens /account/reliability (story 18-01): in the contents, in « Profil » and, on a phone, under « Acheter »", () => {
    show();
    expect(desktop().getByRole("link", { name: "Ma fiabilité ↗" })).toHaveAttribute("href", "/account/reliability");
    const row = desktop().getByRole("link", { name: "Voir" });
    expect(row).toHaveAttribute("href", "/account/reliability");
    expect(row).toHaveAccessibleDescription("Ma fiabilité");
    expect(row.closest("section")!.id).toBe("profile");
    const phone = mobile().getByRole("link", { name: /Ma fiabilité/ });
    expect(phone).toHaveAttribute("href", "/account/reliability");
    expect(phone.textContent).toContain("Vos commandes, et ce qui compte contre vous");
    expect(phone.closest("section")!.querySelector("h2")!.textContent).toBe(messages.myAccount.groups.buy);
  });

  it("shows the « à venir » section in its place, a full state under a section heading like the others", () => {
    show();
    const profileHeading = desktop().getByRole("heading", { level: 2, name: "Profil" });
    // « Ce qu'on vous envoie » is no longer « à venir » (story 11-03): its own test, account-notifications.
    for (const title of ["Numéros Mobile Money"]) {
      const heading = desktop().getByRole("heading", { level: 2, name: title });
      const state = heading.closest("section")!;
      // The heading comes first and has the size of the real sections' (board: every `.grp h2`).
      expect(state.firstElementChild).toBe(heading);
      expect(heading.className).toBe(profileHeading.className);
      expect(within(state).getByText("À venir")).toBeInTheDocument();
      expect(state.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("says what the order does with delivery addresses, no longer « à venir »", () => {
    show();
    const section = desktop().getByRole("heading", { level: 2, name: "Adresses de livraison" }).closest("section")!;
    expect(within(section).getByText("L’adresse saisie pour une livraison est enregistrée et vous est proposée à la commande suivante.")).toBeInTheDocument();
    expect(within(section).queryByText("À venir")).not.toBeInTheDocument();
    expect(mobile().getByRole("button", { name: /Adresses.*Enregistrées à la commande/ })).toBeInTheDocument();
  });

  it("lists the devices: « Cet appareil » on this one, « Appareil inconnu » when the browser could not be told", () => {
    show();
    const list = desktop().getByRole("list", { name: "Appareils connectés" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText("Cet appareil")).toBeInTheDocument();
    expect(within(rows[0]!).queryByRole("button")).toBeNull();
    expect(within(rows[2]!).getByText("Appareil inconnu")).toBeInTheDocument();
    expect(desktop().getByRole("button", { name: "Déconnecter les autres" })).toBeInTheDocument();
  });

  it("signs one device out by its id, then reloads the list", async () => {
    show();
    noContent();
    fireEvent.click(desktop().getByRole("button", { name: "Déconnecter Firefox · Windows" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/me/sessions/s-laptop", expect.objectContaining({ method: "DELETE" }));
    expect(toast.success).toHaveBeenCalledWith("Appareil déconnecté.");
    // The row goes away: focus stays on the list, not lost on the page.
    expect(document.activeElement).toBe(desktop().getByRole("list", { name: "Appareils connectés" }));
  });

  it("« Déconnecter les autres » posts to revoke-others; a failure says so", async () => {
    show();
    noContent();
    fireEvent.click(desktop().getByRole("button", { name: "Déconnecter les autres" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Vos autres appareils sont déconnectés."));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/me/sessions/revoke-others", expect.objectContaining({ method: "POST" }));

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fireEvent.click(desktop().getByRole("button", { name: "Déconnecter Firefox · Windows" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La demande n’a pas abouti. Vérifiez votre réseau et réessayez."));
  });

  it("a session gone for good while signing a device out says so, not « check your network »", async () => {
    show();
    answer(401).mockResolvedValueOnce(new Response(null, { status: 204 })); // the call, then nothing to renew
    fireEvent.click(desktop().getByRole("button", { name: "Déconnecter Firefox · Windows" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Vous n’êtes plus connecté. Reconnectez-vous pour continuer."));
    expect(refresh).toHaveBeenCalled();
  });

  it("only this device: « Aucun autre appareil n’est connecté. », nothing to sign out", () => {
    show({}, [DEVICES[0]!]);
    expect(desktop().getByText("Aucun autre appareil n’est connecté.")).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: /^Déconnecter/ })).toBeNull();
  });

  it("no row marked « Cet appareil »: no « Déconnecter » offered, it could be this very device", () => {
    show({}, DEVICES.map((device) => ({ ...device, current: false })));
    expect(desktop().queryByRole("button", { name: /^Déconnecter/ })).toBeNull();
    expect(desktop().getByText("Rechargez la page pour retrouver cet appareil dans la liste.")).toBeInTheDocument();
  });

  it("the device list failed to load: its own error state with « Réessayer », the rest of the page still works", () => {
    show({}, null);
    const error = desktop().getByRole("alert");
    expect(error).toHaveTextContent("La liste de vos appareils n’a pas pu se charger.");
    fireEvent.click(within(error).getByRole("button", { name: "Réessayer" }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(desktop().getByRole("button", { name: "Changer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modifier le profil" })).toBeInTheDocument();
  });

  it("drawer vs dialog: « Se déconnecter » confirms in a bottom drawer at 390 px, a centred dialog at 1440 px", async () => {
    setViewport(390);
    const { unmount } = show();
    fireEvent.click(mobile().getByRole("button", { name: "Se déconnecter" }));
    const drawer = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    expect(drawer).toHaveTextContent("Pour revenir : votre email et votre mot de passe.");
    unmount();

    // Sign-out refused: an error toast, the reader stays.
    show({ providers: ["google", "facebook"] });
    fireEvent.click(mobile().getByRole("button", { name: "Se déconnecter" }));
    const again = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    expect(again).toHaveTextContent("votre email et votre mot de passe, ou Google ou Facebook.");
    answer(500);
    fireEvent.click(within(again).getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Déconnexion impossible. Vérifiez votre connexion internet."));
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    // The reader stays, and signing out works again: a second try goes through.
    const retry = mobile().getByRole("button", { name: "Se déconnecter", hidden: true });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    const second = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('[role="alertdialog"][data-state="open"]');
      expect(open).not.toBeNull();
      return open!;
    });
    const confirm = within(second).getByRole("button", { name: "Se déconnecter", hidden: true });
    expect(confirm).toBeEnabled();
    noContent();
    fireEvent.click(confirm);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const fn of [replace, refresh, fetchMock, toast.info]) fn.mockReset();
    cleanup();

    setViewport(1440);
    show({ providers: ["google"] });
    fireEvent.click(desktop().getByRole("button", { name: "Se déconnecter" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    expect(dialog).toHaveAttribute("data-overlay-mode", "alert");
    expect(dialog).toHaveTextContent("votre email et votre mot de passe, ou Google.");
    noContent();
    fireEvent.click(within(dialog).getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/logout", expect.objectContaining({ method: "POST" }));
    expect(toast.info).toHaveBeenCalledWith("Vous êtes déconnecté.");
    // The home page is rendered again, signed out (the bar too).
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("renames: a name of 81 characters is refused in French before any request; a good one is saved", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Modifier le profil" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Votre nom" }));
    const field = dialog.getByLabelText("Prénom et nom");
    fireEvent.change(field, { target: { value: "a".repeat(81) } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("80 caractères maximum.");
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ name: "Aïcha Bello" }), { status: 200 }));
    fireEvent.change(field, { target: { value: "  Aïcha Bello " } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/me");
    expect(init).toMatchObject({ method: "PATCH", body: JSON.stringify({ name: "Aïcha Bello" }) });
    expect(toast.success).toHaveBeenCalledWith("Nom enregistré.");
  });

  it("the desktop row actions name their row for screen readers", () => {
    show();
    expect(desktop().getByRole("button", { name: "Modifier" })).toHaveAccessibleDescription("Nom");
    expect(desktop().getByRole("button", { name: "Changer" })).toHaveAccessibleDescription("Mot de passe");
    expect(desktop().getByRole("button", { name: "Supprimer" })).toHaveAccessibleDescription("Supprimer mon compte");
  });

  it("a network failure or too many tries shows in the form, in French", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Modifier le profil" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Votre nom" }));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("La demande n’a pas abouti. Vérifiez votre réseau et réessayez.");

    apiError(429, "RATE_LIMITED");
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(dialog.getByRole("alert")).toHaveTextContent("Trop d’essais. Réessayez dans une minute."));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a session gone for good in a form: said in the form, and the page reloads to sign in", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Modifier le profil" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Votre nom" }));
    answer(401).mockResolvedValueOnce(new Response(null, { status: 204 }));
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Vous n’êtes plus connecté. Reconnectez-vous pour continuer.");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks for the current password; a wrong one shows « Mot de passe actuel incorrect. »", async () => {
    show();
    fireEvent.click(desktop().getByRole("button", { name: "Changer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Changer mon mot de passe" }));
    // Both fields can be shown in clear, as at sign-in.
    const current = dialog.getByLabelText("Mot de passe actuel");
    expect(current).toHaveAttribute("type", "password");
    fireEvent.click(dialog.getAllByRole("button", { name: "Afficher le mot de passe" })[0]!);
    expect(current).toHaveAttribute("type", "text");
    expect(dialog.getAllByRole("button", { name: /mot de passe$/ })).toHaveLength(2);
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "pas-le-bon" } });
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "INVALID_CREDENTIALS" } }), { status: 400 }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Mot de passe actuel incorrect.");
    expect(refresh).not.toHaveBeenCalled();

    passwordChanged();
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "le-bon-pass" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Mot de passe enregistré. Vos autres appareils sont déconnectés."));
    expect(refresh).toHaveBeenCalled();
  });

  it("a change that could not keep this device signed in says so, not « this one stays signed in »", async () => {
    show();
    fireEvent.click(desktop().getByRole("button", { name: "Changer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Changer mon mot de passe" }));
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "le-bon-pass" } });
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    passwordChanged(false);
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("Mot de passe enregistré. Tous vos appareils sont déconnectés : reconnectez-vous."),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("an account opened with Google chooses its first password without a current one", async () => {
    show({ hasPassword: false, providers: ["google"] });
    expect(desktop().getByText("Pas encore de mot de passe : vous vous connectez avec Google.")).toBeInTheDocument();
    fireEvent.click(desktop().getByRole("button", { name: "Choisir" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Choisir un mot de passe" }));
    expect(dialog.queryByLabelText("Mot de passe actuel")).toBeNull();
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    passwordChanged();
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ body: JSON.stringify({ new: "nouveau-pass9", locale: "fr" }) });
  });

  it("a first password from a sign-in too old: the reason, and a button that signs in with Google again, back here", async () => {
    show({ hasPassword: false, providers: ["google"] });
    fireEvent.click(desktop().getByRole("button", { name: "Choisir" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Choisir un mot de passe" }));
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    apiError(403, "REAUTH_REQUIRED");
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Pour des raisons de sécurité, reconnectez-vous avec Google, puis recommencez.",
    );
    expect(dialog.getByRole("link", { name: "Se reconnecter avec Google" })).toHaveAttribute(
      "href",
      "/api/v1/auth/social/google?next=%2Faccount",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("on mobile, an account opened with Google sees « Choisir un mot de passe » with a short hint", async () => {
    setViewport(390);
    show({ hasPassword: false, providers: ["google", "facebook"] });
    expect(mobile().getByText("Google et Facebook")).toBeInTheDocument();
    fireEvent.click(mobile().getByRole("button", { name: /Données & sécurité/ }));
    const drawer = within(await screen.findByRole("dialog", { name: "Données & sécurité" }));
    expect(drawer.getByRole("button", { name: /Choisir un mot de passe.*Pour vous connecter aussi avec votre email/ })).toBeInTheDocument();
  });

  it("deletion asks for « SUPPRIMER », typed, and the current password: anything missing sends nothing; then signed out, home", async () => {
    show();
    fireEvent.click(desktop().getByRole("button", { name: "Supprimer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Supprimer mon compte ?" }));
    const field = dialog.getByLabelText("Tapez SUPPRIMER pour confirmer");
    expect(field).not.toHaveAttribute("placeholder");
    fireEvent.change(field, { target: { value: "supprimer" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Tapez SUPPRIMER, en majuscules.");
    fireEvent.change(field, { target: { value: "SUPPRIMER" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    await waitFor(() => expect(dialog.getByRole("alert")).toHaveTextContent("Saisissez votre mot de passe actuel."));
    expect(fetchMock).not.toHaveBeenCalled();

    apiError(400, "INVALID_CREDENTIALS");
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "pas-le-bon" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    await waitFor(() => expect(dialog.getByRole("alert")).toHaveTextContent("Mot de passe actuel incorrect."));

    noContent();
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "le-bon-pass" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ confirmation: "SUPPRIMER", current: "le-bon-pass", locale: "fr" }) }),
    );
    expect(toast.info).toHaveBeenCalledWith("Votre compte est supprimé.");
  });

  it("the word is written once per language: the label and the error read it from `delete.word` (story 12-08, review P3)", () => {
    for (const catalogue of [messages, enMessages]) {
      const word = catalogue.myAccount.delete.word;
      expect(catalogue.myAccount.delete.field).toContain("{word}");
      expect(catalogue.myAccount.errors.confirmation).toContain("{word}");
      expect(catalogue.myAccount.delete.field).not.toContain(word);
      expect(catalogue.myAccount.errors.confirmation).not.toContain(word);
    }
  });

  it("on /en the word is « DELETE »: « SUPPRIMER » is refused on the page, « DELETE » is sent (story 12-08)", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AccountView profile={PROFILE} devices={DEVICES} sellLabel={enMessages.onboarding.entry} notifications={NOTIFICATIONS} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(desktop().getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete my account?" }));
    expect(dialog.queryByText(/SUPPRIMER/)).toBeNull();
    const field = dialog.getByLabelText("Type DELETE to confirm");
    fireEvent.change(field, { target: { value: "SUPPRIMER" } });
    fireEvent.click(dialog.getByRole("button", { name: "Delete my account" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Type DELETE, in capital letters.");
    expect(fetchMock).not.toHaveBeenCalled();

    noContent();
    fireEvent.change(field, { target: { value: "DELETE" } });
    fireEvent.change(dialog.getByLabelText("Current password"), { target: { value: "le-bon-pass" } });
    fireEvent.click(dialog.getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ confirmation: "DELETE", current: "le-bon-pass", locale: "en" }) }),
    );
  });

  it("an account opened with Facebook deletes without a password, or is asked to sign in again", async () => {
    show({ hasPassword: false, providers: ["facebook"] });
    fireEvent.click(desktop().getByRole("button", { name: "Supprimer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Supprimer mon compte ?" }));
    expect(dialog.queryByLabelText("Mot de passe actuel")).toBeNull();
    fireEvent.change(dialog.getByLabelText("Tapez SUPPRIMER pour confirmer"), { target: { value: "SUPPRIMER" } });
    apiError(403, "REAUTH_REQUIRED");
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Pour des raisons de sécurité, reconnectez-vous avec Facebook, puis recommencez.");
    expect(dialog.getByRole("link", { name: "Se reconnecter avec Facebook" })).toHaveAttribute(
      "href",
      "/api/v1/auth/social/facebook?next=%2Faccount",
    );
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ body: JSON.stringify({ confirmation: "SUPPRIMER", locale: "fr" }) });
    expect(replace).not.toHaveBeenCalled();
  });

  it("on mobile, « Données & sécurité » opens in a bottom drawer with the devices", async () => {
    setViewport(390);
    show();
    fireEvent.click(mobile().getByRole("button", { name: /Données & sécurité/ }));
    const drawer = await screen.findByRole("dialog", { name: "Données & sécurité" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByText("Cet appareil")).toBeInTheDocument();
  });

  it.each([
    ["Changer mon mot de passe", "Annuler"],
    ["Supprimer mon compte", "Garder mon compte"],
  ])("on mobile, « %s » put away returns to « Données & sécurité », on its row", async (row, cancel) => {
    setViewport(390);
    show();
    fireEvent.click(mobile().getByRole("button", { name: /Données & sécurité/ }));
    const security = within(await screen.findByRole("dialog", { name: "Données & sécurité" }));
    fireEvent.click(security.getByRole("button", { name: new RegExp(`^${row}`) }));
    const form = within(await screen.findByRole("dialog", { name: row === "Supprimer mon compte" ? "Supprimer mon compte ?" : row }));
    fireEvent.click(form.getByRole("button", { name: cancel }));

    // jsdom runs no exit animation: the form's drawer stays mounted, closed, and hides the rest from queries.
    const back = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
      expect(open).toHaveTextContent(/^Données & sécurité/);
      return open!;
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(within(back).getByRole("button", { name: new RegExp(`^${row}`), hidden: true })),
    );

    // Closing the security drawer then gives focus back to the row of the page that opened it.
    fireEvent.click(within(back).getByRole("button", { name: "Fermer", hidden: true }));
    await waitFor(() =>
      expect(document.activeElement).toBe(mobile().getByRole("button", { name: /^Données & sécurité/, hidden: true })),
    );
  });

  it("« Renvoyer le lien »: sent, the link goes and focus stays on the address; refused, said why", async () => {
    show();
    const resend = desktop().getByRole("button", { name: "Renvoyer le lien" });
    expect(resend.className).toMatch(/min-h-11/); // a 44 px target, the only way to resend on mobile
    answer(202);
    fireEvent.click(resend);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Lien envoyé. Regardez votre boîte mail."));
    expect(desktop().queryByRole("button", { name: "Renvoyer le lien" })).toBeNull();
    expect(document.activeElement?.textContent).toBe("aicha@example.com");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/email/send-confirmation", expect.objectContaining({ method: "POST" }));
    cleanup();

    show();
    apiError(429, "RATE_LIMITED");
    fireEvent.click(desktop().getByRole("button", { name: "Renvoyer le lien" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error.mock.calls[0]![0]).toMatch(/Trop de demandes/);
    expect(desktop().getByRole("button", { name: "Renvoyer le lien" })).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fireEvent.click(desktop().getByRole("button", { name: "Renvoyer le lien" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(toast.error.mock.calls[1]![0]).not.toBe(toast.error.mock.calls[0]![0]);
  });

  it("a confirmed address shows « Confirmée » and no link to resend", () => {
    show({ emailVerified: true });
    expect(desktop().getByText("Confirmée")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renvoyer le lien" })).toBeNull();
  });
});

describe("account-client", () => {
  beforeEach(() => fetchMock.mockReset());

  it("checks the name with the sign-up rule itself: trimmed, 1 to 80 characters", () => {
    expect(checkName("   ")).toBe("nameMissing");
    expect(checkName("a".repeat(81))).toBe("nameLong");
    expect(checkName(` ${"a".repeat(80)} `)).toBeNull();
    // Whatever sign-up accepts or refuses, renaming does too (one rule, `signupSchema`).
    for (const name of ["📚".repeat(80), "📚".repeat(81), "é".repeat(81), " Aïcha "]) {
      expect(checkName(name) === null).toBe(signupSchema.shape.name.safeParse(name).success);
    }
  });

  it("sends nothing for an invalid name, password or confirmation", async () => {
    expect(await rename("", fetchMock)).toEqual({ ok: false, error: "nameMissing" });
    expect(await changePassword("", "nouveau-pass9", fetchMock)).toEqual({ ok: false, error: "passwordMissing" });
    expect(await changePassword("ancien", "court", fetchMock)).toEqual({ ok: false, error: "passwordShort" });
    expect(await changePassword("ancien", "x".repeat(129), fetchMock)).toEqual({ ok: false, error: "passwordLong" });
    expect(await deleteAccount("SUPPRIME", "SUPPRIMER", "ancien", fetchMock)).toEqual({ ok: false, error: "confirmation" });
    expect(await deleteAccount("SUPPRIMER", "SUPPRIMER", "", fetchMock)).toEqual({ ok: false, error: "passwordMissing" });
    // The other language's word is refused on the page (story 12-08): /en asks for DELETE, /fr for SUPPRIMER.
    expect(await deleteAccount("SUPPRIMER", "DELETE", "ancien", fetchMock)).toEqual({ ok: false, error: "confirmation" });
    expect(await deleteAccount("DELETE", "SUPPRIMER", "ancien", fetchMock)).toEqual({ ok: false, error: "confirmation" });
    expect(await deleteAccount("delete", "DELETE", "ancien", fetchMock)).toEqual({ ok: false, error: "confirmation" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the page's language with a password change, a deletion and a resent link (12-02 review round 2, P2-1)", async () => {
    // An account without a language hears the email in the page's: the API reads it from the body.
    const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call]![1]!.body as string) as Record<string, unknown>;
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ staysSignedIn: true }), { status: 200 })));
    await changePassword("ancien-pass", "nouveau-pass9", fetchMock, "en");
    await deleteAccount("SUPPRIMER", "SUPPRIMER", null, fetchMock, "en");
    await resendConfirmation(fetchMock, "en");
    expect([bodyOf(0), bodyOf(1), bodyOf(2)]).toEqual([
      { current: "ancien-pass", new: "nouveau-pass9", locale: "en" },
      { confirmation: "SUPPRIMER", locale: "en" },
      { locale: "en" },
    ]);
    fetchMock.mockReset();
  });

  it("renews the session once when the password change meets an expired access token", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ staysSignedIn: true }), { status: 200 }));
    expect(await changePassword("ancien-pass", "nouveau-pass9", fetchMock)).toEqual({ ok: true, staysSignedIn: true });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/auth/password/change",
      "/api/v1/auth/renew",
      "/api/v1/auth/password/change",
    ]);
  });
});

describe("« Ce que disent les boutiques » (story 18-04)", () => {
  const withTags = (received: Parameters<typeof AccountView>[0]["received"]) =>
    renderWithIntl(<AccountView profile={PROFILE} devices={DEVICES} sellLabel={messages.onboarding.entry} notifications={NOTIFICATIONS} received={received} />);

  it("says from how many shops the mentions appear, on the desktop section and the phone's drawer", async () => {
    setViewport(390);
    withTags(null);
    expect(desktop().getByRole("heading", { name: "Ce que disent les boutiques" })).toBeInTheDocument();
    expect(desktop().getByText("Vos mentions s'affichent à partir de 3 boutiques, mêlées. Chaque boutique ne revoit que les siennes.")).toBeInTheDocument();
    fireEvent.click(mobile().getByRole("button", { name: /Ce que disent les boutiques/ }));
    const drawer = await screen.findByRole("dialog", { name: "Ce que disent les boutiques" });
    expect(within(drawer).getByText("Vos mentions s'affichent à partir de 3 boutiques, mêlées. Chaque boutique ne revoit que les siennes.")).toBeInTheDocument();
  });

  it("shows each mention with its count from 3 shops", () => {
    withTags([{ tag: "ON_TIME", count: 3 }, { tag: "COURTEOUS", count: 2 }]);
    const items = desktop().getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(expect.arrayContaining(["À l'heure3", "Courtois2"]));
  });

  it("no section when it could not be read", () => {
    withTags(undefined);
    expect(screen.queryByText("Ce que disent les boutiques")).toBeNull();
  });
});
