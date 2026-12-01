import { setViewport } from "@binah/ui/test/viewport";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  notFound: () => notFound(),
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const session = { user: { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: true } as Record<string, unknown> | null };
vi.mock("@/lib/session", () => ({ requireSession: async () => (session.user ? { user: session.user } : { user: null, next: "/sell/onboarding" }) }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Africa/Douala" }),
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "onboarding" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Answer = { status: number; data?: unknown };
const answers: Record<string, Answer> = {};
const calls: string[] = [];
const client = {
  GET: async (path: string) => {
    calls.push(path);
    const answer = answers[path]!;
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: OnboardingPage } = await import("@/app/(onboarding)/sell/onboarding/page");
const { default: AdminPage } = await import("@/app/(admin)/admin/page");
const { default: StorePage } = await import("@/app/(reader)/stores/[slug]/page");
const { checkApplication, submitApplication, approveShop } = await import("@/lib/shops-client");

const APPLICATION = {
  id: "s-1",
  slug: null,
  name: "Page Neuve",
  city: "YAOUNDE",
  district: "Bastos",
  status: "PENDING",
  submittedAt: "2026-12-01T09:00:00.000Z",
  reviewedAt: null,
};

beforeEach(() => {
  for (const key of Object.keys(answers)) delete answers[key];
  // No number verified yet, unless a test says so (story 03-02).
  answers["/v1/phone-verifications"] = { status: 200, data: { verified: null } };
  calls.length = 0;
  refresh.mockReset();
  SessionRefresh.mockClear();
  notFound.mockClear();
  for (const fn of Object.values(toast)) fn.mockReset();
  session.user = { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: true };
});

describe("/sell/onboarding: three states", () => {
  it("no application: the form, name / city / district", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    renderWithIntl(await OnboardingPage());
    expect(screen.getByRole("heading", { level: 1, name: "Ouvrir ma boutique" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nom de la boutique")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Yaoundé" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Douala" })).toBeInTheDocument();
    expect(screen.getByLabelText("Quartier")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer la demande" })).toBeEnabled();
  });

  it("pending: « en cours de vérification », no form", async () => {
    answers["/v1/shop-application"] = { status: 200, data: APPLICATION };
    renderWithIntl(await OnboardingPage());
    expect(screen.getByRole("heading", { level: 1, name: "Votre boutique est en cours de vérification." })).toBeInTheDocument();
    expect(screen.getByText(/Page Neuve · Bastos, Yaoundé/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Envoyer la demande" })).not.toBeInTheDocument();
  });

  it("approved: the way to /seller", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "APPROVED" } };
    renderWithIntl(await OnboardingPage());
    expect(screen.getByRole("heading", { level: 1, name: "Page Neuve est en ligne." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir mon espace libraire" })).toHaveAttribute("href", "/seller");
  });

  it("signed out, or meanwhile: the browser renews or signs in", async () => {
    answers["/v1/shop-application"] = { status: 401 };
    const meanwhile = (await OnboardingPage()) as { type: unknown; props: { next: string } };
    expect(meanwhile.type).toBe(SessionRefresh);
    expect(meanwhile.props.next).toBe("/sell/onboarding");
    session.user = null;
    calls.length = 0;
    const signedOut = (await OnboardingPage()) as { type: unknown };
    expect(signedOut.type).toBe(SessionRefresh);
    // No session, no call for its application.
    expect(calls).toEqual([]);
  });

  it("an unconfirmed address cannot send, and gets « Renvoyer le lien »", async () => {
    session.user = { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: false };
    answers["/v1/shop-application"] = { status: 404 };
    renderWithIntl(await OnboardingPage());
    expect(screen.getByText(/Confirmez votre adresse email pour envoyer la demande/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Renvoyer le lien" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer la demande" })).toBeDisabled();
    // No WhatsApp code either until the email is confirmed (review 1 of 03-02).
    expect(screen.getByText("Confirmez d’abord votre adresse email : le code part ensuite sur WhatsApp.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" })).toBeDisabled();
  });

  it("a number verified within 30 days: shown verified after a reload, and sent with the application (review 1 of 03-02)", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    answers["/v1/phone-verifications"] = {
      status: 200,
      data: { verified: { phone: "+237699124021", phoneMasked: "+237 6•• •• •• 21", verifiedAt: "2026-12-01T09:00:00.000Z" } },
    };
    renderWithIntl(await OnboardingPage());
    expect(screen.getByRole("heading", { name: "Votre numéro est vérifié." })).toBeInTheDocument();
    expect(calls).toContain("/v1/phone-verifications");
    const send = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 201 }));
    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page Neuve" } });
    fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
    fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toMatchObject({ phone: "+237699124021" });
    send.mockRestore();
  });

  it("« Renvoyer le lien » waits while it runs (one link per tap) and announces a failure", async () => {
    session.user = { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: false };
    answers["/v1/shop-application"] = { status: 404 };
    let answer!: (res: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    renderWithIntl(await OnboardingPage());
    const resend = screen.getByRole("button", { name: "Renvoyer le lien" });
    fireEvent.click(resend);
    expect(resend).toBeDisabled();
    expect(resend).toHaveAttribute("aria-busy", "true");
    fireEvent.click(resend);
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(async () => answer(new Response(null, { status: 500 })));
    expect(await screen.findByRole("alert")).toHaveTextContent("Le lien n’a pas pu être envoyé. Réessayez.");
    expect(screen.getByRole("button", { name: "Renvoyer le lien" })).toBeEnabled();
    fetchMock.mockRestore();
  });
});

describe("the application, in the browser", () => {
  it("checks the fields as the API does", () => {
    expect(checkApplication({ name: " ", city: "", district: "" })).toEqual({ name: "nameMissing", city: "cityMissing", district: "districtMissing" });
    expect(checkApplication({ name: "!!!", city: "GAROUA", district: "x".repeat(81) })).toEqual({
      name: "nameInvalid",
      city: "cityMissing",
      district: "districtLong",
    });
    expect(checkApplication({ name: "Éclat", city: "DOUALA", district: "Akwa" })).toEqual({});
  });

  it("refuses what the API refuses: a name with no Latin letter, a hidden character", () => {
    // The API's slug keeps only Latin letters and digits: these names would come back 400.
    for (const name of ["Βιβλία", "مكتبة", "书店"]) expect(checkApplication({ name, city: "DOUALA", district: "Akwa" })).toEqual({ name: "nameInvalid" });
    expect(checkApplication({ name: "Œuvres 2", city: "DOUALA", district: "Akwa" })).toEqual({});
    expect(checkApplication({ name: "Page\u0000Neuve", city: "DOUALA", district: "Akwa\u202e" })).toEqual({
      name: "nameHidden",
      district: "districtHidden",
    });
    expect(messages.onboarding.errors.nameInvalid).toBe("Le nom doit contenir au moins une lettre latine (a à z, accents compris) ou un chiffre.");
  });

  it("sends only name, city, district and the verified phone, tidied; maps the API's refusals", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 201 }));
    expect(
      await submitApplication({ name: "  Page   Neuve ", city: "YAOUNDE", district: " Bastos ", phone: "+237699124021" }, send as typeof fetch),
    ).toEqual({ ok: true });
    expect(send.mock.calls[0]![0]).toBe("/api/v1/shop-application");
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toEqual({ name: "Page Neuve", city: "YAOUNDE", district: "Bastos", phone: "+237699124021" });

    // No verified phone yet (story 03-02): nothing is sent.
    send.mockClear();
    expect(await submitApplication({ name: "Page", city: "YAOUNDE", district: "Bastos", phone: null }, send as typeof fetch)).toEqual({
      ok: false,
      fields: {},
      form: "phoneMissing",
    });
    expect(send).not.toHaveBeenCalled();

    const refusing = (code: string, status: number) => (async () => Response.json({ error: { code } }, { status })) as typeof fetch;
    const values = { name: "Page", city: "YAOUNDE", district: "Bastos", phone: "+237699124021" };
    expect(await submitApplication(values, refusing("PHONE_NOT_VERIFIED", 409))).toMatchObject({ form: "phoneNotVerified" });
    expect(await submitApplication(values, refusing("PHONE_IN_USE", 409))).toMatchObject({ form: "phoneInUse" });
    expect(await submitApplication(values, refusing("EMAIL_NOT_CONFIRMED", 403))).toMatchObject({ form: "emailNotConfirmed" });
    expect(await submitApplication(values, refusing("APPLICATION_EXISTS", 409))).toMatchObject({ form: "exists" });
    expect(await submitApplication(values, refusing("INVALID_SHOP_NAME", 400))).toMatchObject({ fields: { name: "nameInvalid" } });
    const hidden = (async () =>
      Response.json({ error: { code: "INVALID_SHOP_TEXT", details: [{ field: "district", rules: ["noControlOrFormat"] }] } }, { status: 400 })) as typeof fetch;
    expect(await submitApplication(values, hidden)).toEqual({ ok: false, fields: { district: "districtHidden" } });
  });

  it("a refused send announces each error and moves focus to the first invalid field: name, then city, then district", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    renderWithIntl(await OnboardingPage());
    const send = screen.getByRole("button", { name: "Envoyer la demande" });
    send.focus();
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByLabelText("Nom de la boutique")).toHaveFocus());
    const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(alerts).toEqual(["Indiquez le nom de la boutique.", "Choisissez une ville.", "Indiquez le quartier."]);
    // The same error, sent again: a new line, announced again.
    const first = screen.getAllByRole("alert")[0];
    fireEvent.click(send);
    await waitFor(() => expect(screen.getAllByRole("alert")[0]).not.toBe(first));

    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page Neuve" } });
    fireEvent.click(send);
    // The city group's first choice (Douala comes first).
    await waitFor(() => expect(screen.getAllByRole("radio")[0]).toHaveFocus());
    expect(screen.getAllByRole("radio")[0]).toHaveAccessibleName("Douala");

    fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
    send.focus();
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByLabelText("Quartier")).toHaveFocus());
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(["Indiquez le quartier."]);
  });

  it("the form shows a refusal under its field, and refreshes once sent", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input as string;
      if (url.endsWith("/phone-verifications"))
        return Response.json(
          { phoneMasked: "+237 6•• •• •• 21", expiresAt: new Date(Date.now() + 600_000).toISOString(), resendAfter: new Date(Date.now() + 60_000).toISOString() },
          { status: 201 },
        );
      if (url.endsWith("/phone-verifications/check")) return Response.json({ phoneMasked: "+237 6•• •• •• 21", verifiedAt: new Date().toISOString() });
      return new Response(null, { status: 201 });
    });
    renderWithIntl(await OnboardingPage());
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
    expect(await screen.findByText("Indiquez le nom de la boutique.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page Neuve" } });
    // A changed field loses its error until the next send.
    expect(screen.queryByText("Indiquez le nom de la boutique.")).not.toBeInTheDocument();
    const yaounde = screen.getByRole("radio", { name: "Yaoundé" });
    fireEvent.click(yaounde);
    expect(yaounde).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Douala" })).toHaveAttribute("aria-checked", "false");
    fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos" } });
    // The number is not verified yet: nothing leaves.
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
    expect(await screen.findByText("Vérifiez d’abord le numéro de la boutique avec le code WhatsApp.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    // The WhatsApp code (story 03-02), then the send.
    fireEvent.change(screen.getByLabelText("Numéro (+237)"), { target: { value: "6 99 12 40 21" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" }));
    fireEvent.change(await screen.findByLabelText("Code à 6 chiffres"), { target: { value: "471905" } });
    expect(await screen.findByText("Votre numéro est vérifié.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    // The chosen city is sent from the shared toggle group, with the verified number.
    const sent = fetchMock.mock.calls.find(([url]) => (url as string).endsWith("/shop-application"))!;
    expect(JSON.parse(sent[1]!.body as string)).toMatchObject({ city: "YAOUNDE", phone: "+237699124021" });
    fetchMock.mockRestore();
  });
});

describe("/admin: the shops to validate", () => {
  const SHOP = { ...APPLICATION, owner: { name: "Aïcha Ngono" } };
  // A desktop by default (the centred AlertDialog); the 390 px case sets its own width.
  beforeEach(() => {
    setViewport(1440);
  });

  it("lists each pending shop with its place, its owner, its date and « Valider »", async () => {
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [SHOP] } };
    renderWithIntl(await AdminPage());
    expect(screen.getByRole("heading", { level: 1, name: "Boutiques à valider" })).toBeInTheDocument();
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Page Neuve");
    expect(row).toHaveTextContent("Bastos, Yaoundé");
    expect(row).toHaveTextContent("Demandée par Aïcha Ngono le 1 décembre 2026");
    // Each row's button names its shop.
    expect(screen.getByRole("button", { name: "Valider Page Neuve" })).toHaveTextContent("Valider");
  });

  it("says when nothing waits; a lost session renews", async () => {
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [] } };
    renderWithIntl(await AdminPage());
    expect(screen.getByText("Aucune boutique n’attend de validation.")).toBeInTheDocument();
    answers["/v1/admin/shop-applications"] = { status: 401 };
    const element = (await AdminPage()) as { props: { next: string } };
    expect(element.props.next).toBe("/admin");
  });

  it("a reader or a seller (403) gets nothing from the page and no server error: the layout says « réservé »", async () => {
    answers["/v1/admin/shop-applications"] = { status: 403 };
    await expect(AdminPage()).resolves.toBeNull();
  });

  it("« Valider » asks first (AlertOverlay), then posts the shop's id and reads the list again", async () => {
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [SHOP] } };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    renderWithIntl(await AdminPage());
    // Cancelled: nothing is sent.
    fireEvent.click(screen.getByRole("button", { name: "Valider Page Neuve" }));
    const asked = await screen.findByRole("alertdialog", { name: "Valider Page Neuve ?" });
    expect(asked).toHaveTextContent("Elle sera en ligne et son propriétaire deviendra libraire.");
    fireEvent.click(within(asked).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
    // Confirmed: approved.
    fireEvent.click(screen.getByRole("button", { name: "Valider Page Neuve" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Valider Page Neuve ?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(toast.success).toHaveBeenCalledWith("Page Neuve est validée et en ligne.");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/admin/shop-applications/s-1/approve");
    fetchMock.mockRestore();
    const conflict = (async () => new Response(null, { status: 409 })) as typeof fetch;
    expect(await approveShop("s-1", conflict)).toEqual({ ok: false, error: "notPending" });
  });

  it("after a confirmed approval, focus moves to the next row's « Valider », else to the list heading", async () => {
    const OTHER = { ...SHOP, id: "s-2", name: "Livres du Wouri" };
    const approveVia = async (name: string) => {
      fireEvent.click(screen.getByRole("button", { name: `Valider ${name}` }));
      const dialog = await screen.findByRole("alertdialog", { name: `Valider ${name} ?` });
      fireEvent.click(within(dialog).getByRole("button", { name: "Valider" }));
      await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
      refresh.mockReset();
    };
    // Approved: the next row's « Valider ».
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [SHOP, OTHER] } };
    let fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const { unmount } = renderWithIntl(await AdminPage());
    await approveVia("Page Neuve");
    await waitFor(() => expect(screen.getByRole("button", { name: "Valider Livres du Wouri" })).toHaveFocus());
    unmount();
    fetchMock.mockRestore();
    // Already reviewed (notPending), last row: the list heading.
    fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ error: { code: "NOT_PENDING" } }, { status: 409 }));
    renderWithIntl(await AdminPage());
    await approveVia("Livres du Wouri");
    const heading = screen.getByRole("heading", { level: 1, name: "Boutiques à valider" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute("tabindex", "-1");
    fetchMock.mockRestore();
  });

  it("confirms in a bottom drawer at 390 px", async () => {
    setViewport(390);
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [SHOP] } };
    renderWithIntl(await AdminPage());
    fireEvent.click(screen.getByRole("button", { name: "Valider Page Neuve" }));
    expect(await screen.findByRole("alertdialog", { name: "Valider Page Neuve ?" })).toHaveAttribute("data-overlay-mode", "alert-drawer");
  });

  it("a 409 says why: already reviewed, or the owner's account is gone (nothing approved)", async () => {
    const refusing = (code: string) => (async () => Response.json({ error: { code } }, { status: 409 })) as typeof fetch;
    expect(await approveShop("s-1", refusing("NOT_PENDING"))).toEqual({ ok: false, error: "notPending" });
    expect(await approveShop("s-1", refusing("OWNER_GONE"))).toEqual({ ok: false, error: "ownerGone" });
    expect(await approveShop("s-1", (async () => new Response(null, { status: 404 })) as typeof fetch)).toEqual({ ok: false, error: "notPending" });

    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [SHOP] } };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ error: { code: "OWNER_GONE" } }, { status: 409 }));
    renderWithIntl(await AdminPage());
    fireEvent.click(screen.getByRole("button", { name: "Valider Page Neuve" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Valider Page Neuve ?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Le compte qui a demandé cette boutique n’existe plus."));
    expect(toast.info).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });
});

describe("/stores/[slug]", () => {
  it("shows an approved shop's name and place", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: { slug: "page-neuve", name: "Page Neuve", city: "DOUALA", district: "Akwa" } };
    renderWithIntl(await StorePage({ params: Promise.resolve({ slug: "page-neuve" }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Page Neuve" })).toBeInTheDocument();
    expect(screen.getByText("Akwa, Douala")).toBeInTheDocument();
  });

  it("any other slug, pending included, is a real 404", async () => {
    answers["/v1/stores/{slug}"] = { status: 404 };
    await expect(StorePage({ params: Promise.resolve({ slug: "en-attente" }) })).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(notFound).toHaveBeenCalledOnce();
  });
});
