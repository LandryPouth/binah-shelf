"use client";

import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { isLocale, LOCALES, type Locale } from "@/lib/locale";
import { pageInLocale, saveLocale, setLocaleCookie } from "@/lib/locale-client";

/**
 * « Langue » (story 12-01): a two-option radio group, « Français » / « English ». Choosing one
 * shows the same page in that language at once, sets the cookie, and saves it on the account
 * without waiting (`signedIn`); a failed save is sent again at the next page load.
 */
export function LanguageSwitcher({ signedIn = false, className }: { signedIn?: boolean; className?: string }) {
  const t = useTranslations("language");
  const current = useLocale();
  const router = useRouter();
  // Each language in its own words, whatever the page's (never « FR » nor a flag).
  const names: Record<Locale, string> = { fr: t("fr"), en: t("en") };

  function choose(value: string) {
    if (!isLocale(value) || value === current) return;
    const locale: Locale = value;
    setLocaleCookie(locale);
    // The same page in that language, a prefixed `next` of the sign-in modal moved too (review 12-01).
    router.replace(pageInLocale(window.location.pathname + window.location.search, locale));
    if (signedIn) void saveLocale(locale);
  }

  return (
    <ToggleGroup
      type="single"
      role="radiogroup"
      aria-label={t("label")}
      variant="outline"
      size="sm"
      spacing={0}
      value={current}
      onValueChange={choose}
      className={cn("rounded-button", className)}
      data-slot="language-switcher"
    >
      {LOCALES.map((locale) => (
        <ToggleGroupItem key={locale} value={locale} lang={locale} className="min-h-11 px-3.5 desktop:min-h-9">
          {names[locale]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
