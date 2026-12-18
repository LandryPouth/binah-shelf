"use client";

import type { IsbnSuggestions } from "@binah/openapi-client";
import { isbn13Of } from "@binah/shared";
import { useEffect, useState } from "react";
import { fetchWithSession } from "./session-client";

/**
 * « L'ISBN se complète en tapant » (story 15-09), browser side: from 4 characters typed, the
 * catalogue editions whose ISBN starts with them (`GET /v1/seller/editions/isbn-prefix`). Through
 * the site's own origin. Any failure (refused, 429, network) shows nothing and blocks nothing:
 * typing a complete valid ISBN still runs 15-07's lookup.
 */

/** Characters typed before Binah is asked (the API refuses fewer). */
export const ISBN_SUGGEST_MIN = 4;
/** The pause after the last keystroke that sends the question (owner 14/12: 200 ms). */
export const ISBN_SUGGEST_DEBOUNCE_MS = 200;

/** The typed ISBN without its spaces and hyphens, upper-cased (the API cleans it the same way). */
export const isbnDigitsOf = (typed: string) => typed.replace(/[\s-]/g, "").toUpperCase();

/**
 * Whether the typed text is worth asking about: 4 to 13 digits (an X only as an ISBN-10's 10th),
 * and not yet a complete valid ISBN (then 15-07's lookup takes over). A complete ISBN with a wrong
 * check digit is asked: the answer is « Vouliez-vous dire… ».
 */
export function suggestsFor(typed: string): string | null {
  const digits = isbnDigitsOf(typed);
  if (digits.length < ISBN_SUGGEST_MIN || digits.length > 13) return null;
  if (!/^\d+$/.test(digits) && !/^\d{9}X$/.test(digits)) return null;
  return isbn13Of(digits) === null ? digits : null;
}

/** The suggestions for `digits`, or null for any failure (nothing is shown). */
export async function fetchIsbnSuggestions(digits: string, signal?: AbortSignal, send: typeof fetch = fetch): Promise<IsbnSuggestions | null> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions/isbn-prefix?digits=${encodeURIComponent(digits)}`, { credentials: "same-origin", signal }, send);
    if (!res.ok) return null;
    return (await res.json()) as IsbnSuggestions;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

/** An answer and the digits it answers. */
type Answer = { digits: string; value: IsbnSuggestions | null };

/**
 * The suggestions for what is typed, `enabled` while the field is editable and being typed in.
 * Asked 200 ms after the last keystroke; an older question still on its way is aborted, and an
 * answer is shown only for the digits typed now (a slower answer to an older prefix is dropped).
 */
export function useIsbnSuggestions(typed: string, enabled: boolean): IsbnSuggestions | null {
  const digits = enabled ? suggestsFor(typed) : null;
  const [answer, setAnswer] = useState<Answer | null>(null);
  useEffect(() => {
    if (!digits) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchIsbnSuggestions(digits, controller.signal).then(
        // An older question answered after newer digits were typed is never shown.
        (value) => controller.signal.aborted || setAnswer({ digits, value }),
        () => undefined, // aborted: newer digits are on their way
      );
    }, ISBN_SUGGEST_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [digits]);
  return digits && answer?.digits === digits ? answer.value : null;
}

/**
 * The ISBN shown in a suggestion, cut where the typed part is: `[before, typed, after]`. The typed
 * part is the ISBN's start, or what follows 978 for an old ISBN-10's digits; a typo has none.
 */
export function typedPartOf(isbn: string, typed: string): [string, string, string] {
  const digits = isbnDigitsOf(typed);
  if (digits && isbn.startsWith(digits)) return ["", digits, isbn.slice(digits.length)];
  if (digits && isbn.startsWith(`978${digits}`)) return ["978", digits, isbn.slice(3 + digits.length)];
  return ["", "", isbn];
}
