import type { ApiClient, BookCondition, DraftSummary, ListingDraft } from "@binah/openapi-client";

/**
 * The studio's drafts as the server pages read them (story 15-06), from `@Roles('SELLER')` routes
 * with the visitor's cookies: the API decides whose draft it is (another shop's is « introuvable »).
 */
export type DraftRead =
  | { kind: "signedOut" }
  /** Not a seller: the layout already shows what applies. */
  | { kind: "forbidden" }
  | { kind: "notApproved" }
  | { kind: "notFound" }
  /** 409 `DRAFT_LIMIT`: 100 open drafts already. */
  | { kind: "limit" }
  /** 409 `LISTING_REMOVED`: the owner removed the copy (story 10-04); the page shows why. */
  | { kind: "removed" }
  /** 429 (too many drafts opened in a minute) or the API failing: said, with the way back (review P3-1). */
  | { kind: "unavailable" }
  | { kind: "draft"; draft: ListingDraft };

const codeOf = (error: unknown) => (error as { error?: { code?: string } } | undefined)?.error?.code;

function readDraft(data: ListingDraft | undefined, error: unknown, response: Response, what: string): DraftRead {
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return codeOf(error) === "SHOP_NOT_APPROVED" ? { kind: "notApproved" } : { kind: "forbidden" };
  if (response.status === 404) return { kind: "notFound" };
  if (response.status === 409 && codeOf(error) === "DRAFT_LIMIT") return { kind: "limit" };
  if (response.status === 409 && codeOf(error) === "LISTING_REMOVED") return { kind: "removed" };
  if (!data) {
    if (response.status === 429 || response.status >= 500) return { kind: "unavailable" };
    throw new Error(`${what} failed with status ${response.status}`);
  }
  return { kind: "draft", draft: data };
}

/** `/seller/studio/{id}`: the draft as last saved. */
export async function getDraft(client: ApiClient, id: string): Promise<DraftRead> {
  const { data, error, response } = await client.GET("/v1/seller/drafts/{id}", { params: { path: { id } }, cache: "no-store" });
  return readDraft(data, error, response, "GET /v1/seller/drafts/{id}");
}

/** « Ajouter un livre »: a new draft (or the seller's empty one, never typed in). */
export async function startDraft(client: ApiClient): Promise<DraftRead> {
  const { data, error, response } = await client.POST("/v1/seller/drafts", { cache: "no-store" });
  return readDraft(data, error, response, "POST /v1/seller/drafts");
}

/** What « Je l'ai » of a request carries (stories 11-05, 11-09, `putOnSalePrefill`): the request, the book, a price and a condition to start from. */
export type PutOnSale = { requestId?: string; book: { title: string; author: string }; copy: { condition?: BookCondition; price?: string } };

/**
 * « Je l'ai » (stories 11-05, 11-09): the new draft filled with the request's book, price and condition,
 * and the request it answers once published, saved as typed (`PATCH /v1/seller/drafts/{id}`). Only a draft nothing was typed in (revision 1) is
 * filled: the seller's own typing always wins. The photo is still asked (rule P4). A save refused
 * leaves the draft empty, as « Ajouter un livre » would.
 */
export async function prefillDraft(client: ApiClient, draft: ListingDraft, prefill: PutOnSale): Promise<ListingDraft> {
  if (draft.revision !== 1) return draft;
  const price = prefill.copy.price ? Number(prefill.copy.price) : null;
  const { data } = await client
    .PATCH("/v1/seller/drafts/{id}", {
      params: { path: { id: draft.id } },
      body: {
        revision: draft.revision,
        ...(prefill.requestId && { requestId: prefill.requestId }),
        book: { title: prefill.book.title, ...(prefill.book.author && { author: prefill.book.author }) },
        copy: { ...(prefill.copy.condition && { condition: prefill.copy.condition }), ...(price !== null && { priceXaf: price }) },
      },
      cache: "no-store",
    })
    .catch(() => ({ data: undefined }));
  return data ?? draft;
}

/** « Modifier » a copy: its open draft, or a new one filled with the copy. */
export async function openListingDraft(client: ApiClient, listingId: string): Promise<DraftRead> {
  const { data, error, response } = await client.POST("/v1/seller/listings/{id}/draft", { params: { path: { id: listingId } }, cache: "no-store" });
  return readDraft(data, error, response, "POST /v1/seller/listings/{id}/draft");
}

/**
 * « À compléter » and « Modifications non publiées » (« Mes livres »): the shop's open drafts;
 * `null` when the question failed, so the page says so rather than hiding the drafts (review P3-6).
 */
export async function getDrafts(client: ApiClient): Promise<DraftSummary[] | null> {
  const { data } = await client.GET("/v1/seller/drafts", { cache: "no-store" }).catch(() => ({ data: undefined }));
  return data?.items ?? null;
}
