import { type IntlError, IntlErrorCode } from "next-intl";

/**
 * What a page does with a message it cannot find or format (story 12-07). The CI's parity and ICU
 * tests keep this from happening; these say it if it still does, without breaking the page.
 *
 * - `onMessageError` logs every error, a missing key named, in production too (next-intl's default
 *   throws in development and is silent about what was asked).
 * - `messageFallback` shows the key itself in development, so a missing message is seen on the
 *   page; in production a reader never sees a key nor raw ICU: the French message when the key is
 *   missing and that message is plain text (no `{argument}`, no `<tag>`), else nothing. A formatting
 *   error (a value not given) shows nothing either: its French template would be raw ICU.
 */
export function onMessageError(error: IntlError): void {
  const what = error.code === IntlErrorCode.MISSING_MESSAGE ? "missing message" : `message error ${error.code}`;
  console.error(`[i18n] ${what}: ${error.originalMessage ?? error.message}`);
}

type Fallback = { key: string; namespace?: string; error: IntlError };

export function fallbackFor(env: string | undefined, french: (path: string) => string | undefined) {
  return ({ key, namespace, error }: Fallback): string => {
    const path = namespace ? `${namespace}.${key}` : key;
    if (env !== "production") return path;
    if (error.code !== IntlErrorCode.MISSING_MESSAGE) return "";
    const message = french(path);
    return message && !/[{<]/.test(message) ? message : "";
  };
}
