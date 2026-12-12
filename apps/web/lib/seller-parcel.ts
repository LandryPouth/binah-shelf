import type { SellerParcel } from "@binah/openapi-client";
import { ORDER_REF_PATTERN } from "@binah/shared";
import { fetchWithSession } from "./session-client";

export type ParcelFailure = "notPicked" | "notInPreparation" | "gone" | "failed";
export type ParcelOutcome = { ok: true; parcel: SellerParcel } | { ok: false; signedOut?: true; form?: ParcelFailure };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function send(path: string, init: RequestInit, fetcher: typeof fetch): Promise<ParcelOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(path, { credentials: "same-origin", ...init }, fetcher);
  } catch {
    return { ok: false, form: "failed" };
  }
  if (res.ok) return { ok: true, parcel: (await res.json()) as SellerParcel };
  if (res.status === 401) return { ok: false, signedOut: true };
  if (res.status === 409) {
    const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    return { ok: false, form: code === "ITEMS_NOT_PICKED" ? "notPicked" : "notInPreparation" };
  }
  // 403 (the shop no longer approved) and 404 (gone, another shop's): the page reads again.
  if (res.status === 403 || res.status === 404) return { ok: false, form: "gone" };
  return { ok: false, form: "failed" };
}

/** Ticks (or unticks) one book of the parcel (story 07-07): `PUT /api/v1/seller/orders/{ref}/items/{itemId}/picked`, saved by the API per book. */
export function pickItem(ref: string, itemId: string, picked: boolean, fetcher: typeof fetch = fetch): Promise<ParcelOutcome> {
  if (!ORDER_REF_PATTERN.test(ref) || !UUID.test(itemId)) return Promise.resolve({ ok: false, form: "gone" });
  return send(
    `/api/v1/seller/orders/${encodeURIComponent(ref)}/items/${encodeURIComponent(itemId)}/picked`,
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ picked }) },
    fetcher,
  );
}

/** « Colis prêt » (story 07-07): `POST /api/v1/seller/orders/{ref}/ready`; the API checks every book is ticked. */
export function markReady(ref: string, fetcher: typeof fetch = fetch): Promise<ParcelOutcome> {
  if (!ORDER_REF_PATTERN.test(ref)) return Promise.resolve({ ok: false, form: "gone" });
  return send(`/api/v1/seller/orders/${encodeURIComponent(ref)}/ready`, { method: "POST" }, fetcher);
}

/**
 * « 6 •• •• •• 34 » (board Vendeur-commande): the buyer's number as the counter shows it, its first
 * digit and last two only; the `tel:` link dials it in full. A number that is not Cameroonian
 * (`+237` then 9 digits) keeps its last two digits only.
 */
export function maskedPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const national = digits.startsWith("237") && digits.length === 12 ? digits.slice(3) : null;
  if (national) return `${national[0]} •• •• •• ${national.slice(7)}`;
  return `•• ${digits.slice(-2)}`;
}

export type ParcelStepKey = "paid" | "accepted" | "prepare" | "handover";
export type ParcelStep = { key: ParcelStepKey; state: "done" | "now" | "next"; at: string | null };

/**
 * The four steps of the board's progress bar: « Payée », « Acceptée », « À préparer », « Remise ·
 * code » (epic 09, always « ensuite » here). Done with their moment, the current one « maintenant ».
 */
export function parcelSteps(parcel: Pick<SellerParcel, "status" | "paidAt" | "acceptedAt" | "readyAt">): ParcelStep[] {
  const accepted = parcel.status === "ACCEPTED" || parcel.status === "READY_FOR_HANDOVER";
  const ready = parcel.status === "READY_FOR_HANDOVER";
  return [
    { key: "paid", state: "done", at: parcel.paidAt },
    { key: "accepted", state: accepted ? "done" : "now", at: accepted ? parcel.acceptedAt : null },
    { key: "prepare", state: ready ? "done" : accepted ? "now" : "next", at: ready ? parcel.readyAt : null },
    { key: "handover", state: ready ? "now" : "next", at: null },
  ];
}
