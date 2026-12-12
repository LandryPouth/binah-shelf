import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { messagesFor } from "@/lib/client-messages";
import { fallbackFor, onMessageError } from "./missing-message";
import { routing } from "./routing";

/**
 * The page's language comes from its `[locale]` segment (story 12-01); the API routes of this
 * server have none and read French. English pages lay French under the namespaces still pending
 * translation (`PENDING_EN_NAMESPACES`), never under the others. A missing or broken message is
 * logged, its key shown in development only (story 12-07, `missing-message.ts`).
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const fr = (await import("../messages/fr.json")).default;
  const messages = locale === "en" ? messagesFor(locale, fr, (await import("../messages/en.json")).default) : fr;
  const getMessageFallback = fallbackFor(process.env.NODE_ENV, (path) => {
    const message = path.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), fr);
    return typeof message === "string" ? message : undefined;
  });
  return { locale, messages, onError: onMessageError, getMessageFallback };
});
