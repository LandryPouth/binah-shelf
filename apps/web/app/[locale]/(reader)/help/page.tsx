import type { Metadata } from "next";
import { HelpPage } from "@/components/help/help-page";
import { routes } from "@/lib/navigation";
import { getShopRateBps } from "@/lib/pricing-server";
import { pageAlternates } from "@/lib/seo";
import { getSessionUser } from "@/lib/session";
import { readSupportContact } from "@/lib/support-contact";

/** Canonical and hreflang alternates (story 12-03); the title is the layout's. */
export function generateMetadata(): Promise<Metadata> {
  return pageAlternates(routes.help);
}

/**
 * `/help` (story 10-01): public. The contacts come from the server's env; the session only says
 * whether « Envoyer » sends the idea or opens the sign-in modal first.
 */
export default async function Help() {
  const [user, shopRateBps] = await Promise.all([getSessionUser(), getShopRateBps()]);
  return <HelpPage contact={readSupportContact()} signedIn={user !== null} shopRateBps={shopRateBps} />;
}
