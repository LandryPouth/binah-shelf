import { useLocale, useTranslations } from "next-intl";
import { useTitleLanguage } from "./title-alias";

/** Whether a card says its copies' languages: several, or one that is not the language of the title shown (story 15-12). */
export function saysLanguages(languages: readonly string[] | undefined, titleLanguage: string | null | undefined): languages is readonly string[] {
  // An answer cached before story 15-11 has no `languages`.
  if (!languages?.length) return false;
  return languages.length > 1 || (!!titleLanguage && languages[0] !== titleLanguage);
}

/** « Français, anglais » / “English, French” (story 15-11): the languages of a book's copies, when its title does not say them (`saysLanguages`). */
export function LanguagesLine({ languages, titleLanguage, className }: { languages: readonly string[] | undefined; titleLanguage?: string | null; className?: string }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  const locale = useLocale();
  if (!saysLanguages(languages, titleLanguage)) return null;
  const names = languages.map(language).join(", ");
  return (
    <span data-slot="book-languages" className={className}>
      <span className="sr-only">{t("languagesLabel")} </span>
      {names.charAt(0).toLocaleUpperCase(locale) + names.slice(1)}
    </span>
  );
}
