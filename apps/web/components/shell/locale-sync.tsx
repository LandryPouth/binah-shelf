"use client";

import { useRouter } from "@/i18n/navigation";
import { useEffect } from "react";
import { type Locale } from "@/lib/locale";
import { localeMemory, pageInLocale, planLocaleSync, saveLocale, setLocaleCookie } from "@/lib/locale-client";

/**
 * Lines the page's language up with the signed-in account's, once per page load (story 12-01):
 * the first page after a sign-in turns into the account's language, an account without one gets
 * the page's, and a choice whose save failed is sent again. Renders nothing.
 */
export function LocaleSync({ userId, accountLocale, pageLocale }: { userId: string; accountLocale: Locale | null; pageLocale: Locale }) {
  const router = useRouter();
  useEffect(() => {
    // Only this account's own pending choice: another account's is never sent for this one.
    const pendingLocale = localeMemory.pending(userId);
    if (pendingLocale && pendingLocale === accountLocale) localeMemory.settle(pendingLocale);
    const plan = planLocaleSync({ userId, accountLocale, pageLocale, syncedUserId: localeMemory.syncedUser(), pendingLocale });
    if (plan.cookie) setLocaleCookie(plan.cookie);
    if (plan.markSynced) localeMemory.markSynced(userId);
    if (plan.save) void saveLocale(plan.save);
    if (plan.goTo) router.replace(pageInLocale(window.location.pathname + window.location.search, plan.goTo));
  }, [userId, accountLocale, pageLocale, router]);
  return null;
}
