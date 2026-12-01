import { searchQueryText } from "@binah/shared";

/**
 * The last searches of this browser (story 06-05, the idle search page's « Récentes »):
 * kept in `localStorage`, newest first, at most RECENT_MAX, one entry per query whatever
 * its case. Nothing leaves the browser. Storage can be blocked or full (private mode, a
 * policy): every access is wrapped, reading then gives nothing and writing does nothing.
 */
export const RECENT_SEARCHES_KEY = "binah.recent-searches";
export const RECENT_MAX = 5;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** What is stored, as stored (`""` when nothing is, or storage cannot be read): a stable value to watch. */
export function recentSearchesSnapshot(): string {
  try {
    return storage()?.getItem(RECENT_SEARCHES_KEY) ?? "";
  } catch {
    return "";
  }
}

/** The searches in a stored value, newest first; `null` when it cannot be read. */
export function parseRecentSearches(stored: string): string[] | null {
  try {
    const raw: unknown = JSON.parse(stored || "[]");
    if (!Array.isArray(raw)) return [];
    // Hostile or old content is dropped: only queries the search itself would accept.
    return raw
      .map((entry) => (typeof entry === "string" ? searchQueryText(entry) : null))
      .filter((entry): entry is string => entry !== null)
      .slice(0, RECENT_MAX);
  } catch {
    return null;
  }
}

/** The recent searches, newest first; `null` when storage cannot be read (the page then shows no « Récentes »). */
export function readRecentSearches(): string[] | null {
  if (!storage()) return null;
  return parseRecentSearches(recentSearchesSnapshot());
}

const listeners = new Set<() => void>();

/** Called when this tab or another one changes the recent searches. */
export function subscribeRecentSearches(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function changed(): void {
  for (const listener of listeners) listener();
}

/** Puts `query` first (once), keeping RECENT_MAX. Out-of-bounds queries are not kept. */
export function addRecentSearch(query: string): void {
  const text = searchQueryText(query);
  const store = storage();
  if (text === null || !store) return;
  const key = text.toLocaleLowerCase("fr");
  const next = [text, ...(readRecentSearches() ?? []).filter((entry) => entry.toLocaleLowerCase("fr") !== key)].slice(0, RECENT_MAX);
  try {
    store.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Full or blocked: the search works without its history.
  }
  changed();
}

export function clearRecentSearches(): void {
  try {
    storage()?.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Blocked: nothing was kept anyway.
  }
  changed();
}
