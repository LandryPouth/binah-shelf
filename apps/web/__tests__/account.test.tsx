import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "@binah/ui/test/viewport";
import type { AccountDevice, AccountProfile } from "@/components/account/my-account/types";
import { renderWithIntl } from "./intl";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
  usePathname: () => "/account",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const { AccountView } = await import("@/components/account/my-account/account-view");
const { changePassword, checkName, deleteAccount, rename } = await import("@/lib/account-client");

const fetchMock = vi.fn<typeof fetch>();
const noContent = () => fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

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

const show = (profile: Partial<AccountProfile> = {}, devices = DEVICES) =>
  renderWithIntl(<AccountView profile={{ ...PROFILE, ...profile }} devices={devices} />);
const desktop = () => within(document.querySelector<HTMLElement>('[data-slot="account-desktop"]')!);
const mobile = () => within(document.querySelector<HTMLElement>('[data-slot="account-mobile"]')!);

describe("/account", () => {
  beforeEach(() => {
    for (const fn of [replace, refresh, fetchMock]) fn.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    setViewport(1440);
  });

  it("no figures without orders: who the reader is, and no sentence of numbers", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Aïcha Ngono" })).toBeInTheDocument();
    expect(screen.getByText("aicha@example.com · membre depuis mars 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Cette année|livres lus|économisé|commandes\b/);
    expect(screen.queryByText(/^\d+$/)).toBeNull();
  });

  it("shows the three « à venir » sections in their place, each a full state with its heading", () => {
    show();
    for (const title of ["Adresses de livraison", "Numéros Mobile Money", "Ce qu’on vous envoie"]) {
      const heading = desktop().getByRole("heading", { level: 2, name: title });
      const state = heading.closest("section")!;
      expect(within(state).getByText("À venir")).toBeInTheDocument();
      expect(state.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(mobile().getByRole("button", { name: /Adresses.*À venir, avec la commande/ })).toBeInTheDocument();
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
  });

  it("drawer vs dialog: « Se déconnecter » confirms in a bottom drawer at 390 px, a centred dialog at 1440 px", async () => {
    setViewport(390);
    const { unmount } = show();
    fireEvent.click(mobile().getByRole("button", { name: "Se déconnecter" }));
    const drawer = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    expect(drawer).toHaveTextContent("Pour revenir : votre email et votre mot de passe.");
    unmount();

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
  });

  it("asks for the current password; a wrong one shows « Mot de passe actuel incorrect. »", async () => {
    show();
    fireEvent.click(desktop().getByRole("button", { name: "Changer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Changer mon mot de passe" }));
    fireEvent.change(dialog.getByLabelText("Mot de passe actuel"), { target: { value: "pas-le-bon" } });
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "INVALID_CREDENTIALS" } }), { status: 400 }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Mot de passe actuel incorrect.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("an account opened with Google chooses its first password without a current one", async () => {
    show({ hasPassword: false, providers: ["google"] });
    expect(desktop().getByText("Pas encore de mot de passe : vous vous connectez avec Google.")).toBeInTheDocument();
    fireEvent.click(desktop().getByRole("button", { name: "Choisir" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Choisir un mot de passe" }));
    expect(dialog.queryByLabelText("Mot de passe actuel")).toBeNull();
    fireEvent.change(dialog.getByLabelText("Nouveau mot de passe"), { target: { value: "nouveau-pass9" } });
    noContent();
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ body: JSON.stringify({ new: "nouveau-pass9" }) });
  });

  it("deletion asks for « SUPPRIMER », typed: anything else sends nothing; then signed out, home", async () => {
    show();
    fireEvent.click(desktop().getByRole("button", { name: "Supprimer" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Supprimer mon compte ?" }));
    const field = dialog.getByLabelText("Tapez SUPPRIMER pour confirmer");
    fireEvent.change(field, { target: { value: "supprimer" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Tapez SUPPRIMER, en majuscules.");
    expect(fetchMock).not.toHaveBeenCalled();

    noContent();
    fireEvent.change(field, { target: { value: "SUPPRIMER" } });
    fireEvent.click(dialog.getByRole("button", { name: "Supprimer mon compte" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ confirmation: "SUPPRIMER" }) }),
    );
  });

  it("on mobile, « Données & sécurité » opens in a bottom drawer with the devices", async () => {
    setViewport(390);
    show();
    fireEvent.click(mobile().getByRole("button", { name: /Données & sécurité/ }));
    const drawer = await screen.findByRole("dialog", { name: "Données & sécurité" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByText("Cet appareil")).toBeInTheDocument();
  });
});

describe("account-client", () => {
  beforeEach(() => fetchMock.mockReset());

  it("checks the name as the API does: trimmed, 1 to 80 characters", () => {
    expect(checkName("   ")).toBe("nameMissing");
    expect(checkName("a".repeat(81))).toBe("nameLong");
    expect(checkName(` ${"a".repeat(80)} `)).toBeNull();
  });

  it("sends nothing for an invalid name, password or confirmation", async () => {
    expect(await rename("", fetchMock)).toEqual({ ok: false, error: "nameMissing" });
    expect(await changePassword("", "nouveau-pass9", fetchMock)).toEqual({ ok: false, error: "passwordMissing" });
    expect(await changePassword("ancien", "court", fetchMock)).toEqual({ ok: false, error: "passwordShort" });
    expect(await deleteAccount("SUPPRIME", fetchMock)).toEqual({ ok: false, error: "confirmation" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renews the session once when the password change meets an expired access token", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await changePassword("ancien-pass", "nouveau-pass9", fetchMock)).toEqual({ ok: true });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/auth/password/change",
      "/api/v1/auth/renew",
      "/api/v1/auth/password/change",
    ]);
  });
});
