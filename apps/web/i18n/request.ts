import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { messagesFor } from "@/lib/client-messages";
import { routing } from "./routing";

/**
 * The page's language comes from its `[locale]` segment (story 12-01); the API routes of this
 * server have none and read French. English pages lay French under the namespaces still pending
 * translation (`PENDING_EN_NAMESPACES`), never under the others.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const fr = (await import("../messages/fr.json")).default;
  const messages = locale === "en" ? messagesFor(locale, fr, (await import("../messages/en.json")).default) : fr;
  return { locale, messages };
});
