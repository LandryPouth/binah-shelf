import type { ApiClient, MergeLevel, QueuedReference, ReferenceCorrection, ReferenceDetail, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, tidyListingText } from "@binah/shared";
import { call, type DeskError, type DeskOutcome, outcome, refusal, tidyReason } from "./admin-shops";
import { readWhole } from "./book-fields";
import { checkProposal, type ProposalErrors, type ProposalValues } from "./edition-proposals";

/**
 * The guichet's « Fiches livres » (story 04-05): the queue read by the page with the visitor's
 * cookies, and the browser's calls through the site's own origin (`/api/v1/admin/*`).
 * `@Roles('ADMIN')` decides on the API; every rule checked here is checked there again.
 */

/** The pending references, oldest first (at most 200), and how many wait in all; null when the API refuses (the shops' answer already decided what the page shows). */
export async function getPendingReferences(client: ApiClient): Promise<{ items: QueuedReference[]; total: number } | null> {
  const { data, response } = await client.GET("/v1/admin/book-references", { cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  if (!data) throw new Error(`GET /v1/admin/book-references failed with status ${response.status}`);
  return { items: data.items, total: data.total };
}

const reference = (id: string, action = "") => `book-references/${encodeURIComponent(id)}${action}`;

export type ReferenceDetailOutcome = { ok: true; detail: ReferenceDetail } | { ok: false; error: DeskError };

/** The reference in full, read when the admin opens it. */
export async function fetchReference(id: string, send: typeof fetch = fetch): Promise<ReferenceDetailOutcome> {
  const res = await call(reference(id), "GET", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  if (!res.ok) return { ok: false, error: await refusal(res) };
  return { ok: true, detail: (await res.json()) as ReferenceDetail };
}

/** « Valider » or « Garder séparée ». */
export async function approveReference(id: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(reference(id, "/approve"), "POST", {}, send));
}

/** « Corriger puis valider »: only the fields that changed. */
export async function correctReference(id: string, changes: ReferenceCorrection, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(reference(id, "/correct"), "POST", changes, send));
}

/** « Fusionner »: into an approved edition (`EDITION`), or under an approved work (`WORK`). */
export async function mergeReference(id: string, level: MergeLevel, targetId: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(reference(id, "/merge"), "POST", { level, targetId }, send));
}

/** « Refuser », with its reason (10–500 characters). */
export async function refuseReference(id: string, reason: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(reference(id, "/refuse"), "POST", { reason: tidyReason(reason) }, send));
}

/** The merge picker's search: approved editions of approved works only. */
export async function searchMergeTargets(q: string, send: typeof fetch = fetch): Promise<{ ok: true; items: SellerEdition[] } | { ok: false; error: DeskError }> {
  const res = await call(`book-references/merge-targets?q=${encodeURIComponent(q)}`, "GET", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  if (!res.ok) return { ok: false, error: await refusal(res) };
  return { ok: true, items: ((await res.json()) as { items: SellerEdition[] }).items };
}

/**
 * The correction form holds what the seller's « Créer la fiche du livre » holds (story 04-04),
 * under the same rules (`checkProposal`): every field of the work for a new book, the edition's
 * always (review 04-05, P3-11).
 */
export type CorrectionForm = ProposalValues;

/** What the form holds, from the reference as the API answered it. */
export function correctionForm(detail: ReferenceDetail): CorrectionForm {
  return {
    title: detail.work.title,
    author: detail.work.author,
    language: detail.work.language === "fr" || detail.work.language === "en" ? detail.work.language : null,
    rayon: detail.work.rayon,
    summary: detail.work.summary ?? "",
    isbn: detail.edition.isbn ?? "",
    publisher: detail.edition.publisher ?? "",
    year: detail.edition.publishedYear?.toString() ?? "",
    format: detail.edition.format,
    pages: detail.edition.pages?.toString() ?? "",
  };
}

/** The rules said at each field before sending (a year or a page count that is not one included, P3-12); the API checks them again. */
export function checkCorrection(detail: ReferenceDetail, form: CorrectionForm): ProposalErrors {
  return checkProposal(form, detail.newWork);
}

/** An optional whole number as typed: empty is none (null); call only once `checkCorrection` passed. */
const whole = (typed: string, min: number, max: number) => readWhole(typed, min, max) ?? null;

/**
 * The fields that changed, as the API takes them: an emptied optional field is sent as null; the
 * work's fields (title, author, language, rayon, summary) only for a new book (`newWork`), never
 * « une autre édition ».
 */
export function correctionChanges(detail: ReferenceDetail, form: CorrectionForm): ReferenceCorrection {
  const before = correctionForm(detail);
  const text = (value: string) => tidyListingText(value);
  const changes: ReferenceCorrection = {};
  if (detail.newWork) {
    if (text(form.title) !== before.title) changes.title = text(form.title);
    if (text(form.author) !== before.author) changes.author = text(form.author);
    if (form.language && form.language !== before.language) changes.language = form.language;
    if (form.rayon && form.rayon !== before.rayon) changes.rayon = form.rayon;
    if (text(form.summary) !== before.summary) changes.summary = text(form.summary) || null;
  }
  if (text(form.isbn) !== before.isbn) changes.isbn = text(form.isbn) || null;
  if (text(form.publisher) !== before.publisher) changes.publisher = text(form.publisher) || null;
  const year = whole(form.year, REFERENCE_RULES.yearMin, REFERENCE_RULES.yearMax);
  if (year !== detail.edition.publishedYear) changes.publishedYear = year;
  if (form.format !== before.format) changes.format = form.format;
  const pages = whole(form.pages, REFERENCE_RULES.pagesMin, REFERENCE_RULES.pagesMax);
  if (pages !== detail.edition.pages) changes.pages = pages;
  return changes;
}
