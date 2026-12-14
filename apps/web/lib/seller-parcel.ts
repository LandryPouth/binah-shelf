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

export type HandoverFailure = ParcelFailure | "notReady" | "alreadyHandedOver" | "rateLimited";
export type HandoverOutcome =
  | { ok: true; parcel: SellerParcel }
  | { ok: false; triesLeft: number }
  | { ok: false; lockedUntil: string }
  | { ok: false; blocked: true }
  | { ok: false; signedOut?: true; form?: HandoverFailure };

const HANDOVER_CODE = /^[0-9]{4}$/;

type ApiError = { error?: { code?: string; details?: { triesLeft?: unknown; until?: unknown } } };

/**
 * « Valider la remise » (story 09-01): `POST /api/v1/seller/orders/{ref}/handover` with the 4
 * digits the reader gives. A wrong code answers the tries left; past five wrong codes in 15 min
 * the lock's end; the third lock of one code blocks it until the reader asks a new one (423
 * `HANDOVER_CODE_BLOCKED`, story 09-03). A code that is not 4 digits is never sent.
 */
export async function handOver(ref: string, code: string, fetcher: typeof fetch = fetch): Promise<HandoverOutcome> {
  if (!ORDER_REF_PATTERN.test(ref)) return { ok: false, form: "gone" };
  if (!HANDOVER_CODE.test(code)) return { ok: false, form: "failed" };
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/seller/orders/${encodeURIComponent(ref)}/handover`,
      { credentials: "same-origin", method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) },
      fetcher,
    );
  } catch {
    return { ok: false, form: "failed" };
  }
  if (res.ok) return { ok: true, parcel: (await res.json()) as SellerParcel };
  if (res.status === 401) return { ok: false, signedOut: true };
  const error = ((await res.json().catch(() => null)) as ApiError | null)?.error;
  const details = error?.details;
  if (error?.code === "HANDOVER_CODE_WRONG" && typeof details?.triesLeft === "number") return { ok: false, triesLeft: details.triesLeft };
  if (error?.code === "HANDOVER_CODE_LOCKED" && typeof details?.until === "string") return { ok: false, lockedUntil: details.until };
  if (error?.code === "HANDOVER_CODE_BLOCKED") return { ok: false, blocked: true };
  if (res.status === 429) return { ok: false, form: "rateLimited" };
  if (error?.code === "ORDER_ALREADY_HANDED_OVER") return { ok: false, form: "alreadyHandedOver" };
  if (error?.code === "ORDER_NOT_READY") return { ok: false, form: "notReady" };
  if (res.status === 403 || res.status === 404) return { ok: false, form: "gone" };
  return { ok: false, form: "failed" };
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
 * code » (story 09-01: done once the reader's code is checked). Done with their moment, the
 * current one « maintenant ».
 */
export function parcelSteps(parcel: Pick<SellerParcel, "status" | "paidAt" | "acceptedAt" | "readyAt" | "handedOverAt">): ParcelStep[] {
  const handedOver = parcel.status === "HANDED_OVER";
  const ready = parcel.status === "READY_FOR_HANDOVER" || handedOver;
  const accepted = parcel.status === "ACCEPTED" || ready;
  return [
    { key: "paid", state: "done", at: parcel.paidAt },
    { key: "accepted", state: accepted ? "done" : "now", at: accepted ? parcel.acceptedAt : null },
    { key: "prepare", state: ready ? "done" : accepted ? "now" : "next", at: ready ? parcel.readyAt : null },
    { key: "handover", state: handedOver ? "done" : ready ? "now" : "next", at: handedOver ? parcel.handedOverAt : null },
  ];
}
