import type { MatchedAlias } from "@binah/openapi-client";
import { useLocale, useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

/**
 * A book's other titles (story 15-03), in the reader's words: the language named from the
 * messages (« anglais » / « English »), any other code by `Intl`'s own names. The book keeps
 * its own title everywhere; these lines only say under which title it was published elsewhere.
 */
export function useTitleLanguage() {
  const t = useTranslations("titleAlias");
  const format = useFormat();
  const locale = useLocale();
  // French names a language in lower case inside a sentence (« Paru en allemand »); English keeps its capital.
  const inSentence = (name: string) => (locale === "fr" ? name.toLocaleLowerCase("fr") : name);
  return (code: string) => (t.has(`languages.${code}`) ? t(`languages.${code}`) : inSentence(format.languageName(code)));
}

/** « Paru en anglais sous le titre *Houseboy* » / « Published in French as *Une vie de boy* ». */
export function PublishedAs({ alias, className }: { alias: MatchedAlias; className?: string }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  return (
    <p data-slot="published-as" className={className}>
      {t.rich("publishedAs", { language: language(alias.language), title: alias.title, i: (chunks) => <i>{chunks}</i> })}
    </p>
  );
}

/** The live search's short line: « *Houseboy* (anglais) ». */
export function MatchedShort({ alias, className }: { alias: MatchedAlias; className?: string }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  return (
    <span data-slot="matched-alias" className={className}>
      {t.rich("matchedShort", { language: language(alias.language), title: alias.title, i: (chunks) => <i>{chunks}</i> })}
    </span>
  );
}
