import type { ApiClient, MergeLevel, QueuedReference, ReferenceCorrection, ReferenceDetail, SellerEdition } from "@binah/openapi-client";
import { call, type DeskError, type DeskOutcome, outcome, refusal, tidyReason } from "./admin-shops";

/**
 * The guichet's « Fiches livres » (story 04-05): the queue read by the page with the visitor's
 * cookies, and the browser's calls through the site's own origin (`/api/v1/admin/*`).
 * `@Roles('ADMIN')` decides on the API; every rule checked here is checked there again.
 */

/** The pending references, oldest first; null when the API refuses (the shops' answer already decided what the page shows). */
export async function getPendingReferences(client: ApiClient): Promise<QueuedReference[] | null> {
  const { data, response } = await client.GET("/v1/admin/book-references", { cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  if (!data) throw new Error(`GET /v1/admin/book-references failed with status ${response.status}`);
  return data.items;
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

/** The fields a correction form edits, as text. */
export type CorrectionForm = { title: string; author: string; isbn: string; publisher: string; publishedYear: string; pages: string };

/** What the form holds, from the reference as the API answered it. */
export function correctionForm(detail: ReferenceDetail): CorrectionForm {
  return {
    title: detail.work.title,
    author: detail.work.author,
    isbn: detail.edition.isbn ?? "",
    publisher: detail.edition.publisher ?? "",
    publishedYear: detail.edition.publishedYear?.toString() ?? "",
    pages: detail.edition.pages?.toString() ?? "",
  };
}

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
/** An optional number: empty is none (null), else the integer typed (the API checks the bounds). */
const number = (value: string) => (tidy(value) === "" ? null : Number(tidy(value)));

/**
 * The fields that changed, as the API takes them: an emptied optional field is sent as null; the
 * work's title and author only for a new book (`newWork`), never « une autre édition ».
 */
export function correctionChanges(detail: ReferenceDetail, form: CorrectionForm): ReferenceCorrection {
  const before = correctionForm(detail);
  const changes: ReferenceCorrection = {};
  if (detail.newWork) {
    if (tidy(form.title) !== before.title) changes.title = tidy(form.title);
    if (tidy(form.author) !== before.author) changes.author = tidy(form.author);
  }
  if (tidy(form.isbn) !== before.isbn) changes.isbn = tidy(form.isbn) || null;
  if (tidy(form.publisher) !== before.publisher) changes.publisher = tidy(form.publisher) || null;
  if (tidy(form.publishedYear) !== before.publishedYear) changes.publishedYear = number(form.publishedYear);
  if (tidy(form.pages) !== before.pages) changes.pages = number(form.pages);
  return changes;
}
