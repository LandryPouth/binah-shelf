"use client";

import type { Rayon } from "@binah/openapi-client";
import { REFERENCE_RULES, SEARCH_FILTERS } from "@binah/shared";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import type { ProposalErrors, ProposalField, ProposalValues } from "@/lib/edition-proposals";
import { chipClass } from "./copy-fields";

const LANGUAGES = ["fr", "en"] as const;
const FORMATS = ["BROCHE", "POCHE", "RELIE"] as const;

/**
 * The fields of a book reference (story 04-04, board Vendeur-ajout section 01), with their rules
 * said in place: for a new book (`withWork`) its title, author, language and rayon, then the ISBN;
 * the rest (publisher, year, pages, format, summary) opens on tap unless `allOpen`. The seller's
 * « Créer la fiche du livre » and the desk's « Corriger la fiche » (story 04-05) both draw them.
 */
export function ReferenceFields({
  id,
  withWork,
  values,
  errors,
  attempt,
  onChange,
  allOpen = false,
}: {
  id: string;
  withWork: boolean;
  values: ProposalValues;
  errors: ProposalErrors;
  attempt: number;
  onChange: (patch: Partial<ProposalValues>) => void;
  /** Every field shown, no « Plus de détails » (the desk's correction). */
  allOpen?: boolean;
}) {
  const t = useTranslations("editionProposal");
  const tFilters = useTranslations("search.filters");
  const tBook = useTranslations("book");
  const [more, setMore] = useState(false);
  const errorId = (field: ProposalField) => `${id}-${field}-error`;
  const errorLine = (field: ProposalField) =>
    errors[field] ? (
      <p key={attempt} id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {t(`errors.${errors[field]}`)}
      </p>
    ) : null;
  // An error in a detail opens the details.
  const showMore = allOpen || more || Boolean(errors.publisher || errors.year || errors.pages || errors.summary);

  const chips = <T extends string>(field: ProposalField, legend: string, options: readonly T[], value: T | null, label: (option: T) => string, set: (option: T) => void) => (
    <fieldset aria-describedby={errors[field] ? errorId(field) : undefined} className="min-w-0">
      <legend id={`${id}-${field}-legend`} className="mb-2 text-[13px] text-ink-2">
        {legend}
      </legend>
      <ToggleGroup
        type="single"
        value={value ?? ""}
        onValueChange={(option) => option && set(option as T)}
        spacing={2}
        aria-labelledby={`${id}-${field}-legend`}
        aria-invalid={errors[field] ? true : undefined}
        className="flex-wrap"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option} value={option} variant="outline" className={chipClass}>
            {label(option)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {errorLine(field)}
    </fieldset>
  );

  return (
    <div className="mt-5 flex flex-col gap-5">
      {withWork ? (
        <>
          <div className="grid gap-5 wide:grid-cols-2 wide:gap-3.5">
            <TextField
              id={`${id}-title`}
              label={t("fields.title")}
              value={values.title}
              onChange={(event) => onChange({ title: event.target.value })}
              maxLength={REFERENCE_RULES.titleMax * 2}
              aria-required
              invalid={Boolean(errors.title)}
              describedBy={errorId("title")}
              autoComplete="off"
            >
              {errorLine("title")}
            </TextField>
            <TextField
              id={`${id}-author`}
              label={t("fields.author")}
              value={values.author}
              onChange={(event) => onChange({ author: event.target.value })}
              maxLength={REFERENCE_RULES.authorMax * 2}
              aria-required
              invalid={Boolean(errors.author)}
              describedBy={errorId("author")}
              autoComplete="off"
            >
              {errorLine("author")}
            </TextField>
          </div>
          {chips("language", t("fields.language"), LANGUAGES, values.language, (language) => t(`fields.languages.${language}`), (language) => onChange({ language }))}
          {chips("rayon", t("fields.rayon"), SEARCH_FILTERS.rayons as readonly Rayon[], values.rayon, (rayon) => tFilters(`rayonNames.${rayon}`), (rayon) => onChange({ rayon }))}
        </>
      ) : null}

      <TextField
        id={`${id}-isbn`}
        label={t("fields.isbn")}
        inputMode="numeric"
        placeholder="978-2-…"
        value={values.isbn}
        onChange={(event) => onChange({ isbn: event.target.value })}
        maxLength={REFERENCE_RULES.isbnTypedMax}
        invalid={Boolean(errors.isbn)}
        describedBy={errorId("isbn")}
        autoComplete="off"
        className="font-mono"
      >
        {errors.isbn ? errorLine("isbn") : <p className="mt-1.5 text-[12.5px] text-muted">{t("fields.isbnHint")}</p>}
      </TextField>

      <div>
        {allOpen ? null : (
          <button
            type="button"
            aria-expanded={showMore}
            aria-controls={`${id}-details`}
            onClick={() => setMore(!showMore)}
            className={cn("min-h-11 rounded-sm text-left text-[13.5px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}
          >
            {showMore ? t("fields.less") : t("fields.more")}
          </button>
        )}
        <div id={`${id}-details`} hidden={!showMore} className={cn("flex flex-col gap-5", !allOpen && "mt-3")}>
          <TextField
            id={`${id}-publisher`}
            label={t("fields.publisher")}
            value={values.publisher}
            onChange={(event) => onChange({ publisher: event.target.value })}
            maxLength={REFERENCE_RULES.publisherMax * 2}
            invalid={Boolean(errors.publisher)}
            describedBy={errorId("publisher")}
            autoComplete="off"
          >
            {errorLine("publisher")}
          </TextField>
          <div className="grid grid-cols-2 gap-3.5">
            <TextField
              id={`${id}-year`}
              label={t("fields.year")}
              inputMode="numeric"
              value={values.year}
              onChange={(event) => onChange({ year: event.target.value })}
              maxLength={6}
              invalid={Boolean(errors.year)}
              describedBy={errorId("year")}
              autoComplete="off"
              className="font-mono"
            >
              {errorLine("year")}
            </TextField>
            <TextField
              id={`${id}-pages`}
              label={t("fields.pages")}
              inputMode="numeric"
              value={values.pages}
              onChange={(event) => onChange({ pages: event.target.value })}
              maxLength={6}
              invalid={Boolean(errors.pages)}
              describedBy={errorId("pages")}
              autoComplete="off"
              className="font-mono"
            >
              {errorLine("pages")}
            </TextField>
          </div>
          {chips("format", t("fields.format"), FORMATS, values.format, (format) => tBook(`formats.${format}`), (format) => onChange({ format }))}
          {withWork ? (
            <div>
              <Label htmlFor={`${id}-summary`} className="mb-2 text-[13px] text-ink-2">
                {t("fields.summary")}
              </Label>
              <Textarea
                id={`${id}-summary`}
                value={values.summary}
                onChange={(event) => onChange({ summary: event.target.value })}
                maxLength={REFERENCE_RULES.summaryMax * 2}
                aria-invalid={errors.summary ? true : undefined}
                aria-describedby={errors.summary ? errorId("summary") : undefined}
                className={cn(fieldClass, "h-auto min-h-24 py-2.5")}
              />
              {errorLine("summary")}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
