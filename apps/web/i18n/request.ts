import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

/**
 * The page's language comes from its `[locale]` segment (story 12-01); the API routes of this
 * server have none and read French. English pages read `en.json` alone: it holds every key of
 * `fr.json` (story 12-03, `__tests__/client-messages.test.ts`), so nothing French is laid under it.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const fr = (await import("../messages/fr.json")).default;
  const messages = locale === "en" ? (await import("../messages/en.json")).default : fr;
  return { locale, messages };
});
