import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { CopyFields } from "@/components/seller/copy-fields";
import { ListingForm } from "@/components/seller/listing-form";
import { bookBody, bookOf, checkBook, EMPTY_BOOK } from "@/lib/book-fields";
import { checkCopy, clampQuantity, createListing, EMPTY_COPY, payout, readPrice } from "@/lib/seller-listings";
import { renderWithIntl } from "./intl";
import { answered, loader, wrapped } from "./top-loader-mock";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "listingForm" }),
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
// Section 03 is story 04-03's (listing-photos.test.tsx): here a ready photo is one tap.
vi.mock("@/components/seller/listing-photos", () => ({
  ListingPhotos: ({ onChange }: { onChange: (state: { ids: string[]; busy: boolean; failed: boolean; main: string | null }) => void }) => (
    <button type="button" onClick={() => onChange({ ids: ["33333333-3333-4333-8333-333333333333"], busy: false, failed: false, main: null })}>
      Photo prête
    </button>
  ),
}));

/** A whitespace-tolerant match: amounts use narrow no-break spaces (`2 250 F`). */
const loose = (text: string) => new RegExp(text.replace(/ /g, "\\s"));

const VILLE = {
  id: "11111111-1111-4111-8111-111111111111",
  workId: "44444444-4444-4444-8444-444444444444",
  title: "Ville cruelle",
  author: "Eza Boto",
  publisher: "Présence Africaine",
  format: "POCHE",
  publishedYear: 1954,
  isbn: "9782708701236",
  language: "fr",
  rayon: "ROMANS",
  pages: 220,
  status: "APPROVED",
} as const;
const PHOTO = "33333333-3333-4333-8333-333333333333";
const LISTING = { id: "22222222-2222-4222-8222-222222222222", status: "PUBLISHED", condition: "GOOD", priceXaf: 2500, quantity: 1, description: null, sellerRef: null, publishedAt: "2026-12-02T10:00:00.000Z", createdAt: "2026-12-02T10:00:00.000Z", book: { slug: "ville-cruelle", title: "Ville cruelle" } };
/** Twelve books Binah knows: the list shows ten. */
const KNOWN = [VILLE, ...Array.from({ length: 11 }, (_, i) => ({ ...VILLE, id: `11111111-1111-4111-8111-1111111111${String(i).padStart(2, "0")}`, publishedYear: 1960 + i }))];

let sent: Array<{ url: string; body?: unknown }> = [];
function api(listing: Record<string, unknown> | ((body: unknown) => Response) = LISTING) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    sent.push({ url, body });
    if (url.startsWith("/api/v1/seller/editions?")) return Response.json({ items: KNOWN });
    if (url.startsWith("/api/v1/seller/editions/")) return Response.json({ range: null });
    if (url === "/api/v1/seller/listings") return answered(typeof listing === "function" ? listing(body) : Response.json(listing, { status: 201 }));
    return new Response(null, { status: 404 });
  });
}
const lastListing = () => sent.filter((call) => call.url === "/api/v1/seller/listings").at(-1)?.body as Record<string, unknown> | undefined;

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => vi.restoreAllMocks());

const title = () => screen.getByRole("combobox", { name: "Titre" });

/** « Ville cr », then the first suggestion tapped. */
async function tapVille(user: ReturnType<typeof userEvent.setup>) {
  await user.type(title(), "Ville cr");
  const list = await screen.findByRole("listbox", { name: "Livres que Binah connaît déjà" });
  await user.click(within(list).getAllByRole("option")[0]!);
}

async function copy(user: ReturnType<typeof userEvent.setup>, condition = "Bon état", price = "2 500") {
  await user.type(screen.getByLabelText(/^Prix/), price);
  await user.click(screen.getByRole("radio", { name: condition }));
  await user.click(screen.getByRole("button", { name: "Photo prête" }));
}

describe("« Ajouter un livre » in one form (story 04-07)", () => {
  it("the sections, the preview at 10 % and Remise à venir", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    expect(screen.getByRole("heading", { level: 1, name: "Ajouter un livre" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mes livres" })).toHaveAttribute("href", "/seller/books");
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(preview).toHaveTextContent("Votre livre");
    expect(preview).toHaveTextContent("Prix à fixer");
    // No « Quel livre ? », no « Pas dans le catalogue ? », no scan (Phase 2).
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "01Le livre",
      "02Votre exemplaire",
      "03Photos de l'exemplaire",
      "04Remiseà venir",
      "Ce que verront les lecteurs",
    ]);
    expect(document.body).not.toHaveTextContent(/Scanner|code-barres|Pas dans le catalogue|Quel livre/);

    await tapVille(user);
    await copy(user);
    expect(preview).toHaveTextContent("Ville cruelle");
    expect(preview).toHaveTextContent("Eza Boto");
    expect(within(preview).getByText(loose("2 500 F"))).toBeInTheDocument();
    expect(preview).toHaveTextContent(loose("Vous recevrez2 250 F"));
    expect(preview).toHaveTextContent(loose("Commission · 10 %250 F"));
  });

  it("« Ville cr » shows ten suggestions at most; one tapped fills every field, each still editable", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    // One letter asks nothing.
    await user.type(title(), "V");
    expect(sent).toEqual([]);
    await user.type(title(), "ille cr");
    const list = await screen.findByRole("listbox", { name: "Livres que Binah connaît déjà" });
    expect(sent[0]!.url).toBe("/api/v1/seller/editions?q=Ville%20cr");
    const options = within(list).getAllByRole("option");
    expect(options).toHaveLength(10);
    expect(options[0]).toHaveTextContent("Ville cruelle");
    expect(options[0]).toHaveTextContent("Eza Boto");
    expect(options[0]).toHaveTextContent("Présence Africaine · 1954");
    expect(title()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Binah connaît ce livre \? Touchez-le/)).toBeInTheDocument();
    // The details are folded until a suggestion fills them.
    expect(screen.getByRole("button", { name: /Plus de détails \(facultatif\)/ })).toHaveAttribute("aria-expanded", "false");

    await user.click(options[0]!);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(title()).toHaveValue("Ville cruelle");
    expect(screen.getByLabelText("Auteur")).toHaveValue("Eza Boto");
    expect(screen.getByRole("button", { name: /Plus de détails/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Éditeur")).toHaveValue("Présence Africaine");
    expect(screen.getByLabelText("Année")).toHaveValue("1954");
    expect(screen.getByLabelText("ISBN")).toHaveValue("9782708701236");
    expect(screen.getByLabelText("Nombre de pages")).toHaveValue("220");
    expect(screen.getByRole("combobox", { name: "Langue" })).toHaveTextContent("Français");
    expect(screen.getByRole("combobox", { name: "Genre" })).toHaveTextContent("Romans");
    expect(screen.getByText("Rempli depuis le catalogue de Binah. Tout reste modifiable.")).toBeInTheDocument();
    // Still editable.
    await user.clear(screen.getByLabelText("Nombre de pages"));
    await user.type(screen.getByLabelText("Nombre de pages"), "224");
    expect(screen.getByLabelText("Nombre de pages")).toHaveValue("224");
  });

  it("the suggestions are a listbox: arrows, Enter, Escape", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.type(title(), "Ville cr");
    const list = await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const second = within(list).getAllByRole("option")[1]!;
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(title()).toHaveAttribute("aria-activedescendant", second.id);
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Année")).toHaveValue("1960");
    await user.type(title(), "s");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("a suggestion tapped and left as it is: sent with its edition as the hint; the toast leads to the page and the form starts again", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await tapVille(user);
    await copy(user);
    await user.click(screen.getByRole("button", { name: "Un de plus" }));
    await user.type(screen.getByLabelText("Votre référence (facultatif)"), "  RAYON-B3 ");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(lastListing()).toEqual({
      book: { title: "Ville cruelle", author: "Eza Boto", publisher: "Présence Africaine", publishedYear: 1954, isbn: "9782708701236", language: "fr", rayon: "ROMANS", pages: 220 },
      fromEditionId: VILLE.id,
      condition: "GOOD",
      priceXaf: 2500,
      quantity: 2,
      sellerRef: "RAYON-B3",
      photoUploadIds: [PHOTO],
      publish: true,
    });
    const [message, options] = toastSuccess.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
    expect(message).toBe("« Ville cruelle » est en vente sur votre vitrine.");
    options.action.onClick();
    expect(push).toHaveBeenCalledWith(`/books/ville-cruelle?listing=${LISTING.id}`);
    expect(title()).toHaveValue("");
  });

  it("a book Binah does not know: title and author only, no hint", async () => {
    loader.start.mockClear();
    loader.done.mockClear();
    const send = api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.type(title(), "Les Impatientes");
    await user.type(screen.getByLabelText("Auteur"), "Djaïli Amadou Amal");
    await copy(user, "Neuf", "4000");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(lastListing()).toEqual({ book: { title: "Les Impatientes", author: "Djaïli Amadou Amal" }, condition: "NEW", priceXaf: 4000, quantity: 1, photoUploadIds: [PHOTO], publish: true });
    // « Publier »: the top bar runs around the listing's request (story 16-02).
    const post = send.mock.calls.findIndex(([url]) => url === "/api/v1/seller/listings");
    expect(wrapped({ mock: { invocationCallOrder: [send.mock.invocationCallOrder[post]!] } })).toBe(true);
  });

  it("a title edited after the tap is another book: the hint is dropped (rule 3)", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await tapVille(user);
    await user.type(title(), " (poche)");
    await copy(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(lastListing()).not.toHaveProperty("fromEditionId");
    expect((lastListing()!.book as { title: string }).title).toBe("Ville cruelle (poche)");
  });

  it("« Effacer » empties the section", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await tapVille(user);
    await user.click(screen.getByRole("button", { name: "Effacer" }));
    expect(title()).toHaveValue("");
    expect(screen.getByLabelText("Auteur")).toHaveValue("");
    expect(screen.getByLabelText("ISBN")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Effacer" })).not.toBeInTheDocument();
  });

  it("refuses a missing title, author, price or condition, and a publication with no photo, « Neuf » included; nothing is sent", async () => {
    const fetchMock = api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    fireEvent.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((a) => a.textContent)).toEqual(["Indiquez le titre.", "Indiquez l'auteur.", "Indiquez le prix.", "Choisissez l'état de l'exemplaire."]);
    expect(title()).toHaveAttribute("aria-invalid", "true");
    await user.type(title(), "Les Impatientes");
    await user.type(screen.getByLabelText("Auteur"), "Djaïli Amadou Amal");
    await user.type(screen.getByLabelText(/^Prix/), "4000");
    await user.click(screen.getByRole("radio", { name: "Neuf" }));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/v1/seller/listings")).toHaveLength(0);
    // The photo's rule is said at the photos (the section is mocked here: the form's own line).
    await user.click(screen.getByRole("button", { name: "Garder en brouillon" }));
    await waitFor(() => expect(lastListing()).toMatchObject({ publish: false }));
  });

  it("the description is optional for every condition, counted to 500", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.click(screen.getByRole("radio", { name: "Acceptable" }));
    const description = screen.getByLabelText("Votre description (facultatif)");
    expect(description).not.toHaveAttribute("aria-required");
    expect(screen.getByText(/Ce que le lecteur doit savoir de cet exemplaire\. 0 \/ 500/)).toBeInTheDocument();
    await user.type(description, "Coin corné");
    expect(screen.getByText(/10 \/ 500/)).toBeInTheDocument();
    // Prix, Quantité, État, description, référence: the board's order.
    const labels = ["Prix", "Quantité", "État", "Votre description (facultatif)", "Votre référence (facultatif)"].map((name) => screen.getByText(name, { selector: "label, legend" }));
    for (let i = 1; i < labels.length; i++) expect(labels[i - 1]!.compareDocumentPosition(labels[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("an ISBN of another book: said with that book, and « C'est ce livre » fills the fields", async () => {
    const other = { ...VILLE, id: "55555555-5555-4555-8555-555555555555", title: "Le Pauvre Christ de Bomba", author: "Mongo Beti", isbn: "9782000000013", publishedYear: 1956 };
    let answered = false;
    api(() => {
      if (answered) return Response.json(LISTING, { status: 201 });
      answered = true;
      return Response.json({ error: { code: "ISBN_OTHER_BOOK", message: "x", details: { edition: other } } }, { status: 409 });
    });
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.type(title(), "Ville cruelle");
    await user.type(screen.getByLabelText("Auteur"), "Eza Boto");
    await user.click(screen.getByRole("button", { name: /Plus de détails/ }));
    await user.type(screen.getByLabelText("ISBN"), "9782000000013");
    await copy(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    const notice = await screen.findByText("Cet ISBN est celui de « Le Pauvre Christ de Bomba » de Mongo Beti.");
    expect(notice.closest("[role=alert]")).toHaveTextContent("C'est bien ce livre ? Tout se remplit. Sinon, corrigez ou effacez l'ISBN.");
    expect(screen.getByLabelText("ISBN")).toHaveAttribute("aria-invalid", "true");
    expect(toastSuccess).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "C'est ce livre" }));
    expect(title()).toHaveValue("Le Pauvre Christ de Bomba");
    expect(screen.getByLabelText("Auteur")).toHaveValue("Mongo Beti");
    expect(screen.queryByText(/Cet ISBN est celui de/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(lastListing()).toMatchObject({ fromEditionId: other.id, book: { title: "Le Pauvre Christ de Bomba", author: "Mongo Beti", isbn: "9782000000013" } });
  });

  it("the quantity stepper is wired in the form: starts at 1, « − » disabled there, « + » and « − » move it", () => {
    api();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    const group = screen.getByRole("group", { name: "Quantité" });
    const less = screen.getByRole("button", { name: "Un de moins" });
    const more = screen.getByRole("button", { name: "Un de plus" });
    expect(group).toHaveTextContent("1");
    expect(less).toBeDisabled();
    act(() => more.click());
    expect(group).toHaveTextContent("2");
    expect(less).toBeEnabled();
    act(() => less.click());
    expect(group).toHaveTextContent("1");
    expect(less).toBeDisabled();
  });

  // The bounds are proven on the stepper's own component with real state, started next to
  // each bound: 1020 clicks on the whole form proved the same thing but took 29 s under load.
  it("the quantity stays within 1–999 (ceiling 999, story 05-01)", () => {
    api();
    function Stepper({ start }: { start: number }) {
      const [values, setValues] = useState({ ...EMPTY_COPY, quantity: start });
      return <CopyFields id="q" values={values} errors={{}} attempt={0} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />;
    }
    const top = renderWithIntl(<Stepper start={998} />);
    const more = screen.getByRole("button", { name: "Un de plus" });
    expect(more).toBeEnabled();
    act(() => more.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("999");
    expect(more).toBeDisabled();
    act(() => more.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("999");
    top.unmount();

    renderWithIntl(<Stepper start={2} />);
    const less = screen.getByRole("button", { name: "Un de moins" });
    act(() => less.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("1");
    expect(less).toBeDisabled();
    act(() => less.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("1");

    expect([clampQuantity(0), clampQuantity(1), clampQuantity(999), clampQuantity(1000), clampQuantity(1020), clampQuantity(998.6)]).toEqual([1, 1, 999, 999, 999, 999]);
  });
});

describe("the rules the form checks before the API", () => {
  it("reads prices as whole francs", () => {
    expect(readPrice("2 500")).toBe(2500);
    expect(readPrice("2 500 F")).toBe(2500);
    expect(readPrice("2500,5")).toBeNull();
    expect(readPrice("2 500.5")).toBeNull();
    expect(readPrice("")).toBeNull();
  });

  it("computes the preview from the shared rate, rounded as the commission is", () => {
    expect(payout(2500)).toEqual({ priceXaf: 2500, commissionXaf: 250, receivedXaf: 2250, ratePercent: 10 });
    expect(payout(105)).toEqual({ priceXaf: 105, commissionXaf: 11, receivedXaf: 94, ratePercent: 10 });
    expect(payout(null)).toBeNull();
  });

  it("holds the API's bounds for the copy: the description optional whatever the condition", () => {
    const good = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    expect(checkCopy(good)).toEqual({});
    expect(checkCopy({ ...good, price: "99" })).toEqual({ price: "priceLow" });
    expect(checkCopy({ ...good, price: "500 001" })).toEqual({ price: "priceHigh" });
    expect(checkCopy({ ...good, price: "100" })).toEqual({});
    expect(checkCopy({ ...good, price: "500 000" })).toEqual({});
    expect(checkCopy({ ...good, description: "📚".repeat(500) })).toEqual({});
    expect(checkCopy({ ...good, description: "📚".repeat(501) })).toEqual({ description: "descriptionLong" });
    expect(checkCopy({ ...good, description: "a​b" })).toEqual({ description: "descriptionHidden" });
    expect(checkCopy({ ...good, sellerRef: "R".repeat(41) })).toEqual({ sellerRef: "refLong" });
    expect(checkCopy({ ...good, condition: "ACCEPTABLE", description: "  " })).toEqual({});
  });

  it("holds the API's bounds for the book", () => {
    const book = { ...EMPTY_BOOK, title: "Ville cruelle", author: "Eza Boto" };
    expect(checkBook(book)).toEqual({});
    expect(checkBook(EMPTY_BOOK)).toEqual({ title: "titleMissing", author: "authorMissing" });
    expect(checkBook({ ...book, title: "📚".repeat(201) })).toEqual({ title: "titleLong" });
    expect(checkBook({ ...book, author: "a​b" })).toEqual({ author: "textHidden" });
    expect(checkBook({ ...book, isbn: "978-2-7087-0123-6" })).toEqual({});
    expect(checkBook({ ...book, isbn: "9782708701237" })).toEqual({ isbn: "isbnInvalid" });
    expect(checkBook({ ...book, year: "1449" })).toEqual({ year: "yearInvalid" });
    expect(checkBook({ ...book, pages: "0" })).toEqual({ pages: "pagesInvalid" });
    // Only what is filled goes; a suggestion's fields as it had them.
    expect(bookBody({ ...book, publisher: "  " })).toEqual({ title: "Ville cruelle", author: "Eza Boto" });
    expect(bookBody(bookOf(VILLE))).toEqual({ title: "Ville cruelle", author: "Eza Boto", publisher: "Présence Africaine", publishedYear: 1954, isbn: "9782708701236", language: "fr", rayon: "ROMANS", pages: 220 });
  });

  it("a server refusal reads in the page's language with its limit: an /en page says the description's 500 (story 12-02, R2; the API's real `listingText` answer, review round 1 P1-2)", async () => {
    api(() => Response.json({ error: { code: "VALIDATION_FAILED", message: "La requête est invalide.", details: [{ field: "description", rules: ["listingText"], limits: { min: 1, max: 500 } }] } }, { status: 400 }));
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={english}>
        <ListingForm shopName="Page 237" />
      </NextIntlClientProvider>,
    );
    // The whole form is English since 12-03.
    await user.type(screen.getByRole("combobox", { name: "Title" }), "Ville cr");
    const list = await screen.findByRole("listbox", { name: "Books Binah already knows" });
    await user.click(within(list).getAllByRole("option")[0]!);
    await user.type(screen.getByLabelText(/^Price/), "2 500");
    await user.click(screen.getByRole("radio", { name: "Good" }));
    await user.click(screen.getByRole("button", { name: "Photo prête" }));
    await user.click(screen.getByRole("button", { name: "Publish on my storefront" }));
    expect(await screen.findByText("Between 1 and 500 visible characters.")).toBeInTheDocument();
    expect(screen.queryByText(english.validation.invalid)).toBeNull();
    expect(screen.queryByText("La requête est invalide.")).toBeNull();
  });

  it("maps the API's refusals", async () => {
    const good = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    const book = { values: { ...EMPTY_BOOK, title: "Ville cruelle", author: "Eza Boto" }, fromEditionId: null };
    const answer = (status: number, body: unknown) => (async () => Response.json(body, { status })) as typeof fetch;
    expect(await createListing(book, good, true, answer(403, { error: { code: "SHOP_NOT_APPROVED" } }))).toEqual({ ok: false, fields: {}, form: "notApproved" });
    expect(await createListing(book, good, true, answer(400, { error: { code: "ISBN_INVALID" } }))).toEqual({ ok: false, fields: {}, book: { isbn: "isbnInvalid" } });
    expect(await createListing(book, good, true, answer(400, { error: { code: "PHOTO_REQUIRED" } }))).toEqual({ ok: false, fields: { photos: "photoMissing" }, book: {} });
    expect(await createListing(book, good, true, answer(409, { error: { code: "ISBN_OTHER_BOOK", details: { edition: VILLE } } }))).toEqual({ ok: false, fields: {}, book: {}, isbnOther: VILLE });
    // A book the shop may not see: said on the ISBN, unnamed (review round 2, P3-A).
    expect(await createListing(book, good, true, answer(409, { error: { code: "ISBN_OTHER_BOOK" } }))).toEqual({ ok: false, fields: {}, book: { isbn: "isbnTaken" } });
    expect(
      await createListing(book, good, true, answer(400, { error: { code: "VALIDATION_FAILED", details: [{ field: "priceXaf" }, { field: "book.author" }, { field: "book.pages" }] } })),
    ).toEqual({ ok: false, fields: { price: "priceInvalid" }, book: { author: "authorMissing", pages: "pagesInvalid" } });
    expect(await createListing(book, good, true, answer(500, {}))).toEqual({ ok: false, fields: {}, form: "failed" });
  });
});

describe("the copy fields keep their 13px titles (story 01-06 review P2-1)", () => {
  it("the description label and the read-only quantity title stay 13px, the label medium", () => {
    api();
    const props = { id: "c", values: EMPTY_COPY, errors: {}, attempt: 0, onChange: vi.fn() };
    const { unmount } = renderWithIntl(<CopyFields {...props} quantityLocked />);
    const description = screen.getByText("Votre description (facultatif)", { selector: "label" });
    expect(description).toHaveClass("text-[13px]");
    expect(description.className).not.toMatch(/font-normal|data-\[variant=label\]/);
    const quantity = screen.getByText("Quantité en stock", { selector: "p" });
    expect(quantity).toHaveClass("text-[13px]");
    expect(quantity.className).not.toMatch(/data-\[variant=label\]/);
    unmount();
  });
});
