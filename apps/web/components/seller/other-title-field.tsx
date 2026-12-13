"use client";

import type { TitleSuggestion } from "@binah/openapi-client";
import { REFERENCE_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import { useTitleLanguage } from "@/components/catalog/title-alias";
import { ContactWarning, useContactText, useContactWarning } from "@/components/seller/contact-warning";
import type { ContactReason } from "@/lib/plain-text-guard";
import { type OtherTitleError, type OtherTitleValues, otherLanguageChoices, otherLanguageOf, titleSuggestions } from "@/lib/other-title";

/**
 * « Ce livre existe aussi en anglais sous le titre… » (story 15-03), optional, under the book's
 * title in the one form (« Ajouter un livre » and the edit view of « Mes livres »). The language is
 * the other of fr and en; a book in another language, or none given, lets the seller choose. Under
 * it, « Suggestions »: the book's live titles and catalogue books by the same author in that
 * language, one tap fills the field, for the edition the form knows (a suggestion tapped, or the
 * copy's); none for a book Binah does not know yet. A contact detail is said while typing (14-02).
 */
export function OtherTitleField({
  id,
  values,
  bookLanguage,
  editionId,
  error,
  attempt,
  note,
  onChange,
}: {
  id: string;
  values: OtherTitleValues;
  bookLanguage: string | null;
  editionId: string | null;
  error: OtherTitleError | undefined;
  attempt: number;
  /** A line under the hint (« Mes livres »: the withdrawal took the copy's other title). */
  note?: string;
  onChange: (next: OtherTitleValues) => void;
}) {
  const t = useTranslations("listingForm.otherTitle");
  const languageName = useTitleLanguage();
  const contactText = useContactText();
  const contact = useContactWarning(values.title);
  const fixed = otherLanguageOf(bookLanguage);
  const language = fixed ?? values.language;
  const [suggestions, setSuggestions] = useState<{ key: string; items: TitleSuggestion[] }>({ key: "", items: [] });
  const key = editionId && language ? `${editionId}:${language}` : "";
  const shown = suggestions.key === key ? suggestions.items.filter((item) => item.title !== values.title.trim()) : [];

  useEffect(() => {
    if (!editionId || !language) return;
    const controller = new AbortController();
    titleSuggestions(editionId, language, controller.signal).then(
      (items) => setSuggestions({ key: `${editionId}:${language}`, items }),
      () => undefined, // aborted: the book or the language changed
    );
    return () => controller.abort();
  }, [editionId, language]);

  const errorId = `${id}-error`;
  const label = language ? t("label", { language: languageName(language) }) : t("labelAny");
  const errorLine = error ? (
    <p key={attempt} id={errorId} role="alert" className="mt-1.5 text-[13px] text-danger">
      {error.startsWith("contact:") ? contactText(error.slice("contact:".length) as ContactReason) : t(`errors.${error as Exclude<OtherTitleError, `contact:${string}`>}`)}
    </p>
  ) : (
    <ContactWarning id={errorId} reason={contact} />
  );

  return (
    <div data-slot="other-title" className="mt-4">
      {fixed ? null : (
        <div className="mb-3">
          <Label id={`${id}-language-label`} htmlFor={`${id}-language`} className="mb-2 text-[13px] text-ink-2">
            {t("languageLabel")}
          </Label>
          <Select value={values.language ?? undefined} onValueChange={(value) => onChange({ ...values, language: value })}>
            <SelectTrigger id={`${id}-language`} aria-labelledby={`${id}-language-label`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
              <SelectValue placeholder={t("languageLabel")} />
            </SelectTrigger>
            <SelectContent>
              {otherLanguageChoices(bookLanguage).map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {languageName(choice)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <TextField
        id={`${id}-title`}
        label={label}
        labelAside={<span className="text-[12.5px] text-muted">{t("optional")}</span>}
        value={values.title}
        onChange={(event) => onChange({ ...values, title: event.target.value })}
        maxLength={REFERENCE_RULES.titleMax * 2}
        invalid={Boolean(error || contact)}
        describedBy={errorId}
        autoComplete="off"
      >
        {errorLine}
      </TextField>
      <p className="mt-1.5 text-[13px] text-muted">{t("hint")}</p>
      {note ? <p className="mt-1 text-[13px] text-muted">{note}</p> : null}
      {shown.length ? (
        <div className="mt-2.5">
          <p id={`${id}-suggestions`} className="text-[12.5px] font-medium text-ink-2">
            {t("suggestions")}
          </p>
          <ul aria-labelledby={`${id}-suggestions`} className="mt-1.5 flex flex-wrap gap-2">
            {shown.map((item) => (
              <li key={`${item.kind}:${item.title}`}>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-field border-line-strong bg-transparent px-3.5 font-serif text-[15px] text-ink"
                  onClick={() => onChange({ title: item.title, language: item.language })}
                >
                  <i>{item.title}</i>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
