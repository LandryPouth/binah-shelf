import { type Locale, LOCALE_COOKIE } from "./locale";
import { fetchWithSession } from "./session-client";

/**
 * The browser's side of the reader's language (story 12-01): the cookie the proxy reads, the
 * account's `PATCH`, and what this browser remembers between page loads (never sent anywhere).
 */

/** The account this browser last lined its language up with, after a sign-in. */
const SYNCED_KEY = "binah:locale-synced";
/** A language chosen whose `PATCH` has not gone through yet: sent again at the next page load. */
const PENDING_KEY = "binah:locale-pending";

/** One year, as next-intl's own cookie (`i18n/routing.ts`); nothing personal in it. */
export function setLocaleCookie(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private mode without storage: the language still applies, only the retry is lost.
  }
}

export const localeMemory = {
  syncedUser: () => read(SYNCED_KEY),
  markSynced: (userId: string) => write(SYNCED_KEY, userId),
  /** At sign-out: the next sign-in on this browser lines the language up with its account again. */
  forget: () => write(SYNCED_KEY, null),
  pending: () => read(PENDING_KEY),
  setPending: (locale: Locale | null) => write(PENDING_KEY, locale),
};

/**
 * Saves the account's language (`PATCH /v1/me`). `true` once saved; a failure is logged and
 * left pending, so the next page load sends it again. A newer choice made meanwhile stays pending.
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
    );
    if (!res.ok) throw new Error(`PATCH /v1/me answered ${res.status}`);
    if (localeMemory.pending() === locale) localeMemory.setPending(null);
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
