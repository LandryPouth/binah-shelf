import type { components } from "@binah/openapi-client";
import { fetchWithSession } from "./session-client";

/**
 * « Ce qu'on vous envoie » (story 11-03): the reader's WhatsApp consent and switches. Read on the
 * server with the visitor's cookies, changed from the browser through the site's own origin; the
 * API keys everything on the session, never on an id sent from here.
 */
export type MyNotifications = components["schemas"]["MyNotificationsDto"];
export type NotificationPreferenceKind = components["schemas"]["NotificationPreferenceKind"];

/** The answer of a change: the section as it now stands, or why not. */
export type NotificationsOutcome =
  | { ok: true; notifications: MyNotifications }
  | { ok: false; error: "signedOut" | "notVerified" | "changed" | "failed" };

/** The consent holds for the reader's current number: messages may go. */
export const consentHolds = (n: MyNotifications) => n.consent?.current === true;

/** How many of the four kinds would be sent now: none without a yes for the current number, or after « STOP ». */
export const activeCount = (n: MyNotifications) => (consentHolds(n) && !n.optedOut ? n.kinds.filter((k) => k.enabled).length : 0);

async function errorCode(res: Response): Promise<string | undefined> {
  try {
    return ((await res.json()) as { error?: { code?: string } }).error?.code;
  } catch {
    return undefined;
  }
}

async function call(path: string, method: string, body: unknown, fetcher: typeof fetch): Promise<NotificationsOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(
      path,
      {
        method,
        credentials: "same-origin",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      fetcher,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 409) return { ok: false, error: (await errorCode(res)) === "PHONE_CHANGED" ? "changed" : "notVerified" };
  if (!res.ok) return { ok: false, error: "failed" };
  // DELETE answers 204: read the section again.
  if (res.status === 204) return call("/api/v1/me/notifications", "GET", undefined, fetcher);
  return { ok: true, notifications: (await res.json()) as MyNotifications };
}

/** The section again, from the browser (after a number was verified in it). */
export function fetchMyNotifications(fetcher: typeof fetch = fetch) {
  return call("/api/v1/me/notifications", "GET", undefined, fetcher);
}

/** One switch on or off: `PUT /api/v1/me/notifications`. */
export function setNotificationKind(kind: NotificationPreferenceKind, enabled: boolean, fetcher: typeof fetch = fetch) {
  return call("/api/v1/me/notifications", "PUT", { kind, enabled }, fetcher);
}

/** « Recevoir sur WhatsApp »: the yes for the number verified within 30 days; the four kinds on. */
export function consentToNotifications(verifiedAt: string, fetcher: typeof fetch = fetch) {
  // The number the page showed: another one verified since (another tab) is a 409 PHONE_CHANGED.
  return call("/api/v1/me/notifications/consent", "POST", { verifiedAt }, fetcher);
}

/** « Ne plus rien recevoir »: the yes withdrawn. */
export function withdrawNotifications(fetcher: typeof fetch = fetch) {
  return call("/api/v1/me/notifications/consent", "DELETE", undefined, fetcher);
}
