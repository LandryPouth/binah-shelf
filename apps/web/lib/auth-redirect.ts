import { redirect } from "next/navigation";
import { isLocale, withLocale, withoutLocale } from "./locale";
import type { ModalName } from "./overlays";
import { safeNext } from "./safe-next";
import { socialNotice } from "./social";
import { getSessionUser } from "./session";

/**
 * `/login` and `/signup` are not pages: signing in happens in a modal over the site.
 * An old link, or a private page sending a visitor to sign in, lands on the home page
 * with the modal open and `next` kept (and `social`/`social_provider`, the reason a Google or
 * Facebook sign-in came back). Already signed in: straight to `next`. `locale`: the page's
 * language (story 12-01), so `/en/login` opens the modal on `/en`.
 */
export async function toAuthModal(
  modal: ModalName,
  searchParams: Promise<{ next?: string | string[]; social?: string | string[]; social_provider?: string | string[] }>,
  locale?: string,
): Promise<never> {
  const query = await searchParams;
  const next = safeNext(query.next);
  const home = isLocale(locale) ? withLocale("/", locale) : "/";
  if (await getSessionUser()) redirect(next === "/" ? home : next);
  const params = new URLSearchParams({ modal });
  if (withoutLocale(next) !== "/") params.set("next", next);
  // A Google or Facebook sign-in sent back here by the API: the modal says why.
  const notice = socialNotice(query.social, query.social_provider);
  if (notice) {
    params.set("social", notice.failure);
    params.set("social_provider", notice.provider);
  }
  redirect(`${home}?${params.toString()}`);
}
