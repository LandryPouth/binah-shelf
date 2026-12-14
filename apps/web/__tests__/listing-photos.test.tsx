import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ListingDraft } from "@binah/openapi-client";
import { ListingPhotos } from "@/components/seller/listing-photos";
import { ListingStudio } from "@/components/seller/studio/listing-studio";
import { checkPhotoFile, PHOTO_ACCEPT, sendToCloudinary, uploadPhoto } from "@/lib/photo-upload";
import en from "../messages/en.json";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller/studio/d" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const TICKET = {
  uploadUrl: "https://api.cloudinary.com/v1_1/demo/image/upload",
  cloudName: "demo",
  apiKey: "123",
  timestamp: 1796411361,
  uploadPreset: "binah_shelf_listings",
  assetFolder: "binah-shelf/listings",
  signature: "a".repeat(40),
};
const VILLE = { id: "11111111-1111-4111-8111-111111111111", workId: "44444444-4444-4444-8444-444444444444", title: "Ville cruelle", author: "Eza Boto", publisher: null, format: null, publishedYear: null, isbn: null, language: null, rayon: null, pages: null, status: "APPROVED" };

/** Cloudinary, played by a fake XHR: what each upload posted, and how it answers. */
const posted: Array<{ url: string; fields: Record<string, string> }> = [];
let cloudinaryAnswers = true;
/** Cloudinary still receiving: 37 % sent, no answer yet. */
let cloudinaryHolds = false;
class FakeXhr {
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = "";
  private url = "";
  open(_method: string, url: string) {
    this.url = url;
  }
  send(form: FormData) {
    const fields: Record<string, string> = {};
    form.forEach((value, key) => (fields[key] = typeof value === "string" ? value : "<file>"));
    posted.push({ url: this.url, fields });
    setTimeout(() => {
      if (cloudinaryHolds) return this.upload.onprogress?.({ lengthComputable: true, loaded: 37, total: 100 } as ProgressEvent);
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 } as ProgressEvent);
      if (!cloudinaryAnswers) return this.onerror?.();
      this.status = 200;
      this.responseText = JSON.stringify({ version: 1796411361, signature: "b".repeat(40), public_id: fields.public_id, bytes: 99 });
      this.onload?.();
    }, 0);
  }
}

/** The API: tickets numbered in order, each confirmed ready; `photos` says which calls were made. */
let calls: Array<{ url: string; method: string; body?: unknown }> = [];
let ticketCount = 0;
/** The edition's cover the API finds for an ISBN (story 15-01); NONE unless a test says otherwise. */
const COVER_URL = "https://res.cloudinary.com/demo/image/upload/v1/binah-shelf/covers/9782266261548";
let coverAnswer: { status: string; url: string | null; previewUrl?: string | null } = { status: "NONE", url: null };
let editions: unknown[] = [VILLE];
/** The studio's draft as the API keeps it (story 15-06): a picture is missing until a photo or the kept cover. */
let draftServer: ListingDraft;
let publishAnswer: Response | null = null;
function saveDraftOn(body: Record<string, unknown>): ListingDraft {
  const next = {
    ...draftServer,
    revision: draftServer.revision + 1,
    ...("photoUploadIds" in body && { photos: (body.photoUploadIds as string[]).map((id) => ({ id, url: `https://res.cloudinary.com/demo/image/upload/v1/${id}` })) }),
    ...("mainUploadId" in body && { mainUploadId: body.mainUploadId as string | null }),
    ...("useEditionCover" in body && { useEditionCover: body.useEditionCover as boolean }),
  };
  const picture = next.photos.length > 0 || (next.useEditionCover && coverAnswer.status === "FOUND");
  draftServer = { ...next, missing: picture ? [] : ["PICTURES"] };
  return draftServer;
}
function api({ available = true, listing = {} as Record<string, unknown> } = {}) {
  calls = [];
  ticketCount = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
    if (url === "/api/v1/seller/photo-uploads" && method === "POST") {
      if (!available) return Response.json({ error: { code: "IMAGES_NOT_CONFIGURED" } }, { status: 503 });
      ticketCount += 1;
      return Response.json({ ...TICKET, id: `upload-${ticketCount}`, publicId: `name-${ticketCount}` }, { status: 201 });
    }
    const confirm = /^\/api\/v1\/seller\/photo-uploads\/(upload-\d+)\/confirm$/.exec(url);
    if (confirm) return Response.json({ id: confirm[1], url: `https://res.cloudinary.com/demo/image/upload/v1/${confirm[1]}`, width: 3, height: 4 });
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (url.startsWith("/api/v1/seller/drafts/") && method === "PATCH") return Response.json(saveDraftOn(JSON.parse(init!.body as string)));
    if (url.endsWith("/publish")) return publishAnswer ?? Response.json({ id: "l1", book: { title: "Ville cruelle" } });
    if (url.startsWith("/api/v1/seller/editions/cover?") || url.startsWith("/api/v1/seller/editions/cover/state?")) return Response.json(coverAnswer);
    if (url.startsWith("/api/v1/seller/editions")) return Response.json({ items: editions });
    if (url === "/api/v1/seller/listings")
      return Response.json(
        { id: "l1", status: "PUBLISHED", condition: "GOOD", priceXaf: 2500, quantity: 1, description: null, sellerRef: null, publishedAt: null, createdAt: "", book: { slug: "ville-cruelle", title: "Ville cruelle" }, photos: [], ...listing },
        { status: 201 },
      );
    return new Response(null, { status: 404 });
  });
}

const jpeg = (name = "couverture.jpg", size = 1000, type = "image/jpeg") => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const picker = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
const photoNames = () => within(screen.getByRole("list", { name: "Photos, dans l'ordre des lecteurs" })).queryAllByRole("img").map((img) => img.getAttribute("alt"));

beforeEach(() => {
  publishAnswer = null;
  coverAnswer = { status: "NONE", url: null };
  editions = [VILLE];
  posted.length = 0;
  cloudinaryAnswers = true;
  cloudinaryHolds = false;
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
  URL.revokeObjectURL = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("« Photos de l'exemplaire » (story 04-03)", () => {
  it("four guided places, the framing advice, the camera offered, and no promise of a harmonised background", () => {
    api();
    renderWithIntl(<ListingPhotos id="p" available onChange={vi.fn()} attempt={0} />);
    expect(screen.getByText("Posez le livre à plat, cadrez-le dans les pointillés. Pour l'occasion, photographiez les défauts.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Ajouter : / }).map((b) => b.textContent)).toEqual(["+Ajouter : CouvertureCouverture", "+Ajouter : DosDos", "+Ajouter : DéfautDéfaut", "+Ajouter : TrancheTranche"]);
    // The picker: the four formats (HEIC by extension too), several at once, no `capture` (camera and gallery both offered).
    expect(picker()).toHaveAttribute("accept", PHOTO_ACCEPT);
    expect(PHOTO_ACCEPT).toBe("image/jpeg,image/png,image/webp,image/heic,.heic");
    expect(picker()).toHaveAttribute("multiple");
    expect(picker()).not.toHaveAttribute("capture");
    expect(document.body).not.toHaveTextContent(/harmonise|éclaircie|fond/i);
  });

  it("refuses a file over 10 MB or of another type before sending", async () => {
    const fetchMock = api();
    const user = userEvent.setup({ applyAccept: false });
    renderWithIntl(<ListingPhotos id="p" available onChange={vi.fn()} attempt={0} />);
    await user.upload(picker(), [jpeg("lourde.jpg", 10 * 1024 * 1024 + 1), jpeg("anim.gif", 100, "image/gif")]);
    expect(await screen.findByText("Photo trop lourde : 10 Mo au plus.")).toBeInTheDocument();
    expect(screen.getByText("Format refusé : JPEG, PNG, WebP ou HEIC.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
    // Nothing to send again: no « Réessayer ».
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
  });

  it("sends each photo straight to Cloudinary with the API's signed parameters, then confirms it", async () => {
    api();
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
    await user.upload(picker(), jpeg());
    expect(await screen.findByText("Couverture ✓")).toBeInTheDocument();
    expect(posted).toEqual([
      {
        url: TICKET.uploadUrl,
        fields: { file: "<file>", api_key: "123", timestamp: "1796411361", upload_preset: TICKET.uploadPreset, asset_folder: TICKET.assetFolder, public_id: "name-1", signature: TICKET.signature },
      },
    ]);
    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ["POST", "/api/v1/seller/photo-uploads", undefined],
      ["POST", "/api/v1/seller/photo-uploads/upload-1/confirm", { version: 1796411361, signature: "b".repeat(40) }],
    ]);
    expect(onChange).toHaveBeenLastCalledWith({ ids: ["upload-1"], busy: false, failed: false, main: "blob:preview-1", mainUploadId: null });
  });

  it("orders, reorders and removes: the first is the main one", async () => {
    api();
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
    await user.upload(picker(), [jpeg("a.jpg"), jpeg("b.jpg"), jpeg("c.jpg")]);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-1", "upload-2", "upload-3"], busy: false })));
    expect(photoNames()).toEqual(["Couverture", "Dos", "Défaut"]);
    // The third becomes the second: the place's name follows the place.
    await user.click(screen.getByRole("button", { name: "Avancer la photo 3" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-1", "upload-3", "upload-2"] }));
    expect(screen.getByRole("button", { name: "Avancer la photo 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reculer la photo 3" })).toBeDisabled();
    // Removing the cover: the next one is the main one, and the API destroys the removed one.
    await user.click(screen.getByRole("button", { name: "Retirer la photo 1" }));
    expect(onChange).toHaveBeenLastCalledWith({ ids: ["upload-3", "upload-2"], busy: false, failed: false, main: "blob:preview-3", mainUploadId: null });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", url: "/api/v1/seller/photo-uploads/upload-1" });
  });

  it("keeps the focus on the moved photo, on its other arrow once this one is disabled", async () => {
    api();
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
    await user.upload(picker(), [jpeg("a.jpg"), jpeg("b.jpg"), jpeg("c.jpg")]);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ busy: false })));
    // Third to second: the same arrow, at its new place.
    await user.click(screen.getByRole("button", { name: "Avancer la photo 3" }));
    expect(screen.getByRole("button", { name: "Avancer la photo 2" })).toHaveFocus();
    // Second to first: « Avancer » is disabled there, so « Reculer » of the same photo.
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-3", "upload-1", "upload-2"] }));
    expect(screen.getByRole("button", { name: "Avancer la photo 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reculer la photo 1" })).toHaveFocus();
    // And back to the end: « Avancer » of the last place.
    await user.keyboard("{Enter}");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Reculer la photo 3" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Avancer la photo 3" })).toHaveFocus();
  });

  it("says the progress to screen readers at a few steps, not every percent", async () => {
    api();
    cloudinaryHolds = true;
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={vi.fn()} attempt={0} />);
    await user.upload(picker(), jpeg());
    const shown = await screen.findByText("Envoi… 37 %");
    expect(shown).toHaveAttribute("aria-hidden", "true");
    const spoken = screen.getByText("Envoi… 0 %");
    expect(spoken).toHaveClass("sr-only");
    expect(spoken.closest("[aria-live]")).not.toBeNull();
  });

  it("the main photo is the first ready one; a failed one is reported to the form", async () => {
    api();
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
    cloudinaryAnswers = false;
    await user.upload(picker(), jpeg("rate.jpg"));
    expect(await screen.findByText(/L'envoi n'a pas abouti\./)).toBeInTheDocument();
    // The parent hears of it in an effect after the render: wait for it, as for the second upload (flaky under load).
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ ids: [], busy: false, failed: true, main: null, mainUploadId: null }));
    cloudinaryAnswers = true;
    await user.upload(picker(), jpeg("dos.jpg"));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ ids: ["upload-2"], busy: false, failed: true, main: "blob:preview-2", mainUploadId: null }));
  });

  describe("« Photo principale » (story 15-02)", () => {
    const tiles = () => within(screen.getByRole("list", { name: "Photos, dans l'ordre des lecteurs" })).getAllByRole("listitem").filter((li) => li.dataset.slot === "photo");
    const badgeOn = () =>
      tiles().flatMap((tile, index) => {
        const badge = tile.querySelector<HTMLElement>("[data-slot=main-badge]");
        return badge ? [{ photo: index + 1, text: badge.textContent, fallback: badge.dataset.fallback !== undefined }] : [];
      });

    it("says what it is for; with no choice the first wears « Principale », muted", async () => {
      api();
      const onChange = vi.fn();
      const user = userEvent.setup();
      renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
      expect(screen.getByText("Choisissez la photo que les lecteurs verront en premier.")).toBeInTheDocument();
      await user.upload(picker(), [jpeg("a.jpg"), jpeg("b.jpg")]);
      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-1", "upload-2"], busy: false })));
      expect(badgeOn()).toEqual([{ photo: 1, text: "Principale", fallback: true }]);
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ main: "blob:preview-1", mainUploadId: null }));
      for (const n of [1, 2]) expect(screen.getByRole("button", { name: `Photo principale : photo ${n}` })).toHaveAttribute("aria-pressed", "false");
    });

    // Review round 1 (P3): the muted badge follows the photo readers will see, never a failed one.
    it("no choice and photo 1 failed: the muted badge is on the first ready photo; each toggle says what it is for", async () => {
      api();
      const onChange = vi.fn();
      const user = userEvent.setup();
      renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
      cloudinaryAnswers = false;
      await user.upload(picker(), jpeg("rate.jpg"));
      expect(await screen.findByText(/L'envoi n'a pas abouti\./)).toBeInTheDocument();
      expect(badgeOn()).toEqual([]);
      cloudinaryAnswers = true;
      await user.upload(picker(), jpeg("dos.jpg"));
      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-2"], main: "blob:preview-2" })));
      expect(badgeOn()).toEqual([{ photo: 2, text: "Principale", fallback: true }]);
      expect(screen.getByRole("button", { name: "Photo principale : photo 2" })).toHaveAccessibleDescription("Choisissez la photo que les lecteurs verront en premier.");
    });

    it("one at a time; moving photos keeps it; removing it falls back to the first", async () => {
      api();
      const onChange = vi.fn();
      const user = userEvent.setup();
      renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
      await user.upload(picker(), [jpeg("a.jpg"), jpeg("b.jpg"), jpeg("c.jpg")]);
      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-1", "upload-2", "upload-3"], busy: false })));
      await user.click(screen.getByRole("button", { name: "Photo principale : photo 2" }));
      expect(screen.getByRole("button", { name: "Photo principale : photo 2" })).toHaveAttribute("aria-pressed", "true");
      expect(badgeOn()).toEqual([{ photo: 2, text: "Principale", fallback: false }]);
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ main: "blob:preview-2", mainUploadId: "upload-2" }));
      // Another choice replaces it: one at a time.
      await user.click(screen.getByRole("button", { name: "Photo principale : photo 3" }));
      expect(screen.getByRole("button", { name: "Photo principale : photo 2" })).toHaveAttribute("aria-pressed", "false");
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ mainUploadId: "upload-3" }));
      // Moved first: still the main one (order and choice are independent).
      await user.click(screen.getByRole("button", { name: "Avancer la photo 3" }));
      await user.click(screen.getByRole("button", { name: "Avancer la photo 2" }));
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ["upload-3", "upload-1", "upload-2"], mainUploadId: "upload-3" }));
      expect(badgeOn()).toEqual([{ photo: 1, text: "Principale", fallback: false }]);
      // Removed: no choice left, the first photo wears the muted badge.
      await user.click(screen.getByRole("button", { name: "Retirer la photo 1" }));
      expect(onChange).toHaveBeenLastCalledWith({ ids: ["upload-1", "upload-2"], busy: false, failed: false, main: "blob:preview-1", mainUploadId: null });
      expect(badgeOn()).toEqual([{ photo: 1, text: "Principale", fallback: true }]);
    });

    it("pressed again: no choice", async () => {
      api();
      const onChange = vi.fn();
      const user = userEvent.setup();
      renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
      await user.upload(picker(), [jpeg("a.jpg"), jpeg("b.jpg")]);
      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ busy: false, ids: ["upload-1", "upload-2"] })));
      await user.click(screen.getByRole("button", { name: "Photo principale : photo 2" }));
      await user.click(screen.getByRole("button", { name: "Photo principale : photo 2" }));
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ main: "blob:preview-1", mainUploadId: null }));
    });

    it("the edit view starts from the copy's choice", () => {
      const onChange = vi.fn();
      renderWithIntl(
        <ListingPhotos
          id="p"
          available
          onChange={onChange}
          attempt={0}
          initial={[
            { id: "u1", url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg", isMain: false },
            { id: "u2", url: "https://res.cloudinary.com/x/image/upload/v1/b.jpg", isMain: true },
          ]}
        />,
      );
      expect(screen.getByRole("button", { name: "Photo principale : photo 2" })).toHaveAttribute("aria-pressed", "true");
      expect(badgeOn()).toEqual([{ photo: 2, text: "Principale", fallback: false }]);
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ main: "https://res.cloudinary.com/x/image/upload/v1/b.jpg", mainUploadId: "u2" }));
    });

    it("in English", async () => {
      api();
      const user = userEvent.setup();
      render(
        <NextIntlClientProvider locale="en" messages={en}>
          <ListingPhotos id="p" available onChange={vi.fn()} attempt={0} />
        </NextIntlClientProvider>,
      );
      expect(screen.getByText("Choose the photo readers see first.")).toBeInTheDocument();
      await user.upload(picker(), jpeg("a.jpg"));
      expect(await screen.findByRole("button", { name: "Main photo: photo 1" })).toBeInTheDocument();
      expect(screen.getByText("Main")).toBeInTheDocument();
    });
  });

  it("six at most; a failed send says so and can be sent again", async () => {
    api();
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} />);
    await user.upload(picker(), Array.from({ length: 7 }, (_, i) => jpeg(`${i}.jpg`)));
    expect(await screen.findByText("6 photos au plus : les autres n'ont pas été ajoutées.")).toBeInTheDocument();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ busy: false })));
    expect(photoNames()).toEqual(["Couverture", "Dos", "Défaut", "Tranche", "Photo 5", "Photo 6"]);
    expect(screen.queryByRole("button", { name: /^Ajouter/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retirer la photo 6" }));
    cloudinaryAnswers = false;
    await user.upload(picker(), jpeg("lent.jpg"));
    expect(await screen.findByText(/L'envoi n'a pas abouti\./)).toBeInTheDocument();
    // The failure shows first; the photos report « not busy » on the next render.
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ busy: false })));
    expect(onChange.mock.lastCall![0].ids).toHaveLength(5);
    cloudinaryAnswers = true;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(onChange.mock.lastCall![0].ids).toHaveLength(6));
  });

  it("says photos are unavailable when the API has no Cloudinary", () => {
    api();
    renderWithIntl(<ListingPhotos id="p" available={false} onChange={vi.fn()} attempt={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("Les photos sont indisponibles pour le moment : gardez ce livre en brouillon");
    expect(document.querySelector('input[type="file"]')).toBeNull();
    // Review round 2 (P3): no « Photo principale » hint when there is no photo to choose from.
    expect(screen.queryByText("Choisissez la photo que les lecteurs verront en premier.")).toBeNull();
  });

  it("shows the main-photo hint when photos can be added", () => {
    api();
    renderWithIntl(<ListingPhotos id="p" available onChange={vi.fn()} attempt={0} />);
    expect(screen.getByText("Choisissez la photo que les lecteurs verront en premier.")).toBeInTheDocument();
  });
});

/** The studio's « Photos » step (story 15-06): the photos save with the draft, « Publier » waits for them. */
const DRAFT_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const READY: ListingDraft = {
  id: DRAFT_ID,
  listingId: null,
  listingStatus: null,
  requestId: null,
  request: null,
  revision: 1,
  book: { title: "Ville cruelle", author: "Eza Boto" },
  fromEditionId: null,
  copy: { condition: "GOOD", priceXaf: 2500 },
  photos: [],
  mainUploadId: null,
  tableOfContents: null,
  useEditionCover: false,
  otherTitle: null,
  isbnLookup: null,
  missing: ["PICTURES"],
  errors: [],
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
};
const saved = () => calls.filter((c) => c.method === "PATCH").map((c) => c.body as Record<string, unknown>);
const published = () => calls.filter((c) => c.url === `/api/v1/seller/drafts/${DRAFT_ID}/publish`);

function studio(draft: Partial<ListingDraft> = {}, photosAvailable = true) {
  draftServer = { ...READY, ...draft };
  return renderWithIntl(<ListingStudio draft={draftServer} shopName="Page 237" photosAvailable={photosAvailable} />);
}
const go = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(within(screen.getByRole("navigation", { name: "Étapes" })).getByRole("button", { name: new RegExp(name) }));

describe("the studio with its photos (story 15-06)", () => {
  it("the photos are saved in order with the draft, the preview shows them, then « Publier » sends nothing but the draft", async () => {
    api();
    const user = userEvent.setup();
    studio();
    await go(user, "Photos");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toContain("03Photos");
    await user.upload(picker(), [jpeg("dos.jpg"), jpeg("couverture.jpg")]);
    await screen.findByText("Dos ✓");
    await user.click(screen.getByRole("button", { name: "Avancer la photo 2" }));
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(preview).getByRole("img", { name: "Photo de l'exemplaire" })).toHaveAttribute("src", "blob:preview-2");
    await go(user, "Vérifier");
    await waitFor(() => expect(saved().at(-1)).toMatchObject({ photoUploadIds: ["upload-2", "upload-1"] }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(published()).toHaveLength(1));
    expect(calls.some((c) => c.url === "/api/v1/seller/listings")).toBe(false);
  });

  it("the chosen main photo is saved and shown in the preview (story 15-02)", async () => {
    api();
    const user = userEvent.setup();
    studio();
    await go(user, "Photos");
    await user.upload(picker(), [jpeg("couverture.jpg"), jpeg("table.jpg")]);
    await screen.findByText("Dos ✓");
    await user.click(screen.getByRole("button", { name: "Photo principale : photo 2" }));
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(preview).getByRole("img", { name: "Photo de l'exemplaire" })).toHaveAttribute("src", "blob:preview-2");
    await go(user, "Vérifier");
    await waitFor(() => expect(saved().at(-1)).toMatchObject({ photoUploadIds: ["upload-1", "upload-2"], mainUploadId: "upload-2" }));
  });

  it("a failed photo stops « Publier » until it is sent again or removed", async () => {
    api();
    const user = userEvent.setup();
    studio();
    await go(user, "Photos");
    await user.upload(picker(), jpeg("couverture.jpg"));
    await screen.findByText("Couverture ✓");
    cloudinaryAnswers = false;
    await user.upload(picker(), jpeg("dos.jpg"));
    await screen.findByText(/L'envoi n'a pas abouti\./);
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(preview).getByRole("img", { name: "Photo de l'exemplaire" })).toHaveAttribute("src", "blob:preview-1");
    await go(user, "Vérifier");
    expect(await screen.findByText("Une photo n'a pas été envoyée : réessayez-la ou retirez-la.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeDisabled();
    await go(user, "Photos");
    await user.click(screen.getByRole("button", { name: "Retirer la photo 2" }));
    await go(user, "Vérifier");
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeEnabled());
    expect(saved().at(-1)).toMatchObject({ photoUploadIds: ["upload-1"] });
  });

  it("no copy publishes without a picture, « Neuf » included; with photos unavailable the draft simply waits", async () => {
    api();
    const user = userEvent.setup();
    studio({ copy: { condition: "NEW", priceXaf: 2500 } }, false);
    await go(user, "Photos");
    expect(screen.getByText(/Les photos sont indisponibles pour le moment/)).toBeInTheDocument();
    await go(user, "Vérifier");
    expect(screen.getByRole("button", { name: "Entre 1 et 6 photos (la couverture gardée compte pour une)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeDisabled();
    expect(screen.getByText("Enregistré")).toBeInTheDocument();
  });

  it("the API's « 6 photos au plus, couverture comprise. » is said under the photos, the step opened", async () => {
    api();
    publishAnswer = Response.json(
      { error: { code: "VALIDATION_FAILED", message: "6 photos au plus, couverture comprise.", details: [{ field: "photoUploadIds", rules: ["picturesWithCover"], limits: { max: 6 } }] } },
      { status: 400 },
    );
    const user = userEvent.setup();
    studio({ photos: [{ id: "upload-9", url: "https://res.cloudinary.com/demo/image/upload/v1/upload-9" }], missing: [] });
    await go(user, "Vérifier");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toContain("03Photos"));
    expect(screen.getAllByText("6 photos au plus, couverture comprise.").length).toBeGreaterThan(0);
  });
});

describe("the photo client", () => {
  it("checks type and size as the API does, HEIC included", () => {
    expect(checkPhotoFile({ name: "a.jpg", size: 10 * 1024 * 1024, type: "image/jpeg" })).toBeNull();
    expect(checkPhotoFile({ name: "a.jpg", size: 10 * 1024 * 1024 + 1, type: "image/jpeg" })).toBe("large");
    expect(checkPhotoFile({ name: "IMG_0001.HEIC", size: 1, type: "" })).toBeNull();
    expect(checkPhotoFile({ name: "a.heic", size: 1, type: "image/heic" })).toBeNull();
    expect(checkPhotoFile({ name: "a.webp", size: 1, type: "image/webp" })).toBeNull();
    expect(checkPhotoFile({ name: "a.gif", size: 1, type: "image/gif" })).toBe("type");
    expect(checkPhotoFile({ name: "a.pdf", size: 1, type: "" })).toBe("type");
    // No HEIF: the Cloudinary preset accepts HEIC only.
    expect(checkPhotoFile({ name: "a.heif", size: 1, type: "image/heif" })).toBe("type");
    expect(checkPhotoFile({ name: "a.heif", size: 1, type: "" })).toBe("type");
  });

  it("says why an upload was refused", async () => {
    const answer = (status: number, code?: string) => (async () => Response.json({ error: { code } }, { status })) as typeof fetch;
    expect(await uploadPhoto(jpeg(), vi.fn(), answer(503, "IMAGES_NOT_CONFIGURED"))).toEqual({ ok: false, error: "unavailable" });
    expect(await uploadPhoto(jpeg(), vi.fn(), answer(429, "TOO_MANY_UPLOADS"))).toEqual({ ok: false, error: "tooMany" });
    expect(await uploadPhoto(jpeg(), vi.fn(), answer(403, "SHOP_NOT_APPROVED"))).toEqual({ ok: false, error: "notApproved" });
    const confirmRefused = (code: string) =>
      (async (url: string) =>
        url.endsWith("/confirm") ? Response.json({ error: { code } }, { status: 400 }) : Response.json({ ...TICKET, id: "u", publicId: "n" }, { status: 201 })) as unknown as typeof fetch;
    const cloud = async () => ({ version: 1, signature: "c".repeat(40) });
    expect(await uploadPhoto(jpeg(), vi.fn(), confirmRefused("PHOTO_TOO_LARGE"), cloud)).toEqual({ ok: false, error: "large" });
    expect(await uploadPhoto(jpeg(), vi.fn(), confirmRefused("PHOTO_FORMAT_REFUSED"), cloud)).toEqual({ ok: false, error: "type" });
    expect(await uploadPhoto(jpeg(), vi.fn(), confirmRefused("UPLOAD_NOT_VERIFIED"), cloud)).toEqual({ ok: false, error: "failed" });
  });

  it("posts only the ticket's fields, and reads only Cloudinary's version and signature", async () => {
    const progress = vi.fn();
    const answer = await sendToCloudinary({ ...TICKET, id: "u", publicId: "n" }, jpeg(), progress, new FakeXhr() as unknown as XMLHttpRequest);
    expect(answer).toEqual({ version: 1796411361, signature: "b".repeat(40) });
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(Object.keys(posted.at(-1)!.fields).sort()).toEqual(["api_key", "asset_folder", "file", "public_id", "signature", "timestamp", "upload_preset"]);
  });
});

describe("the edition's cover in the studio (story 15-01)", () => {
  const WITH_ISBN = { book: { title: "Ville cruelle", author: "Eza Boto", isbn: "9782266261548" }, useEditionCover: true };

  it("a cover found: the box, checked; the cover alone is enough to publish; unchecked: a picture is missing again", async () => {
    coverAnswer = { status: "FOUND", url: COVER_URL };
    api();
    const user = userEvent.setup();
    studio({ ...WITH_ISBN, missing: [] });
    await go(user, "Photos");
    expect(await screen.findByText("Couverture de l'édition")).toBeInTheDocument();
    expect(calls.filter((c) => c.url.startsWith("/api/v1/seller/editions/cover?")).map((c) => c.url)).toEqual(["/api/v1/seller/editions/cover?isbn=9782266261548"]);
    expect(screen.getByRole("img", { name: "Couverture de l'édition trouvée pour cet ISBN" })).toHaveAttribute("src", COVER_URL);
    const box = screen.getByRole("checkbox", { name: "Utiliser cette couverture" });
    expect(box).toBeChecked();
    // The preview shows the cover while there is no photo, named as the cover.
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(preview).getByRole("img", { name: "Couverture de l'édition" })).toHaveAttribute("src", COVER_URL);
    expect(preview.querySelector('[data-slot="preview-tag"]')).toBeNull();

    await user.click(box);
    expect(box).not.toBeChecked();
    await go(user, "Vérifier");
    await waitFor(() => expect(saved().at(-1)).toMatchObject({ useEditionCover: false }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeDisabled());
    await go(user, "Photos");
    await user.click(screen.getByRole("checkbox", { name: "Utiliser cette couverture" }));
    await go(user, "Vérifier");
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(published()).toHaveLength(1));
  });

  it("no cover found, or none known: no box, a picture is still missing", async () => {
    for (const answer of [{ status: "NONE", url: null }, { status: "UNKNOWN", url: null }]) {
      coverAnswer = answer;
      api();
      const user = userEvent.setup();
      const { unmount } = studio(WITH_ISBN);
      await go(user, "Photos");
      await waitFor(() => expect(calls.some((c) => c.url.startsWith("/api/v1/seller/editions/cover?"))).toBe(true));
      expect(screen.queryByText("Couverture de l'édition")).not.toBeInTheDocument();
      expect(screen.queryByRole("checkbox", { name: "Utiliser cette couverture" })).not.toBeInTheDocument();
      await go(user, "Vérifier");
      expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeDisabled();
      unmount();
      vi.restoreAllMocks();
    }
  });

  it("not known now: « Réessayer » asks again, and the cover found then is offered (review P3)", async () => {
    coverAnswer = { status: "UNKNOWN", url: null };
    api();
    const user = userEvent.setup();
    studio(WITH_ISBN);
    await go(user, "Photos");
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    expect(screen.getByText("La couverture de l'édition n'a pas pu être cherchée pour l'instant.")).toBeInTheDocument();
    coverAnswer = { status: "FOUND", url: COVER_URL };
    await user.click(retry);
    expect(await screen.findByRole("checkbox", { name: "Utiliser cette couverture" })).toBeChecked();
    expect(calls.filter((c) => c.url.startsWith("/api/v1/seller/editions/cover?"))).toHaveLength(2);
  });

  it("story 15-08: the cover on its way (PENDING): the box with its skeleton, checked; it is no picture yet, so publishing still waits for a photo", async () => {
    coverAnswer = { status: "PENDING", url: null, previewUrl: null };
    api();
    const user = userEvent.setup();
    studio(WITH_ISBN);
    await go(user, "Photos");
    expect(await screen.findByText("Recherche de la couverture… Vous pouvez continuer.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Utiliser cette couverture" })).toBeChecked();
    expect(screen.getByText("Ajoutez des photos de votre exemplaire")).toBeInTheDocument();
    // The preview has no cover to show yet.
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(preview).queryByRole("img", { name: "Couverture de l'édition" })).not.toBeInTheDocument();
    await go(user, "Vérifier");
    expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeDisabled();
  });

  it("story 15-08: a cover fetched and held: the studio shows it from our own API, in the box and the preview", async () => {
    const preview = "/v1/seller/editions/cover/preview?isbn=9782266261548";
    coverAnswer = { status: "FOUND", url: null, previewUrl: preview };
    api();
    const user = userEvent.setup();
    studio({ ...WITH_ISBN, missing: [] });
    await go(user, "Photos");
    expect(await screen.findByRole("img", { name: "Couverture de l'édition trouvée pour cet ISBN" })).toHaveAttribute("src", `/api${preview}`);
    const aside = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(within(aside).getByRole("img", { name: "Couverture de l'édition" })).toHaveAttribute("src", `/api${preview}`);
  });

  it("the cover kept: 5 photos at most, « Ajouter une photo » disabled at the limit and said", async () => {
    api();
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithIntl(<ListingPhotos id="p" available onChange={onChange} attempt={0} cover={{ box: null, shown: true, kept: true }} />);
    await user.upload(picker(), Array.from({ length: 6 }, (_, i) => jpeg(`${i}.jpg`)));
    await waitFor(() => expect(onChange.mock.lastCall![0].ids).toHaveLength(5));
    expect(photoNames()).toHaveLength(5);
    expect(screen.getByRole("button", { name: /Ajouter une photo/ })).toBeDisabled();
    expect(screen.getByText("6 photos au plus, couverture comprise.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Ajouter : / })).not.toBeInTheDocument();
  });

});
