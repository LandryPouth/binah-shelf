import { useLocale, useTranslations } from "next-intl";
import { useTitleLanguage } from "./title-alias";

/** « Français, anglais » / “English, French” (story 15-11): the languages of a book in several; one or none: nothing. */
export function LanguagesLine({ languages, className }: { languages: readonly string[] | undefined; className?: string }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  const locale = useLocale();
  // An answer cached before the story has no `languages`.
  if (!languages || languages.length < 2) return null;
  const names = languages.map(language).join(", ");
  return (
    <span data-slot="book-languages" className={className}>
      <span className="sr-only">{t("languagesLabel")} </span>
      {names.charAt(0).toLocaleUpperCase(locale) + names.slice(1)}
    </span>
  );
}
