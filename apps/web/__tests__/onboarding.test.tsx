import { setViewport } from "@binah/ui/test/viewport";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const push = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push }),
  notFound: () => notFound(),
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const session = { user: { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: true } as Record<string, unknown> | null };
vi.mock("@/lib/session", () => ({ requireSession: async () => (session.user ? { user: session.user } : { user: null, next: "/sell/onboarding" }) }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Africa/Douala" }),
  getLocale: async () => "fr",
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

const { default: OnboardingPage } = await import("@/app/[locale]/(onboarding)/sell/onboarding/page");
const { checkProfile, saveDraft, submitApplication, EMPTY_PROFILE } = await import("@/lib/shops-client");

const APPLICATION = {
  id: "s-1",
  slug: null,
  name: "Page Neuve",
  city: "YAOUNDE",
  district: "Bastos",
  tagline: "Librairie de quartier : littérature africaine et jeunesse.",
  address: "Rue 1.839, en face de la pharmacie",
  specialities: ["LITTERATURE_AFRICAINE", "JEUNESSE"],
  activityType: "SHOP_WITH_PREMISES",
  status: "PENDING",
  reviewNote: null,
  submittedAt: "2026-12-01T09:00:00.000Z",
  reviewedAt: null,
  updatedAt: "2026-12-01T09:00:00.000Z",
};
const DRAFT = { ...APPLICATION, status: "DRAFT", submittedAt: null, tagline: null, address: null, specialities: [], activityType: null };
const VERIFIED = { verified: { phone: "+237699124021", phoneMasked: "+237 6•• •• •• 21", verifiedAt: "2026-12-01T09:00:00.000Z" } };

/** The page as the server renders it, with `?edit=1` when asked. */
const page = async (edit = false) => renderWithIntl(await OnboardingPage({ searchParams: Promise.resolve(edit ? { edit: "1" } : {}) }));
const preview = () => within(screen.getByRole("complementary", { name: "Aperçu de votre vitrine" }));
const next = () => fireEvent.click(screen.getByRole("button", { name: "Continuer" }));

/** The browser's calls to the API, answered by `reply` (201 with the draft by default). */
function browser(reply: (url: string, init?: RequestInit) => Response | Promise<Response> = () => Response.json(DRAFT, { status: 201 })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => reply(input as string, init));
}

/** Step 2, filled as on the board. */
function fillShop() {
  fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page 237" } });
  fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Librairie de quartier à Bastos." } });
  fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
  fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos" } });
  fireEvent.change(screen.getByLabelText("Adresse et repère"), { target: { value: "Rue 1.839, en face de la pharmacie" } });
  fireEvent.click(screen.getByRole("button", { name: "Littérature africaine" }));
  fireEvent.click(screen.getByRole("button", { name: "Jeunesse" }));
  fireEvent.click(screen.getByRole("radio", { name: /Librairie avec local/ }));
}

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
  setViewport(1440);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("/sell/onboarding: the steps (story 03-03)", () => {
  it("no application: step 1 « Votre compte » with the account's name, then step 2 « La boutique »", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    await page();
    expect(screen.getByText("Étape 1 sur 5")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Votre compte." })).toBeInTheDocument();
    expect(screen.getByText(/connecté en tant que Aïcha/)).toBeInTheDocument();
    const steps = screen.getByRole("list", { name: "Étapes d’ouverture" });
    expect(within(steps).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["1Votre compte", "2La boutique", "3Remise des colis", "4Versements", "5Vérification"]);
    expect(within(steps).getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "step");
    next();
    expect(screen.getByText("Étape 2 sur 5")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Présentez votre boutique." })).toHaveFocus();
    expect(within(steps).getAllByRole("listitem")[0]).toHaveTextContent("✓Votre compte");
    for (const label of ["Nom de la boutique", "En une phrase", "Quartier", "Adresse et repère"]) expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Douala", "Yaoundé", "Kribi", "Limbe", "Buea", "Bafang", "Bafoussam",
      "Librairie avec localRegistre de commerce (RCCM) vérifié par l’équipe, par appel ou visite",
      "Stand ou bouquiniste de marchéVotre pièce d’identité suffit",
    ]);
    for (const chip of ["Littérature africaine", "Jeunesse", "Neuf", "Occasion", "Scolaire", "BD & mangas", "Universitaire", "Anglais"])
      expect(screen.getByRole("button", { name: chip })).toHaveAttribute("aria-pressed", "false");
    // No draft yet: nothing saved, nothing claimed.
    expect(screen.queryByText(/Enregistré automatiquement/)).not.toBeInTheDocument();
  });

  it("preview follows the fields", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    await page();
    next();
    expect(preview().getByText("Votre boutique")).toBeInTheDocument();
    expect(preview().getByText("Pas encore visible : vérification à l’étape 5")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "P" } });
    expect(preview().getByText("P", { selector: "b" })).toBeInTheDocument();
    fillShop();
    expect(preview().getByText("Page 237")).toBeInTheDocument();
    expect(preview().getByText("Bastos, Yaoundé")).toBeInTheDocument();
    expect(preview().getByText("Librairie de quartier à Bastos.")).toBeInTheDocument();
    expect(preview().getByText("Littérature africaine · Jeunesse")).toBeInTheDocument();
    expect(screen.getByText("31 / 120 caractères")).toBeInTheDocument();
    // The chips keep the board's order, whatever the order of the taps.
    fireEvent.click(screen.getByRole("button", { name: "Jeunesse" }));
    fireEvent.click(screen.getByRole("button", { name: "Neuf" }));
    fireEvent.click(screen.getByRole("button", { name: "Jeunesse" }));
    expect(preview().getByText("Littérature africaine · Jeunesse · Neuf")).toBeInTheDocument();
  });

  it("a contact detail in the name, district or address is said under the field while typing (14-02)", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    await page();
    next();
    const name = screen.getByLabelText("Nom de la boutique");
    fireEvent.change(name, { target: { value: "Librairie 6 77 12 34 56" } });
    expect(await screen.findByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.", undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(name, { target: { value: "Librairie.cm" } });
    await waitFor(() => expect(screen.queryByText(/Retirez/)).toBeNull(), { timeout: 2000 });

    const district = screen.getByLabelText("Quartier");
    fireEvent.change(district, { target: { value: "Bastos 699 // 12 // 34 // 56" } });
    expect(await screen.findByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.", undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(district).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(district, { target: { value: "Bastos" } });
    await waitFor(() => expect(screen.queryByText(/Retirez/)).toBeNull(), { timeout: 2000 });

    const address = screen.getByLabelText("Adresse et repère");
    fireEvent.change(address, { target: { value: "Akwa, voir monsite . cm" } });
    expect(await screen.findByText("Retirez le lien : les lecteurs commandent sur Binah.", undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(address).toHaveAttribute("aria-invalid", "true");
  });

  it("on a phone, the preview opens in a bottom drawer « Aperçu »", async () => {
    setViewport(390);
    answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, tagline: "Une phrase." } };
    await page();
    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page 237" } });
    fireEvent.click(screen.getByRole("button", { name: "Aperçu" }));
    const drawer = await screen.findByRole("dialog", { name: "Aperçu de votre vitrine" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByText("Page 237")).toBeInTheDocument();
    expect(within(drawer).getByText("Une phrase.")).toBeInTheDocument();
  });

  it("« Continuer » without a draft needs only the name, the city and the district; the rest may wait (review 1)", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    const send = browser((_url, init) => Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }, { status: 201 }));
    const { unmount } = await page();
    next();
    next();
    await waitFor(() => expect(screen.getByLabelText("Nom de la boutique")).toHaveFocus());
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Indiquez le nom de la boutique.",
      "Choisissez une ville.",
      "Indiquez le quartier.",
    ]);
    expect(send).not.toHaveBeenCalled();
    // A changed field loses its error.
    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page 237" } });
    expect(screen.queryByText("Indiquez le nom de la boutique.")).not.toBeInTheDocument();
    // A sentence too long is refused at once, even half-way.
    fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "x".repeat(121) } });
    fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
    fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos" } });
    next();
    await waitFor(() => expect(screen.getByLabelText("En une phrase")).toHaveFocus());
    expect(screen.getByRole("alert")).toHaveTextContent("120 caractères au plus.");
    // Leaving a field may save the draft (review 2), never with the sentence refused.
    for (const [, init] of send.mock.calls) expect(JSON.parse(init!.body as string)).not.toHaveProperty("tagline");
    fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "" } });
    next();
    expect(await screen.findByRole("heading", { level: 1, name: "Remise des colis." })).toBeInTheDocument();
    expect(send.mock.calls[0]![1]!.method).toBe("POST");
    expect(JSON.parse(send.mock.calls.at(-1)![1]!.body as string)).toEqual({
      name: "Page 237",
      tagline: "",
      city: "YAOUNDE",
      district: "Bastos",
      address: "",
      specialities: [],
    });
    // Back later: the half-filled draft resumes at step 2, as saved.
    const saved = { ...DRAFT, ...JSON.parse(send.mock.calls.at(-1)![1]!.body as string), tagline: null, address: null, updatedAt: new Date().toISOString() };
    unmount();
    answers["/v1/shop-application"] = { status: 200, data: saved };
    await page();
    expect(screen.getByText("Étape 2 sur 5")).toBeInTheDocument();
    expect(screen.getByLabelText("Nom de la boutique")).toHaveValue("Page 237");
    expect(screen.getByText(/^Enregistré automatiquement · \d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it("step 2 saves itself 1.5 s after the last change, and on leaving a field; a failed save says so (review 1)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, updatedAt: "2026-11-30T13:32:00.000Z" } };
      let fail = false;
      const send = browser((_url, init) =>
        fail ? new Response(null, { status: 500 }) : Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }),
      );
      await page();
      expect(screen.getByText("Enregistré automatiquement · 30 nov., 14:32")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Une" } });
      fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Une phrase." } });
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(send).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(600));
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]![1]!.method).toBe("PATCH");
      expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toMatchObject({ name: "Page Neuve", tagline: "Une phrase.", specialities: [] });
      // The label is the real save's time, not the page's.
      expect(await screen.findByText(/^Enregistré automatiquement · \d{2}:\d{2}$/)).toBeInTheDocument();
      // Leaving a field saves at once.
      fireEvent.change(screen.getByLabelText("Adresse et repère"), { target: { value: "Rue 1" } });
      fireEvent.blur(screen.getByLabelText("Adresse et repère"));
      await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
      expect(JSON.parse(send.mock.calls[1]![1]!.body as string)).toMatchObject({ address: "Rue 1" });
      // Nothing changed since: no save.
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(send).toHaveBeenCalledTimes(2);
      // A failed save says so, discreetly, without an alert.
      fail = true;
      fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos Nord" } });
      await act(() => vi.advanceTimersByTimeAsync(1600));
      expect(await screen.findByText("Modifications non enregistrées : nouvel essai à la prochaine modification")).toBeInTheDocument();
      expect(screen.queryByText(/^Enregistré automatiquement/)).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      // A frame or a timer left to the fake clock would never run after it (jsdom's frames).
      await act(() => vi.runOnlyPendingTimersAsync());
      vi.useRealTimers();
    }
  });

  it("a field the draft cannot take is left out, named, and the label stops claiming a save (review 2)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, updatedAt: "2026-11-30T13:32:00.000Z" } };
      const send = browser((_url, init) => Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }));
      await page();
      // Pasted from WhatsApp: a zero-width space.
      fireEvent.change(screen.getByLabelText("Adresse et repère"), { target: { value: "Rue\u200B1" } });
      fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Une phrase." } });
      await act(() => vi.advanceTimersByTimeAsync(1600));
      await waitFor(() => expect(send).toHaveBeenCalledOnce());
      const body = JSON.parse(send.mock.calls[0]![1]!.body as string);
      expect(body.tagline).toBe("Une phrase.");
      expect(body).not.toHaveProperty("address");
      expect(await screen.findByText("Modifications non enregistrées : nouvel essai à la prochaine modification")).toBeInTheDocument();
      expect(screen.queryByText(/^Enregistré automatiquement/)).not.toBeInTheDocument();
      expect(screen.getByText("L’adresse contient un caractère invisible : retapez-la.")).toBeInTheDocument();
      // Retyped: saved, and the label says so again.
      fireEvent.change(screen.getByLabelText("Adresse et repère"), { target: { value: "Rue 1" } });
      await act(() => vi.advanceTimersByTimeAsync(1600));
      await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
      expect(JSON.parse(send.mock.calls[1]![1]!.body as string)).toMatchObject({ address: "Rue 1" });
      expect(await screen.findByText(/^Enregistré automatiquement · \d{2}:\d{2}$/)).toBeInTheDocument();
    } finally {
      // A frame or a timer left to the fake clock would never run after it (jsdom's frames).
      await act(() => vi.runOnlyPendingTimersAsync());
      vi.useRealTimers();
    }
  });

  it("a name emptied on a draft is not saved as empty: its error on leaving the field, the label unsaved (review 2)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, updatedAt: "2026-11-30T13:32:00.000Z" } };
      const send = browser((_url, init) => Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }));
      await page();
      const name = screen.getByLabelText("Nom de la boutique");
      fireEvent.change(name, { target: { value: "" } });
      fireEvent.blur(name);
      expect(await screen.findByText("Indiquez le nom de la boutique.")).toBeInTheDocument();
      expect(await screen.findByText("Modifications non enregistrées : nouvel essai à la prochaine modification")).toBeInTheDocument();
      for (const [, init] of send.mock.calls) expect(JSON.parse(init!.body as string)).not.toHaveProperty("name");
      // Nothing recorded as saved: the next name is sent.
      fireEvent.change(name, { target: { value: "Page Neuve" } });
      await act(() => vi.advanceTimersByTimeAsync(1600));
      await waitFor(() => expect(JSON.parse(send.mock.calls.at(-1)![1]!.body as string)).toMatchObject({ name: "Page Neuve" }));
      expect(await screen.findByText(/^Enregistré automatiquement · \d{2}:\d{2}$/)).toBeInTheDocument();
    } finally {
      // A frame or a timer left to the fake clock would never run after it (jsdom's frames).
      await act(() => vi.runOnlyPendingTimersAsync());
      vi.useRealTimers();
    }
  });

  it("« Continuer » keeps what is typed while it saves, and waits for an autosave already sent: one POST (review 2)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      answers["/v1/shop-application"] = { status: 404 };
      const pending: ((res: Response) => void)[] = [];
      const send = browser((_url, init) => new Promise<Response>((resolve) => pending.push(() => resolve(Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }, { status: init!.method === "POST" ? 201 : 200 }))) as never));
      await page();
      next();
      fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "Page 237" } });
      fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
      fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos  " } });
      await act(() => vi.advanceTimersByTimeAsync(1600));
      expect(send).toHaveBeenCalledOnce();
      // The autosave's POST is still on its way: « Continuer » waits for it, then has nothing more to send.
      next();
      // Typed while « Continuer » waits.
      fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Une phrase." } });
      await act(async () => pending.shift()!(undefined as never));
      await waitFor(() => expect(send.mock.calls.length).toBeGreaterThanOrEqual(2));
      await act(async () => pending.shift()?.(undefined as never));
      expect(await screen.findByRole("heading", { level: 1, name: "Remise des colis." })).toBeInTheDocument();
      expect(send.mock.calls.map(([, init]) => init!.method)).toEqual(["POST", "PATCH"]);
      expect(JSON.parse(send.mock.calls[1]![1]!.body as string)).toMatchObject({ tagline: "Une phrase." });
      fireEvent.click(screen.getByRole("button", { name: "Retour" }));
      expect(screen.getByLabelText("En une phrase")).toHaveValue("Une phrase.");
    } finally {
      // A frame or a timer left to the fake clock would never run after it (jsdom's frames).
      await act(() => vi.runOnlyPendingTimersAsync());
      vi.useRealTimers();
    }
  });

  it("leaving the page sends the change not yet saved, as a request that outlives it (review 2)", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT } };
    const send = browser((_url, init) => Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }));
    await page();
    fireEvent.change(screen.getByLabelText("En une phrase"), { target: { value: "Une phrase." } });
    expect(send).not.toHaveBeenCalled();
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockRestore();
    await waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send.mock.calls[0]![1]!.keepalive).toBe(true);
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toMatchObject({ tagline: "Une phrase." });
    // `pagehide` too (the tab closed), once something changed.
    fireEvent.change(screen.getByLabelText("Adresse et repère"), { target: { value: "Rue 1" } });
    fireEvent(window, new Event("pagehide"));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls[1]![1]!.keepalive).toBe(true);
  });

  it("step 5 checks every field before sending: a missing one sends the reader back to step 2, marked (review 1)", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, tagline: "Une phrase." } };
    answers["/v1/phone-verifications"] = { status: 200, data: VERIFIED };
    const send = browser((_url, init) => Response.json({ ...DRAFT, tagline: "Une phrase.", ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }));
    await page();
    // « Continuer » moves on with fields still missing.
    next();
    await screen.findByRole("heading", { level: 1, name: "Remise des colis." });
    next();
    next();
    expect(screen.getByText("Étape 5 sur 5")).toBeInTheDocument();
    // The summary never shows an empty line: what is missing says so.
    const summary = within(screen.getByRole("region", { name: "Votre demande" }));
    expect(summary.getAllByText("À compléter")).toHaveLength(3);
    expect(summary.getByText("Une phrase.")).toBeInTheDocument();
    send.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    expect(await screen.findByText("Étape 2 sur 5")).toBeInTheDocument();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Indiquez l’adresse et un repère.",
      "Choisissez au moins ce que vous vendez surtout.",
      "Choisissez le type d’activité.",
    ]);
    await waitFor(() => expect(screen.getByLabelText("Adresse et repère")).toHaveFocus());
    expect(send.mock.calls.map(([url]) => url)).not.toContain("/api/v1/shop-application/submit");
  });

  it("the first « Continuer » of step 2 creates the draft, the next ones save it; step 3 is « à venir », step 4 says when the payout number is set", async () => {
    answers["/v1/shop-application"] = { status: 404 };
    // The API answers the draft it saved: what was sent, tidied.
    const send = browser((_url, init) => Response.json({ ...DRAFT, ...JSON.parse(init!.body as string), updatedAt: new Date().toISOString() }, { status: 201 }));
    await page();
    next();
    fillShop();
    fireEvent.change(screen.getByLabelText("Nom de la boutique"), { target: { value: "  Page   237 " } });
    next();
    expect(await screen.findByRole("heading", { level: 1, name: "Remise des colis." })).toHaveFocus();
    expect(send.mock.calls[0]![0]).toBe("/api/v1/shop-application");
    expect(send.mock.calls[0]![1]!.method).toBe("POST");
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toEqual({
      name: "Page 237",
      tagline: "Librairie de quartier à Bastos.",
      city: "YAOUNDE",
      district: "Bastos",
      address: "Rue 1.839, en face de la pharmacie",
      specialities: ["LITTERATURE_AFRICAINE", "JEUNESSE"],
      activityType: "SHOP_WITH_PREMISES",
    });
    expect(screen.getByText(/^Enregistré automatiquement · \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(screen.getByText("À venir")).toBeInTheDocument();
    next();
    expect(screen.getByRole("heading", { level: 1, name: "Versements." })).toBeInTheDocument();
    // Story 08-05: the setting exists, after the approval.
    expect(screen.getByText("Une fois votre boutique validée, indiquez dans Réglages › Versements le numéro Mobile Money qui recevra vos ventes.")).toBeInTheDocument();
    expect(screen.getByText("Après validation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(screen.getByLabelText("Nom de la boutique")).toHaveValue("Page 237");
    // Nothing changed: nothing sent again; a change is saved by PATCH.
    next();
    await screen.findByRole("heading", { level: 1, name: "Remise des colis." });
    expect(send).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    fireEvent.change(screen.getByLabelText("Quartier"), { target: { value: "Bastos Nord" } });
    next();
    await screen.findByRole("heading", { level: 1, name: "Remise des colis." });
    expect(send.mock.calls[1]![1]!.method).toBe("PATCH");
  });

  it("resumes at the saved step", async () => {
    // A draft whose profile lacks fields: step 2, with its fields and the last save.
    answers["/v1/shop-application"] = { status: 200, data: { ...DRAFT, tagline: "Une phrase.", updatedAt: "2026-11-30T13:32:00.000Z" } };
    const { unmount } = await page();
    expect(screen.getByText("Étape 2 sur 5")).toBeInTheDocument();
    expect(screen.getByLabelText("Nom de la boutique")).toHaveValue("Page Neuve");
    expect(screen.getByLabelText("En une phrase")).toHaveValue("Une phrase.");
    expect(screen.getByRole("radio", { name: "Yaoundé" })).toHaveAttribute("aria-checked", "true");
    // Saved another day: its date and its time, in Yaoundé.
    expect(screen.getByText("Enregistré automatiquement · 30 nov., 14:32")).toBeInTheDocument();
    unmount();
    // A complete profile: step 5, nothing left before it.
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT", submittedAt: null } };
    await page();
    expect(screen.getByText("Étape 5 sur 5")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Vérification." })).toBeInTheDocument();
  });

  it("step 5: the number, the summary, the call to come; « Envoyer ma demande » sends the verified number", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT", submittedAt: null } };
    answers["/v1/phone-verifications"] = { status: 200, data: VERIFIED };
    const send = browser(() => Response.json({ ...APPLICATION }, { status: 200 }));
    await page();
    expect(screen.getByRole("heading", { name: "Votre numéro est vérifié." })).toBeInTheDocument();
    const summary = within(screen.getByRole("region", { name: "Votre demande" }));
    expect(summary.getByText("Bastos, Yaoundé")).toBeInTheDocument();
    expect(summary.getByText("Littérature africaine · Jeunesse")).toBeInTheDocument();
    expect(summary.getByText("Librairie avec local")).toBeInTheDocument();
    expect(summary.getByText("L’équipe vous appelle pour vérifier votre pièce d’identité et votre RCCM.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(send.mock.calls[0]![0]).toBe("/api/v1/shop-application/submit");
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toEqual({ phone: "+237699124021" });
  });

  it("step 5 without a verified number sends nothing; a market stand needs only the identity document", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT", activityType: "MARKET_STAND" } };
    const send = browser();
    await page();
    expect(screen.getByText("L’équipe vous appelle pour vérifier votre pièce d’identité.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    expect(await screen.findByText("Vérifiez d’abord le numéro de la boutique avec le code WhatsApp.")).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
    // « Modifier » goes back to step 2.
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(screen.getByText("Étape 2 sur 5")).toBeInTheDocument();
  });

  it("the API's refusal of a missing field sends the reader back to step 2, the field named", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT" } };
    answers["/v1/phone-verifications"] = { status: 200, data: VERIFIED };
    browser(() => Response.json({ error: { code: "APPLICATION_INCOMPLETE", details: [{ field: "address", rules: ["required"] }] } }, { status: 400 }));
    await page();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    expect(await screen.findByText("Indiquez l’adresse et un repère.")).toBeInTheDocument();
    expect(screen.getByText("Étape 2 sur 5")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Adresse et repère")).toHaveFocus());
  });

  it("an unconfirmed address cannot send, and gets « Renvoyer le lien »; « Renvoyer » waits while it runs", async () => {
    session.user = { id: "u-1", name: "Aïcha", email: "a@example.com", role: "READER", emailVerified: false };
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT" } };
    let answer!: (res: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    await page();
    expect(screen.getByText(/Confirmez votre adresse email pour envoyer la demande/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer ma demande" })).toBeDisabled();
    // No WhatsApp code either until the email is confirmed (review 1 of 03-02).
    expect(screen.getByRole("button", { name: "Recevoir le code sur WhatsApp" })).toBeDisabled();
    const resend = screen.getByRole("button", { name: "Renvoyer le lien" });
    fireEvent.click(resend);
    expect(resend).toHaveAttribute("aria-busy", "true");
    fireEvent.click(resend);
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(async () => answer(new Response(null, { status: 500 })));
    expect(await screen.findByRole("alert")).toHaveTextContent("Le lien n’a pas pu être envoyé. Réessayez.");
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
});

describe("/sell/onboarding: status screens", () => {
  it("pending: « en cours de vérification », full height, no steps", async () => {
    answers["/v1/shop-application"] = { status: 200, data: APPLICATION };
    await page();
    expect(screen.getByRole("heading", { level: 1, name: "Votre boutique est en cours de vérification." })).toBeInTheDocument();
    expect(screen.getByText("Nous revenons vers vous par email.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Envoyer ma demande" })).not.toBeInTheDocument();
    expect(calls).not.toContain("/v1/phone-verifications");
  });

  it("changes requested: the team's note and « Modifier ma demande », then the steps with the note", async () => {
    const note = "Précisez le repère : quelle pharmacie ?";
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "CHANGES_REQUESTED", reviewNote: note } };
    const { unmount } = await page();
    expect(screen.getByRole("heading", { level: 1, name: "L’équipe vous demande une modification." })).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Modifier ma demande" })).toHaveAttribute("href", "/sell/onboarding?edit=1");
    unmount();
    await page(true);
    expect(screen.getByText(`Demande de l’équipe : ${note}`)).toBeInTheDocument();
    expect(screen.getByText("Étape 5 sur 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer ma demande" })).toBeInTheDocument();
  });

  it("refused: the reason, « Modifier ma demande » (story 03-04) and « Nous contacter »; approved: « Aller à mon espace »", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "REFUSED", reviewNote: "Nous ne vendons pas de manuels piratés." } };
    const { unmount } = await page();
    expect(screen.getByRole("heading", { level: 1, name: "Votre demande n’a pas été retenue." })).toBeInTheDocument();
    expect(screen.getByText("Nous ne vendons pas de manuels piratés.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nous contacter" })).toHaveAttribute("href", "/help");
    expect(screen.getByRole("button", { name: "Modifier ma demande" })).toBeInTheDocument();
    unmount();
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "APPROVED", slug: "page-neuve" } };
    await page(true);
    expect(screen.getByRole("heading", { level: 1, name: "Votre boutique est en ligne" })).toBeInTheDocument();
    expect(screen.getByText(/Page Neuve est visible des lecteurs/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Aller à mon espace" })).toHaveAttribute("href", "/seller");
  });

  it("« Modifier ma demande » reopens a refused application, then the steps show the reason (story 03-04)", async () => {
    const reason = "Nous ne vendons pas de manuels piratés.";
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "REFUSED", reviewNote: reason } };
    const fetchMock = browser(() => Response.json({ ...APPLICATION, status: "DRAFT", reviewNote: reason }));
    const { unmount } = await page();
    fireEvent.click(screen.getByRole("button", { name: "Modifier ma demande" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/shop-application/reopen");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "POST" });
    expect(push).toHaveBeenCalledWith("/sell/onboarding");
    expect(toast.error).not.toHaveBeenCalled();
    unmount();
    // Reopened: a draft again, the steps, with the refusal's reason above them.
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "DRAFT", reviewNote: reason } };
    await page();
    expect(screen.getByText(`Motif du refus : ${reason}`)).toBeInTheDocument();
    fetchMock.mockRestore();
  });

  it("« Modifier ma demande » that fails says so; one no longer refused refreshes the page", async () => {
    answers["/v1/shop-application"] = { status: 200, data: { ...APPLICATION, status: "REFUSED", reviewNote: "Une raison suffisante." } };
    let fetchMock = browser(() => new Response(null, { status: 500 }));
    const { unmount } = await page();
    fireEvent.click(screen.getByRole("button", { name: "Modifier ma demande" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La demande n’a pas pu être rouverte. Réessayez."));
    expect(refresh).not.toHaveBeenCalled();
    fetchMock.mockRestore();
    fetchMock = browser(() => Response.json({ error: { code: "NOT_REFUSED" } }, { status: 409 }));
    fireEvent.click(screen.getByRole("button", { name: "Modifier ma demande" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    unmount();
    fetchMock.mockRestore();
  });
});

describe("the application, in the browser", () => {
  const FULL = {
    name: "Page Neuve",
    tagline: "Une phrase.",
    city: "YAOUNDE",
    district: "Bastos",
    address: "Rue 1",
    specialities: ["NEUF" as const],
    activityType: "MARKET_STAND" as const,
  };

  it("checks the profile as the API does", () => {
    expect(checkProfile(FULL)).toEqual({});
    expect(checkProfile(EMPTY_PROFILE)).toEqual({
      name: "nameMissing",
      tagline: "taglineMissing",
      city: "cityMissing",
      district: "districtMissing",
      address: "addressMissing",
      specialities: "specialitiesMissing",
      activityType: "activityTypeMissing",
    });
    expect(checkProfile({ ...FULL, name: "!!!", tagline: "x".repeat(121), city: "GAROUA", district: "x".repeat(81), address: "Rue‮1" })).toEqual({
      name: "nameInvalid",
      tagline: "taglineLong",
      city: "cityMissing",
      district: "districtLong",
      address: "addressHidden",
    });
    // The API's slug keeps only Latin letters and digits: these names would come back 400.
    for (const name of ["Βιβλία", "مكتبة", "书店"]) expect(checkProfile({ ...FULL, name })).toEqual({ name: "nameInvalid" });
    expect(checkProfile({ ...FULL, name: "Page\u0000Neuve", tagline: "x".repeat(120) })).toEqual({ name: "nameHidden" });
  });

  it("a draft carries the page's language as accept-language, the tagline's language when the account has none (story 12-06, review 1)", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(DRAFT));
    await saveDraft(FULL, true, send as typeof fetch, { locale: "en" });
    expect(new Headers(send.mock.calls[0]![1]!.headers).get("accept-language")).toBe("en");
  });

  it("saves the draft: POST first, PATCH after; a draft made in another tab is saved instead", async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? Response.json({ error: { code: "APPLICATION_EXISTS" } }, { status: 409 }) : Response.json(DRAFT),
    );
    expect(await saveDraft(FULL, false, send as typeof fetch)).toMatchObject({ ok: true });
    expect(send.mock.calls.map(([, init]) => init!.method)).toEqual(["POST", "PATCH"]);
    expect(send).toHaveBeenCalledTimes(2);
    const refusing = (code: string, status: number, details?: unknown) => (async () => Response.json({ error: { code, details } }, { status })) as typeof fetch;
    expect(await saveDraft(FULL, true, refusing("APPLICATION_LOCKED", 409))).toMatchObject({ form: "locked" });
    expect(await saveDraft(FULL, true, refusing("INVALID_SHOP_NAME", 400))).toMatchObject({ fields: { name: "nameInvalid" } });
    expect(await saveDraft(FULL, true, refusing("INVALID_SHOP_TEXT", 400, [{ field: "tagline" }, { field: "address" }]))).toEqual({
      ok: false,
      fields: { tagline: "taglineHidden", address: "addressHidden" },
    });
    expect(await saveDraft(FULL, true, (async () => new Response(null, { status: 401 })) as typeof fetch)).toMatchObject({ signedOut: true });
    // Story 14-02: the API's contact refusal on the tagline is said under the field, not as « failed ».
    expect(await saveDraft(FULL, true, refusing("VALIDATION_FAILED", 400, [{ field: "tagline", rules: ["TEXT_CONTAINS_LINK"] }]))).toEqual({
      ok: false,
      fields: { tagline: "contact:link" },
    });
  });

  it("a name or address with a contact detail is left out and named; a domain-like name is kept (owner, 12/12/2026)", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(DRAFT));
    const outcome = await saveDraft({ ...FULL, name: "Librairie.cm", address: "Akwa, appelez 677 12 34 56" }, true, send as typeof fetch);
    expect(outcome).toMatchObject({ ok: true, unsaved: { address: "contact:phone" } });
    const body = JSON.parse(send.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(body).not.toHaveProperty("address");
    expect(body).toMatchObject({ name: "Librairie.cm" });
    const named = await saveDraft({ ...FULL, name: "Librairie 6 77 12 34 56" }, true, send as typeof fetch);
    expect(named).toMatchObject({ unsaved: { name: "contact:phone" } });
    const refusing = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "name", rules: ["TEXT_CONTAINS_EMAIL"] }, { field: "address", rules: ["TEXT_CONTAINS_LINK"] }] } }, { status: 400 })) as typeof fetch;
    expect(await saveDraft(FULL, true, refusing)).toEqual({ ok: false, fields: { name: "contact:email", address: "contact:link" } });
    // The district too (review 14-02 round 3): left out and named, refused by the API and said.
    const district = await saveDraft({ ...FULL, district: "Bastos 699 12 34 56" }, true, send as typeof fetch);
    expect(district).toMatchObject({ unsaved: { district: "contact:phone" } });
    const onDistrict = (async () =>
      Response.json({ error: { code: "VALIDATION_FAILED", details: [{ field: "district", rules: ["TEXT_CONTAINS_PHONE"] }] } }, { status: 400 })) as typeof fetch;
    expect(await saveDraft(FULL, true, onDistrict)).toEqual({ ok: false, fields: { district: "contact:phone" } });
  });

  it("a tagline with a contact detail is left out of the draft and named; the rest still saves (14-02)", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(DRAFT));
    const outcome = await saveDraft({ ...FULL, tagline: "WhatsApp 6 77 12 34 56" }, true, send as typeof fetch);
    expect(outcome).toMatchObject({ ok: true, unsaved: { tagline: "contact:phone" } });
    const body = JSON.parse(send.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(body).not.toHaveProperty("tagline");
    expect(body).toMatchObject({ name: FULL.name });
  });

  it("saves a half-filled draft: the rules of form only, the name, the city and the district to create it (review 1)", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(DRAFT));
    const START = { ...EMPTY_PROFILE, name: "Page", city: "YAOUNDE", district: "Bastos" };
    expect(await saveDraft(START, false, send as typeof fetch)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]![1]!.method).toBe("POST");
    expect(await saveDraft(EMPTY_PROFILE, false, send as typeof fetch)).toEqual({
      ok: false,
      fields: { name: "nameMissing", city: "cityMissing", district: "districtMissing" },
    });
    expect(await saveDraft({ ...START, tagline: "x".repeat(121), name: "!!!" }, false, send as typeof fetch)).toEqual({ ok: false, fields: { name: "nameInvalid" } });
    expect(send).toHaveBeenCalledOnce();
    // A draft that exists (review 2): the valid fields are saved, the others left out and named
    // (`unsaved`), never dropped silently.
    expect(await saveDraft({ ...FULL, tagline: "x".repeat(121), address: "Rue\u202E1" }, true, send as typeof fetch)).toMatchObject({
      ok: true,
      unsaved: { tagline: "taglineLong", address: "addressHidden" },
    });
    expect(JSON.parse(send.mock.calls[1]![1]!.body as string)).toEqual({ name: "Page Neuve", city: "YAOUNDE", district: "Bastos", specialities: ["NEUF"], activityType: "MARKET_STAND" });
    expect(await saveDraft({ ...START, name: "!!!" }, true, send as typeof fetch)).toMatchObject({ ok: true, unsaved: { name: "nameInvalid" } });
    // A name or a district emptied cannot be saved: unsaved, not cleared.
    expect(await saveDraft(EMPTY_PROFILE, true, send as typeof fetch)).toMatchObject({
      ok: true,
      unsaved: { name: "nameMissing", city: "cityMissing", district: "districtMissing" },
    });
    expect(send.mock.calls[3]![1]!.method).toBe("PATCH");
    expect(JSON.parse(send.mock.calls[3]![1]!.body as string)).toEqual({ tagline: "", address: "", specialities: [] });
    expect(await saveDraft(FULL, true, send as typeof fetch)).toEqual({ ok: true, application: DRAFT, unsaved: {} });
    // Leaving the page: the save outlives it.
    await saveDraft(FULL, true, send as typeof fetch, { keepalive: true });
    expect(send.mock.calls.at(-1)![1]!.keepalive).toBe(true);
  });

  it("sends the draft with the verified number; maps the API's refusals", async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(APPLICATION));
    expect(await submitApplication("+237699124021", send as typeof fetch)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]![0]).toBe("/api/v1/shop-application/submit");
    expect(await submitApplication(null, send as typeof fetch)).toEqual({ ok: false, fields: {}, form: "phoneMissing" });
    expect(send).toHaveBeenCalledOnce();
    const refusing = (code: string, status: number) => (async () => Response.json({ error: { code } }, { status })) as typeof fetch;
    expect(await submitApplication("+237699124021", refusing("PHONE_NOT_VERIFIED", 409))).toMatchObject({ form: "phoneNotVerified" });
    expect(await submitApplication("+237699124021", refusing("PHONE_IN_USE", 409))).toMatchObject({ form: "phoneInUse" });
    expect(await submitApplication("+237699124021", refusing("EMAIL_NOT_CONFIRMED", 403))).toMatchObject({ form: "emailNotConfirmed" });
    expect(await submitApplication("+237699124021", refusing("APPLICATION_LOCKED", 409))).toMatchObject({ form: "locked" });
    expect(await submitApplication("+237699124021", refusing("NO_APPLICATION", 404))).toMatchObject({ form: "failed" });
  });
});

describe("« Enregistré automatiquement à … »: the time in the page's language (story 12-03, review 1 P2)", () => {
  it("today the time alone, another day the day first, on a 24-hour clock in both languages", async () => {
    const { savedTime } = await import("@/components/onboarding/onboarding-flow");
    const { formatFor } = await import("@/lib/format");
    const now = new Date("2026-12-02T15:00:00Z");
    // 13:32 UTC is 14:32 in Douala.
    expect(savedTime(new Date("2026-12-02T13:32:00Z"), formatFor("en"), now)).toBe("14:32");
    expect(savedTime(new Date("2026-12-01T13:32:00Z"), formatFor("en"), now)).toBe("1 Dec, 14:32");
    // A date it cannot read: a dash, never a thrown RangeError (story 12-03, review 2 P2-2).
    expect(savedTime(new Date("not-a-date"), formatFor("en"), now)).toBe("—");
    expect(savedTime(new Date("2026-12-01T13:32:00Z"), formatFor("fr"), now)).toBe("1 déc., 14:32");
    // 23:30 UTC on 1/12 is already 2/12 in Douala: today.
    expect(savedTime(new Date("2026-12-01T23:30:00Z"), formatFor("en"), now)).toBe("00:30");
  });
});
