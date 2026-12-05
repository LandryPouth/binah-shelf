"use client";

import type { Rayon, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, SEARCH_FILTERS } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import type { ProposalErrors, ProposalField, ProposalValues } from "@/lib/edition-proposals";
import { chipClass } from "./copy-fields";
import { EditionRow, PendingBadge } from "./edition-picker";

const LANGUAGES = ["fr", "en"] as const;
const FORMATS = ["BROCHE", "POCHE", "RELIE"] as const;

/**
 * « Créer la fiche du livre » (story 04-04, board Vendeur-ajout section 01), in place of the
 * search, on both widths (no overlay): for a new book its title, author, language and rayon,
 * then the ISBN; the rest (publisher, year, format, pages, summary) opens on tap. For « Une autre
 * édition de ce livre » only the edition is asked. When the API finds similar references, they
 * are listed here with « C'est celui-ci » each and one « Ce n'est pas celui-ci » (an inline
 * confirmation: the board's own, no AlertOverlay needed). No scan button (Phase 2).
 */
export function EditionProposal({
  id,
  work,
  values,
  errors,
  attempt,
  onChange,
  similar,
  onPick,
  onNotIt,
  onBack,
  busy,
}: {
  id: string;
  /** « Une autre édition » of this approved work; null for a new book. */
  work: SellerEdition | null;
  values: ProposalValues;
  errors: ProposalErrors;
  attempt: number;
  onChange: (patch: Partial<ProposalValues>) => void;
  /** The API's similar references (409 SIMILAR_EXISTS), or null. */
  similar: SellerEdition[] | null;
  onPick: (edition: SellerEdition) => void;
  onNotIt: () => void;
  onBack: () => void;
  busy: boolean;
}) {
  const t = useTranslations("editionProposal");
  const tFilters = useTranslations("search.filters");
  const tBook = useTranslations("book");
  const [more, setMore] = useState(false);
  const similarId = useId();
  const similarHeading = useRef<HTMLHeadingElement>(null);
  // The suggestions answer the button at the bottom of the form: they are brought into view.
  useEffect(() => {
    if (!similar?.length) return;
    similarHeading.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    similarHeading.current?.focus({ preventScroll: true });
  }, [similar]);
  const errorId = (field: ProposalField) => `${id}-${field}-error`;
  const errorLine = (field: ProposalField) =>
    errors[field] ? (
      <p key={attempt} id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {t(`errors.${errors[field]}`)}
      </p>
    ) : null;
  // An error in a detail opens the details.
  const showMore = more || Boolean(errors.publisher || errors.year || errors.pages || errors.summary);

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
    <div data-slot="edition-proposal" className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-serif text-[22px] leading-tight font-normal text-ink desktop:text-2xl">
          {work ? t("titleEdition", { title: work.title }) : t("title")}
        </h3>
        <button type="button" onClick={onBack} className={cn("min-h-11 rounded-sm text-[13.5px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}>
          {t("back")}
        </button>
      </div>
      <p className="mt-1 max-w-[560px] text-[13.5px] text-ink-2">{t("intro")}</p>
      {/* Always in the page, so screen readers hear the suggestions arrive; the heading stays a heading. */}
      <output aria-live="polite" data-slot="edition-similar-status" className="sr-only">
        {similar && similar.length > 0 ? t("similar.announce", { count: similar.length }) : ""}
      </output>

      {similar && similar.length > 0 ? (
        <section aria-labelledby={similarId} data-slot="edition-similar" className="mt-5 border-y border-line py-4">
          <h4 ref={similarHeading} id={similarId} tabIndex={-1} className="text-[15px] font-semibold text-ink outline-none">
            {t("similar.title")}
          </h4>
          <p className="mt-1 text-[13.5px] text-ink-2">{t("similar.description")}</p>
          <ul aria-label={t("similar.label")} className="mt-2">
            {similar.map((edition) => (
              <li key={edition.id} className="border-b border-line py-3 last:border-b-0">
                <EditionRow
                  edition={edition}
                  aside={
                    <span className="flex flex-col items-end gap-1.5">
                      {edition.status === "PENDING_REVIEW" ? <PendingBadge /> : null}
                      <Button type="button" variant="outline" className="h-11 px-4" onClick={() => onPick(edition)} disabled={busy} aria-label={`${t("similar.pick")} : ${edition.title}`}>
                        {t("similar.pick")}
                      </Button>
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
          <Button type="button" className="mt-3 h-12 rounded-full px-6" onClick={onNotIt} disabled={busy}>
            {t("similar.notIt")}
          </Button>
        </section>
      ) : null}

      <div className="mt-5 flex flex-col gap-5">
        {work ? null : (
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
        )}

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
          <button
            type="button"
            aria-expanded={showMore}
            aria-controls={`${id}-details`}
            onClick={() => setMore(!showMore)}
            className={cn("min-h-11 rounded-sm text-left text-[13.5px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}
          >
            {showMore ? t("fields.less") : t("fields.more")}
          </button>
          <div id={`${id}-details`} hidden={!showMore} className="mt-3 flex flex-col gap-5">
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
            {work ? null : (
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
