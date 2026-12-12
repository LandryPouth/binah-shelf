/**
 * What a translated field says (story 12-04): the text to show (`value`), the shop's own words
 * (`original`, always kept), the language they were written in when known, the language of
 * `value`, and why `value` is what it is.
 */
export type TranslationStatus =
  /** Not translated, and nothing to say about it (the default of a field never asked for). */
  | "original"
  /** Translated just now by the provider. */
  | "translated"
  /** Translated earlier: read from the memory, the provider not called. */
  | "cached"
  /** Already in the reader's language: shown as written, the provider not called. */
  | "same-language"
  /** No provider configured (no key): shown as written. */
  | "not-configured"
  /** Translation switched off by the owner (story 12-05): shown as written. */
  | "disabled"
  /** The provider failed or ran out of time: shown as written. */
  | "failed"
  /** Nothing to translate (empty, digits or emoji only), or a field or language the policy leaves out. */
  | "skipped";

export type Localized = {
  /** What to show: the translation when `status` is `translated` or `cached`, else `original`. */
  value: string;
  /** The shop's own words, unchanged: what an edit form shows. */
  original: string;
  /** The language `original` is in (declared, or detected by the provider); null: unknown. */
  sourceLang: string | null;
  /** The language of `value` (its `lang` attribute); null: unknown. */
  lang: string | null;
  status: TranslationStatus;
};

/** One text to localise: `sourceLang` null when the writer's language is unknown (the provider detects it). */
export type LocalizeEntry = {
  text: string;
  sourceLang: string | null;
  field?: string;
  /** Whose text it is, for the budgets and the register (story 12-05): `store:<id>` for a shop's copy. */
  author?: string;
};

/** The statuses whose `value` is a translation (the label and the toggle show only for them). */
export const TRANSLATED_STATUSES: readonly TranslationStatus[] = ["translated", "cached"];

/** Whether `field` shows a translation (its label and « Voir l'original »). */
export function isTranslated(field: Pick<Localized, "status">): boolean {
  return TRANSLATED_STATUSES.includes(field.status);
}
