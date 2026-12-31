import { isLocale, type Locale, LOCALE_COOKIE, localeOfPath, withLocale } from "./locale";
import { fetchWithSession } from "./session-client";

/**
 * The browser's side of the reader's language (story 12-01): the cookie the proxy reads, the
 * account's `PATCH`, and what this browser remembers between page loads (never sent anywhere).
 */

/** The account this browser last lined its language up with, after a sign-in. */
const SYNCED_KEY = "binah:locale-synced";
/**
 * A language chosen whose `PATCH` has not gone through yet, with the account it was chosen for
 * and when (`{ userId, locale, at }`): sent again at that account's next page load, never for
 * another one, and dropped after `PENDING_MAX_AGE_MS` so an old failure never overwrites a newer
 * choice made on another device (review 12-01 round 2).
 */
const PENDING_KEY = "binah:locale-pending";
const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * One year, as next-intl's own cookie (`i18n/routing.ts`); nothing personal in it. `Secure`
 * whenever the page is served over https.
 */
export function setLocaleCookie(locale: Locale): void {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${secure}`;
}

/**
 * Without localStorage (private mode, storage refused), the memory lives for this visit only:
 * later pages of the visit still leave the URL alone, and the retry lasts until a full reload.
 */
const visitMemory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return visitMemory.get(key) ?? null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    if (value === null) visitMemory.delete(key);
    else visitMemory.set(key, value);
  }
}

function readPending(): { userId: string; locale: Locale } | null {
  let value: unknown;
  try {
    value = JSON.parse(read(PENDING_KEY) ?? "null");
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { userId, locale, at } = value as { userId?: unknown; locale?: unknown; at?: unknown };
  if (typeof userId !== "string" || !isLocale(locale)) return null;
  if (typeof at !== "number" || Date.now() - at > PENDING_MAX_AGE_MS) {
    write(PENDING_KEY, null);
    return null;
  }
  return { userId, locale };
}

export const localeMemory = {
  syncedUser: () => read(SYNCED_KEY),
  markSynced: (userId: string) => write(SYNCED_KEY, userId),
  /**
   * At sign-out and account deletion: the next sign-in on this browser lines the language up with
   * its account again, and a choice still pending is dropped with the account that made it.
   */
  forget: () => {
    write(SYNCED_KEY, null);
    write(PENDING_KEY, null);
  },
  /** The choice still pending for this account, if any: never another account's. */
  pending: (userId: string): Locale | null => {
    const pending = readPending();
    return pending && pending.userId === userId ? pending.locale : null;
  },
  /**
   * Records a choice for the account this browser is lined up with (`null` drops it). With no
   * account known yet there is no one to send it for: nothing is kept.
   */
  setPending: (locale: Locale | null) => {
    const userId = read(SYNCED_KEY);
    write(PENDING_KEY, locale === null || userId === null ? null : JSON.stringify({ userId, locale, at: Date.now() }));
  },
  /** Drops the pending choice once it is saved, unless a newer one was made meanwhile. */
  settle: (locale: Locale) => {
    if (readPending()?.locale === locale) write(PENDING_KEY, null);
  },
};

/**
 * Saves the account's language (`PATCH /v1/me`). `true` once saved; a failure is logged and
 * left pending for this account, so its next page load sends it again. A newer choice made
 * meanwhile stays pending.
 */
export async function saveLocale(locale: Locale, send: typeof fetch = fetch): Promise<boolean> {
  localeMemory.setPending(locale);
  try {
    const res = await fetchWithSession(
      "/api/v1/me",
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locale }),
      },
      send,
      // Sent behind the reader's back: the acceptance step waits for something they do.
      { background: true },
    );
    if (!res.ok) throw new Error(`PATCH /v1/me answered ${res.status}`);
    localeMemory.settle(locale);
    return true;
  } catch (error) {
    console.warn("The language could not be saved on the account; it will be sent again.", error);
    return false;
  }
}

export type LocaleSyncPlan = {
  /** Send this language to the account. */
  save?: Locale;
  /** Set the language cookie to this. */
  cookie?: Locale;
  /** Show the same page in this language, once. */
  goTo?: Locale;
  /** Remember that this browser lined up with this account. */
  markSynced: boolean;
};

/**
 * What a page load of a signed-in reader does with the language (story 12-01, R3).
 * - A choice still pending is sent again first.
 * - The first page after a sign-in in this browser follows the account: the cookie takes the
 *   account's language and the page turns into it, once. An account with no language yet gets
 *   the page's.
 * - Later pages leave the URL alone (a shared `/fr` link stays French); an account with no
 *   language still gets the page's.
 */
export function planLocaleSync({
  userId,
  accountLocale,
  pageLocale,
  syncedUserId,
  pendingLocale,
}: {
  userId: string;
  accountLocale: Locale | null;
  pageLocale: Locale;
  syncedUserId: string | null;
  pendingLocale: Locale | null;
}): LocaleSyncPlan {
  const fresh = syncedUserId !== userId;
  if (pendingLocale && pendingLocale !== accountLocale) return { save: pendingLocale, markSynced: fresh };
  if (accountLocale === null) return { save: pageLocale, cookie: fresh ? pageLocale : undefined, markSynced: fresh };
  if (!fresh) return { markSynced: false };
  return { cookie: accountLocale, goTo: accountLocale !== pageLocale ? accountLocale : undefined, markSynced: true };
}

/**
 * The same page in `locale`, its `next` too (`/fr/search?modal=login&next=%2Ffr%2Fcart` →
 * `/en/search?modal=login&next=%2Fen%2Fcart`): the sign-in modal sends the reader on to `next`
 * afterwards, which would otherwise take them back to the old language (review 12-01 round 2).
 * Only a `next` that already carries a language prefix is rewritten.
 */
export function pageInLocale(href: string, locale: Locale): string {
  const target = withLocale(href, locale);
  const queryAt = target.indexOf("?");
  if (queryAt === -1) return target;
  const hashAt = target.indexOf("#", queryAt);
  const query = target.slice(queryAt + 1, hashAt === -1 ? undefined : hashAt);
  const params = new URLSearchParams(query);
  const next = params.get("next");
  if (!next || !localeOfPath(next)) return target;
  params.set("next", withLocale(next, locale));
  return `${target.slice(0, queryAt)}?${params.toString()}${hashAt === -1 ? "" : target.slice(hashAt)}`;
}
