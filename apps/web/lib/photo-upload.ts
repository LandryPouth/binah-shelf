import type { PhotoUpload, PhotoUploadTicket } from "@binah/openapi-client";
import { PHOTO_RULES } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * A copy's photos (story 04-03), from the seller's browser: the API signs an upload, the file
 * goes straight to Cloudinary (never through our API, on a slow link), then the API checks
 * Cloudinary's signed answer and its own report. The checks below only spare a useless send:
 * the API decides size and format from Cloudinary.
 */

/** Keys of `listingPhotos.errors` in fr.json. */
export type PhotoError = "type" | "large" | "unavailable" | "tooMany" | "failed" | "notApproved" | "terms";

/** What the file picker offers: the accepted types, HEIC by its extension too (a phone may give it no type). */
export const PHOTO_ACCEPT = [...PHOTO_RULES.mimeTypes, ".heic"].join(",");

/** A file the API would refuse anyway, said before sending: not JPEG, PNG, WebP or HEIC, or over 10 MB. */
export function checkPhotoFile(file: Pick<File, "name" | "size" | "type">): PhotoError | null {
  const type = file.type.toLowerCase();
  const heicByName = type === "" && /\.heic$/i.test(file.name);
  if (!heicByName && !(PHOTO_RULES.mimeTypes as readonly string[]).includes(type)) return "type";
  if (file.size > PHOTO_RULES.maxBytes) return "large";
  return null;
}

export type UploadOutcome = { ok: true; photo: PhotoUpload } | { ok: false; signedOut?: true; error: PhotoError };

/** The API's refusals, as the photo's line says them. */
function refusal(status: number, code: string | undefined): UploadOutcome {
  if (status === 401) return { ok: false, signedOut: true, error: "failed" };
  // Story 13-03: the acceptance step declined; any other 403 is a shop not approved.
  if (status === 403) return { ok: false, error: code === "TERMS_NOT_ACCEPTED" ? "terms" : "notApproved" };
  if (status === 429) return { ok: false, error: "tooMany" };
  if (code === "IMAGES_NOT_CONFIGURED") return { ok: false, error: "unavailable" };
  if (code === "PHOTO_TOO_LARGE") return { ok: false, error: "large" };
  if (code === "PHOTO_FORMAT_REFUSED") return { ok: false, error: "type" };
  return { ok: false, error: "failed" };
}

const errorCode = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;

/** Cloudinary's answer to the upload: only its signed part goes back to the API. */
type CloudinaryAnswer = { version: number; signature: string };

/**
 * Posts `file` to Cloudinary with the signed ticket, reporting progress (0–1). XHR, not fetch:
 * fetch has no upload progress, and a seller on 3G needs to see it moving.
 */
export function sendToCloudinary(
  ticket: PhotoUploadTicket,
  file: Blob,
  onProgress: (fraction: number) => void,
  xhr: XMLHttpRequest = new XMLHttpRequest(),
): Promise<CloudinaryAnswer | null> {
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", ticket.apiKey);
  form.append("timestamp", String(ticket.timestamp));
  form.append("upload_preset", ticket.uploadPreset);
  form.append("asset_folder", ticket.assetFolder);
  form.append("public_id", ticket.publicId);
  form.append("signature", ticket.signature);
  return new Promise((resolve) => {
    xhr.open("POST", ticket.uploadUrl);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onerror = () => resolve(null);
    xhr.onabort = () => resolve(null);
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return resolve(null);
      try {
        const body = JSON.parse(xhr.responseText) as { version?: unknown; signature?: unknown };
        resolve(typeof body.version === "number" && typeof body.signature === "string" ? { version: body.version, signature: body.signature } : null);
      } catch {
        resolve(null);
      }
    };
    xhr.send(form);
  });
}

/** Where a copy's photos go (a shop's), and a request's cover (a reader's, story 11-04). */
export const SHOP_PHOTOS = "/api/v1/seller/photo-uploads";
export const REQUEST_COVERS = "/api/v1/request-photos";

/**
 * One photo, end to end: a signed ticket from the API, the file to Cloudinary, then the API's
 * confirmation. The answer is a ready photo (its id goes with the listing, or the request) or why not.
 */
export async function uploadPhoto(
  file: File,
  onProgress: (fraction: number) => void,
  send: typeof fetch = fetch,
  toCloudinary: typeof sendToCloudinary = sendToCloudinary,
  base: string = SHOP_PHOTOS,
): Promise<UploadOutcome> {
  const early = checkPhotoFile(file);
  if (early) return { ok: false, error: early };
  try {
    const asked = await fetchWithSession(base, { method: "POST", credentials: "same-origin" }, send);
    if (!asked.ok) return refusal(asked.status, await errorCode(asked));
    const ticket = (await asked.json()) as PhotoUploadTicket;
    const answer = await toCloudinary(ticket, file, onProgress);
    if (!answer) return { ok: false, error: "failed" };
    const confirmed = await fetchWithSession(
      `${base}/${encodeURIComponent(ticket.id)}/confirm`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(answer) },
      send,
    );
    if (!confirmed.ok) return refusal(confirmed.status, await errorCode(confirmed));
    return { ok: true, photo: (await confirmed.json()) as PhotoUpload };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** « Retirer »: the API destroys the photo (best effort: the daily cleanup takes what is left). */
export async function discardPhoto(id: string, send: typeof fetch = fetch, base: string = SHOP_PHOTOS): Promise<void> {
  await fetchWithSession(`${base}/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" }, send).catch(() => undefined);
}
