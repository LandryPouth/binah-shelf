import type { ListingCopy, MyRequest, PublicRequest, PublicRequests } from "@binah/openapi-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const push = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, push, replace: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/requests", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, push, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const suggestListings = vi.fn();
vi.mock("@/lib/search", async () => {
  const actual = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");
  return { ...actual, suggestListings };
});

const { RequestsBoard } = await import("@/components/requests/requests-board");
const { RequestForm } = await import("@/components/requests/request-form");
const { RequestComposer } = await import("@/components/requests/request-composer");
const { RequestCover } = await import("@/components/requests/request-cover");

const NOW = "2026-12-13T12:00:00.000Z";
const row = (over: Partial<PublicRequest>): PublicRequest => ({
  id: "00000000-0000-4000-8000-000000000001",
  title: "Le Pauvre Christ de Bomba",
  author: "Mongo Beti",
  details: null,
  city: "DOUALA",
  createdAt: "2026-12-12T12:00:00.000Z",
  status: "OPEN",
  acceptedCondition: "USED",
  school: false,
  supportCount: 27,
  found: null,
  photoUrl: null,
  ...over,
});
const POPULAR: PublicRequests = {
  items: [
    row({ id: "00000000-0000-4000-8000-000000000002", title: "Trois prétendants… un mari", author: "Guillaume Oyônô Mbia", city: "YAOUNDE", createdAt: "2026-12-13T10:00:00.000Z", acceptedCondition: "ANY", school: true, supportCount: 41 }),
    row({}),
  ],
  nextCursor: "next-page",
  counts: { found: 38 },
};
const FOUND: PublicRequests = {
  items: [
    row({ id: "00000000-0000-4000-8000-000000000003", title: "L'Aventure ambiguë", status: "FOUND", supportCount: 19, found: { shops: 1, priceXaf: 2500, shopName: "Kiosque Mokolo", condition: "GOOD", bookSlug: "l-aventure-ambigue" } }),
    row({ id: "00000000-0000-4000-8000-000000000004", title: "Les Soleils des indépendances", status: "FOUND", supportCount: 8, found: { shops: 2, priceXaf: 3000, shopName: null, condition: null, bookSlug: "les-soleils" } }),
  ],
  nextCursor: null,
  counts: { found: 38 },
};
const MINE: MyRequest = { ...row({ id: "00000000-0000-4000-8000-000000000009", title: "Ville cruelle", supportCount: 3 }), expiresAt: "2027-02-11T12:00:00.000Z", answers: [] };

const ok = <T,>(data: T) => ({ ok: true, data }) as const;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("« On cherche… » (story 11-04, board Demande)", () => {
  it("tabs and rows", async () => {
    const fetchPage = vi.fn(async () => FOUND);
    renderWithIntl(<RequestsBoard popular={POPULAR} mine={{ items: [MINE], ownOpenIds: [MINE.id], supported: [], supportedIds: [] }} signInHref="/requests" now={NOW} fetchPage={fetchPage} />);
    for (const name of ["Les plus demandés", "Récentes", "Trouvés · 38", "Mes demandes · 1"]) expect(screen.getByRole("tab", { name })).toBeInTheDocument();

    // A row: its status, city and age, title, author, condition, « Programme scolaire », its count; never a budget (11-09).
    const [first] = screen.getAllByRole("listitem");
    const scope = within(first!);
    expect(scope.getByText("En recherche")).toBeInTheDocument();
    expect(scope.getByText(/^Yaoundé · il y a 2 heures$/)).toBeInTheDocument();
    expect(scope.getByRole("heading", { name: "Trois prétendants… un mari" })).toBeInTheDocument();
    expect(scope.getByText("Guillaume Oyônô Mbia")).toBeInTheDocument();
    expect(scope.getByText("Peu importe")).toBeInTheDocument();
    expect(scope.queryByText(/Budget/)).toBeNull();
    expect(scope.getByText("Programme scolaire")).toBeInTheDocument();
    expect(scope.getByRole("button", { name: /Moi aussi, je cherche « Trois prétendants… un mari » \(41\)/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Une demande reste ouverte 60 jours. Plus elle a de « moi aussi », plus elle remonte chez les libraires.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voir la suite" })).toBeInTheDocument();

    // « Trouvés »: read when first opened; one shop names itself, two say « dès ».
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Trouvés · 38" }));
    await waitFor(() => expect(fetchPage).toHaveBeenCalledWith("found", null));
    expect(await screen.findByText(/^Trouvé chez Kiosque Mokolo · Bon état · 2\s500\sF$/)).toBeInTheDocument();
    expect(screen.getByText(/^Trouvé chez 2 boutiques · dès 3\s000\sF$/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Voir l’offre/ })[0]).toHaveAttribute("href", expect.stringContaining("/books/l-aventure-ambigue"));
    expect(screen.getAllByText("Trouvé")).toHaveLength(2);

    // « Mes demandes »: her own count, never a « moi aussi » button on it. It counts every reader, her
    // and her 3 « moi aussi », the number the shops read as « Demandé 4 fois » (review 11-09).
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Mes demandes · 1" }));
    expect(await screen.findByRole("heading", { name: "Ville cruelle" })).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("lecteurs")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Moi aussi/ })).toBeNull();
  });

  it("one rule under the tabs: the sliding row's, the current tab's line laid on it (story 16-04)", () => {
    renderWithIntl(<RequestsBoard popular={POPULAR} mine={null} signInHref="/requests" now={NOW} />);
    const list = screen.getByRole("tablist");
    // The rule spans the whole row, which slides under it: the list draws none of its own.
    expect(list.className).not.toMatch(/(^|\s)border/);
    const row = list.closest('[data-slot="slide-row"]')!;
    expect(row).toHaveClass("before:absolute", "before:inset-x-0", "before:bottom-0", "before:h-px", "before:bg-line");
    expect(row.className).not.toMatch(/(^|\s)border/);
    for (const tab of screen.getAllByRole("tab")) {
      const classes = tab.className.split(/\s+/);
      expect(classes).toContain("after:bottom-0!");
      expect(classes).not.toContain("group-data-horizontal/tabs:after:bottom-[-5px]");
    }
  });

  it("« moi aussi » turns « vous aussi », counted once; signed out it opens the sign-in", async () => {
    const toggle = vi.fn(async (_id: string, on: boolean) => ok({ supportCount: on ? 28 : 27, supportedByMe: on }));
    const { unmount } = renderWithIntl(<RequestsBoard popular={POPULAR} mine={{ items: [], ownOpenIds: [], supported: [], supportedIds: [] }} signInHref="/requests" now={NOW} toggle={toggle} />);
    const button = screen.getByRole("button", { name: /« Le Pauvre Christ de Bomba » \(27\)/ });
    fireEvent.click(button);
    await waitFor(() => expect(toggle).toHaveBeenCalledWith(POPULAR.items[1]!.id, true));
    const pressed = await screen.findByRole("button", { name: /« Le Pauvre Christ de Bomba » \(28\)/ });
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    expect(within(pressed).getByText("vous aussi")).toBeInTheDocument();
    fireEvent.click(pressed);
    await waitFor(() => expect(toggle).toHaveBeenLastCalledWith(POPULAR.items[1]!.id, false));
    expect(await screen.findByRole("button", { name: /« Le Pauvre Christ de Bomba » \(27\)/ })).toHaveAttribute("aria-pressed", "false");
    unmount();

    // A refusal is said in words.
    const refused = vi.fn(async () => ({ ok: false, error: "refused", failure: { code: "OWN_REQUEST", status: 409 } }) as const);
    const second = renderWithIntl(<RequestsBoard popular={POPULAR} mine={{ items: [], ownOpenIds: [], supported: [], supportedIds: [] }} signInHref="/requests" now={NOW} toggle={refused} />);
    fireEvent.click(screen.getByRole("button", { name: /« Le Pauvre Christ de Bomba »/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("C’est votre propre demande : elle compte déjà pour vous."));
    second.unmount();

    const never = vi.fn();
    renderWithIntl(<RequestsBoard popular={POPULAR} mine={null} signInHref="/requests" now={NOW} toggle={never} />);
    fireEvent.click(screen.getByRole("button", { name: /« Le Pauvre Christ de Bomba »/ }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(new URLSearchParams((push.mock.calls[0]![0] as string).split("?")[1]).get("modal")).toBe("login");
    expect(never).not.toHaveBeenCalled();
  });

  it("never a blank tab: none found yet, or the API down", async () => {
    const empty = vi.fn(async () => ({ items: [], nextCursor: null, counts: { found: 0 } }));
    const { unmount } = renderWithIntl(<RequestsBoard popular={{ ...POPULAR, items: [], nextCursor: null }} mine={null} signInHref="/requests" now={NOW} fetchPage={empty} />);
    expect(screen.getByText("Aucune demande ouverte pour l’instant.")).toBeInTheDocument();
    // Its own ink rule stands clear of the tab bar's, never a second line under the tabs (browser pass 16-04).
    expect(screen.getByText("Aucune demande ouverte pour l’instant.").closest("section")?.className.split(/\s+/)).toContain("mt-8");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Trouvés/ }));
    expect(await screen.findByText("Aucune demande trouvée pour l’instant.")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Mes demandes/ }));
    expect(await screen.findByText("Connectez-vous pour suivre vos demandes.")).toBeInTheDocument();
    unmount();

    const down = vi.fn(async () => null);
    renderWithIntl(<RequestsBoard popular={POPULAR} mine={null} signInHref="/requests" now={NOW} fetchPage={down} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Récentes" }));
    expect(await screen.findByText("Les demandes n’ont pas pu être chargées.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("a failed « Voir la suite » keeps the rows read, the error under them", async () => {
    const down = vi.fn(async () => null);
    renderWithIntl(<RequestsBoard popular={POPULAR} mine={null} signInHref="/requests" now={NOW} fetchPage={down} />);
    fireEvent.click(screen.getByRole("button", { name: "Voir la suite" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La suite n’a pas pu être chargée.");
    expect(screen.getByRole("heading", { name: "Trois prétendants… un mari" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("« Mes demandes » lists the requests the reader supports, found ones too; an own open row never offers « moi aussi »", async () => {
    const found = FOUND.items[0]!;
    const own = POPULAR.items[1]!;
    renderWithIntl(
      <RequestsBoard popular={POPULAR} mine={{ items: [], ownOpenIds: [own.id], supported: [{ ...found, answers: [] }], supportedIds: [] }} signInHref="/requests" now={NOW} />,
    );
    // Her open request, though not among the listed « Mes demandes »: « votre demande », no button.
    expect(screen.queryByRole("button", { name: /« Le Pauvre Christ de Bomba »/ })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Mes demandes/ }));
    const supported = await screen.findByRole("list", { name: "Les demandes que vous soutenez" });
    expect(within(supported).getByRole("heading", { name: "L'Aventure ambiguë" })).toBeInTheDocument();
    expect(within(supported).getByText(/^Trouvé chez Kiosque Mokolo/)).toBeInTheDocument();
  });

  it("a « moi aussi » sees the book the shops put on sale, as the reader does, without the « Trouvé chez » line it repeats (review 11-09)", async () => {
    const found = FOUND.items[0]!;
    const copy: ListingCopy = {
      listingId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      book: { slug: "l-aventure-ambigue", title: "L’Aventure ambiguë", author: "Cheikh Hamidou Kane" } as ListingCopy["book"],
      store: null,
      condition: "GOOD",
      photoUrl: null,
      photoIsCover: false,
      priceXaf: 3500,
      inStock: true,
      withdrawn: false, language: "fr",
    };
    renderWithIntl(
      <RequestsBoard
        popular={POPULAR}
        mine={{ items: [], ownOpenIds: [], supported: [{ ...found, answers: [{ shopName: "Le Comptoir", priceXaf: 3500, answeredAt: NOW, condition: "GOOD", availability: null, byCopy: true, copy }] }], supportedIds: [] }}
        signInHref="/requests"
        now={NOW}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Mes demandes/ }));
    const supported = await screen.findByRole("list", { name: "Les demandes que vous soutenez" });
    expect(within(supported).getByText(/^Le Comptoir · Bon état · 3\s500\sF$/)).toBeInTheDocument();
    expect(within(supported).getByRole("link", { name: "Voir le livre" })).toHaveAttribute("href", expect.stringContaining("/books/l-aventure-ambigue?listing="));
    expect(within(supported).queryByText(/^Trouvé chez/)).toBeNull();
  });

  it("a found request whose copies are all gone still reads « Trouvé », in « Trouvés » and for a « moi aussi », with no « Trouvé chez » line (review 11-09 round 2)", async () => {
    const gone = row({ id: "00000000-0000-4000-8000-000000000005", title: "Une vie de boy", status: "FOUND", supportCount: 2, found: null });
    const fetchPage = vi.fn(async () => ({ items: [gone], nextCursor: null, counts: { found: 1 } }));
    renderWithIntl(
      <RequestsBoard popular={POPULAR} mine={{ items: [], ownOpenIds: [], supported: [{ ...gone, answers: [] }], supportedIds: [gone.id] }} signInHref="/requests" now={NOW} fetchPage={fetchPage} />,
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Trouvés/ }));
    const heading = await screen.findByRole("heading", { name: "Une vie de boy" });
    const foundRow = within(heading.closest("li")!);
    expect(foundRow.getByText("Trouvé")).toBeInTheDocument();
    expect(foundRow.queryByText("En recherche")).toBeNull();
    expect(foundRow.queryByText(/^Trouvé chez/)).toBeNull();

    fireEvent.mouseDown(screen.getByRole("tab", { name: /Mes demandes/ }));
    const supported = await screen.findByRole("list", { name: "Les demandes que vous soutenez" });
    expect(within(supported).getByText("Trouvé")).toBeInTheDocument();
    expect(within(supported).queryByText("En recherche")).toBeNull();
    expect(within(supported).queryByText(/^Trouvé chez/)).toBeNull();
  });

  it("the full form sends what the reader typed; a book on sale is offered, or linked", async () => {
    suggestListings.mockResolvedValue({ query: "le monde", total: 1, authors: [], items: [{ slug: "le-monde-s-effondre", title: "Le Monde s’effondre", author: "Chinua Achebe", photoUrl: null, shopsCount: 2, minPriceXaf: 5500 }] });
    const send = vi.fn(async () => ({ ok: true }) as const);
    renderWithIntl(<RequestForm signedIn send={send} />);
    fireEvent.change(screen.getByLabelText("Titre du livre"), { target: { value: "Le Monde" } });
    expect(await screen.findByText("Il est déjà en vente :", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /voir « Le Monde s’effondre »/ })).toHaveAttribute("href", expect.stringContaining("/books/le-monde-s-effondre"));
    fireEvent.click(screen.getByRole("button", { name: "Le demander quand même" }));
    expect(screen.getByText(/Lié à « Le Monde s’effondre »/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Auteur"), { target: { value: " Chinua Achebe " } });
    fireEvent.change(screen.getByLabelText("Édition, ISBN ou précision"), { target: { value: "Présence africaine" } });
    fireEvent.click(screen.getByRole("radio", { name: "Occasion" }));
    fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
    // No budget field any more (11-09): the reader asks for the book, the shops put it on sale.
    expect(screen.queryByLabelText("Budget max")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Programme scolaire" }));
    fireEvent.click(screen.getByRole("button", { name: "Publier ma demande" }));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        title: "Le Monde",
        city: "YAOUNDE",
        acceptedCondition: "USED",
        school: true,
        author: "Chinua Achebe",
        details: "Présence africaine",
        bookSlug: "le-monde-s-effondre",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Demande publiée. Les boutiques de Yaoundé la voient.");
  });

  it("on a phone the form opens from « Demander un livre »", async () => {
    renderWithIntl(<RequestComposer signedIn />);
    fireEvent.click(screen.getByRole("button", { name: "Demander un livre" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Publier ma demande" })).toBeInTheDocument();
  });
  it("« Une photo de la couverture ? »: one photo through the readers' route, removed on « Retirer »; the row shows it", async () => {
    URL.createObjectURL = vi.fn(() => "blob:cover");
    URL.revokeObjectURL = vi.fn();
    const upload = vi.fn(async () => ({ ok: true, photo: { id: "upload-1", url: "https://res.cloudinary.com/x/cover.jpg", width: 600, height: 800 } }) as const);
    const discard = vi.fn(async () => undefined);
    const onChange = vi.fn();
    const { container, unmount } = renderWithIntl(<RequestCover onChange={onChange} upload={upload} discard={discard} />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["x"], "cover.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ id: "upload-1", busy: false }));
    expect(upload).toHaveBeenCalledWith(expect.any(File), expect.any(Function), expect.any(Function), undefined, "/api/v1/request-photos");
    expect(screen.getByRole("img", { name: "Photo de la couverture" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retirer la photo" }));
    expect(discard).toHaveBeenCalledWith("upload-1", expect.any(Function), "/api/v1/request-photos");
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ id: null, busy: false }));
    unmount();

    renderWithIntl(<RequestsBoard popular={{ ...POPULAR, items: [row({ photoUrl: "https://res.cloudinary.com/x/cover.jpg" })] }} mine={null} signInHref="/requests" now={NOW} />);
    expect(screen.getByRole("img", { name: "Couverture de « Le Pauvre Christ de Bomba »" })).toBeInTheDocument();
  });
});
