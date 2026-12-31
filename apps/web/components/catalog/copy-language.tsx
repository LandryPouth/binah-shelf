import { languageInSentence } from "@binah/shared";
import { useLocale, useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

/**
 * A chosen copy's language on the row where a reader checks or a seller picks it (story 15-15):
 * « Anglais », with « Langue : » for screen readers. `beforePaying`: an unknown language is said too
 * (« Langue non précisée »); on an order nothing is. No field at all (an older API): nothing.
 */
export function CopyLanguage({ language, beforePaying = false, className }: { language: string | null | undefined; beforePaying?: boolean; className?: string }) {
  const t = useTranslations("copyLanguage");
  const format = useFormat();
  if (language === undefined || (language === null && !beforePaying)) return null;
  return (
    <span data-slot="copy-language" className={className}>
      {language === null ? (
        t("unknown")
      ) : (
        <>
          <span className="sr-only">{t("label")} </span>
          {format.languageName(language)}
        </>
      )}
    </span>
  );
}

/**
 * The languages of the books of a list that shows covers only (the checkout on a phone, story
 * 15-15): « Langues : français, anglais ». Nothing when the answer gives no languages (an older API).
 */
export function CopyLanguagesLine({ languages, className }: { languages: (string | null | undefined)[]; className?: string }) {
  const t = useTranslations("copyLanguage");
  const locale = useLocale();
  if (languages.length === 0 || languages.includes(undefined)) return null;
  const said = [...new Set(languages)].map((code) => (code ? languageInSentence(locale, code) : t("notGiven")));
  return (
    <p data-slot="copy-languages" className={className}>
      {t("summary", { count: said.length, languages: said.join(", ") })}
    </p>
  );
}
