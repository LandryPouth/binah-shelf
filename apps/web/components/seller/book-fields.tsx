"use client";

import type { IsbnSuggestion, Rayon, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, SEARCH_FILTERS, SEARCH_RULES } from "@binah/shared";
import { Badge } from "@binah/ui/components/badge";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { Skeleton } from "@binah/ui/components/skeleton";
import { LockIcon } from "lucide-react";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import { ContactWarning, useContactText, useContactWarning } from "@/components/seller/contact-warning";
import { BOOK_LANGUAGES, type BookError, type BookErrors, type BookField, type BookValues, bookOf, hasDetails } from "@/lib/book-fields";
import type { ContactReason } from "@/lib/plain-text-guard";
import { isbnDigitsOf, typedPartOf, useIsbnSuggestions } from "@/lib/isbn-suggestions";
import { searchEditions } from "@/lib/seller-listings";
import { IsbnScanner } from "@/components/seller/studio/isbn-scanner";
import type { FactsOrigin } from "@binah/openapi-client";

/** Letters typed before Binah is asked (one letter matches too much to help). */
export const SUGGEST_MIN = 2;
/** The pause in the typing that sends the question. */
const DEBOUNCE_MS = 300;
/** Suggestions shown at most (story 04-07). */
export const SUGGEST_MAX = 10;
/** The Select's value for « Non précisée » / « Non précisé » (an item's value is never empty). */
const NONE = "none";

/** What the lookup by ISBN shows (story 15-07): nothing yet, asking, or its answer. */
export type IsbnLookupView =
  | { status: "IDLE" | "LOADING" | "NONE" }
  | { status: "UNKNOWN"; retry: () => void }
  | { status: "CATALOGUE" | "FOUND"; source: FactsOrigin | null };

/** « D'après … »: whose facts they are. */
const SOURCE_KEY = { CATALOGUE: "catalogue", OPEN_LIBRARY: "openLibrary", ADMIN: "binah" } as const;

/** The answer to the question `q` (a newer question shows « loading » until its own answer comes). */
type Answer = { q: string; items: SellerEdition[] } | null;

/** « publisher · year » of a suggestion, or nothing. */
const editionLine = (edition: Pick<SellerEdition, "publisher" | "publishedYear">) => [edition.publisher, edition.publishedYear].filter(Boolean).join(" · ");

/**
 * Section 01 « Le livre » of the one form (story 04-07, boards Vendeur-ajout and
 * Vendeur-ajout-mobile): « Titre » with, from two letters and a pause in the typing, up to ten
 * books Binah already knows (a listbox: arrows, Enter, Escape; rows of 44 px at least, on a glass
 * panel). One tapped fills every field it knows (`onPick`), all still editable; « Auteur »; then
 * « Plus de détails (facultatif) », a disclosure that opens by itself when a suggestion filled one
 * of its fields, or one of them is refused. An ISBN of another book (409 `ISBN_OTHER_BOOK`,
 * `isbnOther`) is said under it, with « C'est ce livre », which fills the fields with that book.
 * Story 15-07 (« L'ISBN d'abord »): the ISBN comes first, with its hint and « Pas d'ISBN ? »
 * (the focus to the title); the facts a lookup filled are read-only with a lock (`locked`) and
 * their source, « Signaler une erreur » beside it (`report`). The lock is UX: the API holds it.
 */
export function BookFields({
  id,
  values,
  errors,
  attempt,
  filled,
  isbnOther,
  onChange,
  onPick,
  onNotApproved,
  afterTitle,
  lookup = { status: "IDLE" },
  locked = new Set(),
  onIsbnChange,
  onAskIsbnChange,
  onEraseIsbn,
  onPickIsbn,
  onScanIsbn,
  report,
}: {
  id: string;
  values: BookValues;
  errors: BookErrors;
  attempt: number;
  /** The fields came from a suggestion tapped (« Rempli depuis le catalogue de Binah »). */
  filled: boolean;
  /** The book an ISBN typed belongs to, when the title or author differs (409 `ISBN_OTHER_BOOK`). */
  isbnOther: SellerEdition | null;
  onChange: (patch: Partial<BookValues>) => void;
  /** A suggestion tapped, or « C'est ce livre »: the form fills its fields from it. */
  onPick: (edition: SellerEdition) => void;
  onNotApproved: () => void;
  /** Under the title (story 15-03): « Ce livre existe aussi en … sous le titre… ». */
  afterTitle?: ReactNode;
  /** The lookup of the ISBN typed (story 15-07). */
  lookup?: IsbnLookupView;
  /** The fields a lookup filled: read-only, with a lock. */
  locked?: ReadonlySet<BookField>;
  /** The ISBN typed; `onChange` otherwise. */
  onIsbnChange?: (isbn: string) => void;
  /**
   * Given when the ISBN filled locked facts (review 15-07, P3): the ISBN is read-only, « Changer l'ISBN »
   * asks first (never a keystroke), « Pas d'ISBN ? » erases it and unlocks the facts, values kept.
   */
  onAskIsbnChange?: () => void;
  onEraseIsbn?: () => void;
  /**
   * A suggestion of the ISBN field tapped (story 15-09): the studio sets the ISBN and lets 15-07's
   * lookup fill and lock the sheet (asking first when a filled sheet would be erased). Without it,
   * the ISBN field suggests nothing.
   */
  onPickIsbn?: (suggestion: IsbnSuggestion) => void;
  /**
   * An ISBN read by the camera (story 15-10), given as if typed. « Scanner » shows beside the field
   * only where the browser can scan, and only while the ISBN is editable: a sheet filled from
   * another ISBN goes through « Changer l'ISBN » first.
   */
  onScanIsbn?: (isbn: string) => void;
  /** « Signaler une erreur » and its overlay, beside the source line. */
  report?: ReactNode;
}) {
  const tIsbn = useTranslations("isbnFirst");
  const t = useTranslations("listingForm.book");
  const tFilters = useTranslations("search.filters");
  const [answer, setAnswer] = useState<Answer>(null);
  // The list opens as the seller types the title, and closes on a pick, Escape or leaving the field.
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const [more, setMore] = useState(() => hasDetails(values));
  // A lookup that filled a detail opens them (during render: the answer is a prop).
  const [shownLookup, setShownLookup] = useState(lookup.status);
  if (shownLookup !== lookup.status) {
    setShownLookup(lookup.status);
    if ((lookup.status === "CATALOGUE" || lookup.status === "FOUND") && hasDetails(values)) setMore(true);
  }
  const lockedProps = (field: BookField) =>
    locked.has(field)
      ? {
          readOnly: true,
          labelAside: <LockIcon aria-label={tIsbn("locked")} role="img" className="size-3.5 text-muted" />,
          className: "bg-mist text-ink-2",
        }
      : {};
  const text = values.title.trim();
  const asking = typing && !locked.has("title") && Array.from(text).length >= SUGGEST_MIN && Array.from(text).length <= SEARCH_RULES.queryMax;
  const items = answer && answer.q === text ? answer.items.slice(0, SUGGEST_MAX) : null;
  const listOpen = asking && Boolean(items?.length);
  const listId = `${id}-suggestions`;
  const optionId = (index: number) => `${listId}-${index}`;
  // The ARIA combobox pattern (as `LiveSearch` draws it): the title field owns the list, the focus stays in it.
  const combobox = {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": listOpen,
    "aria-controls": listId,
    "aria-activedescendant": listOpen && active >= 0 ? optionId(active) : undefined,
  } as const;
  const listbox = { role: "listbox" } as const;
  const option = (index: number) => ({ role: "option", "aria-selected": index === active }) as const;

  useEffect(() => {
    if (!asking) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchEditions(text, controller.signal).then(
        (outcome) => {
          if (outcome.ok) setAnswer({ q: text, items: outcome.items });
          else {
            // A failed question shows nothing: the seller types the book themselves.
            setAnswer({ q: text, items: [] });
            if (outcome.reason === "notApproved") onNotApproved();
          }
        },
        () => undefined, // aborted: a newer question is on its way
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asking, text, onNotApproved]);

  const pick = (edition: SellerEdition) => {
    setTyping(false);
    setActive(-1);
    if (hasDetails(bookOf(edition))) setMore(true);
    onPick(edition);
  };

  const onTitleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!listOpen || !items) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + items.length) % items.length);
    } else if (event.key === "Enter" && active >= 0 && items[active]) {
      event.preventDefault();
      pick(items[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setTyping(false);
      setActive(-1);
    }
  };

  // « L'ISBN se complète en tapant » (story 15-09): the ISBN field owns its own list, as the title does.
  const [isbnTyping, setIsbnTyping] = useState(false);
  const [isbnActive, setIsbnActive] = useState(-1);
  const isbnEditable = Boolean(onPickIsbn) && !onAskIsbnChange;
  const isbnAnswer = useIsbnSuggestions(values.isbn, isbnEditable && isbnTyping);
  const isbnItems = isbnAnswer?.suggestions ?? [];
  const isbnTypo = isbnAnswer?.typoOf ?? null;
  const isbnListOpen = isbnEditable && isbnTyping && isbnItems.length > 0;
  // An ISBN still being typed is not yet « pas valide »: the sentence waits for the last digit or the field's blur.
  const isbnDigits = isbnDigitsOf(values.isbn);
  const isbnUnfinished = isbnEditable && isbnTyping && (isbnDigits.length < 10 || (isbnDigits.length < 13 && /^97[89]/.test(isbnDigits)));
  const isbnError = isbnUnfinished && errors.isbn === "isbnInvalid" ? undefined : errors.isbn;
  // « Caméra indisponible : tapez l'ISBN. » (story 15-10): said under the field until the next keystroke.
  const [scanUnavailable, setScanUnavailable] = useState(false);
  const scanUnavailableId = `${id}-isbn-scan-unavailable`;
  const isbnListId = `${id}-isbn-suggestions`;
  const isbnOptionId = (index: number) => `${isbnListId}-${index}`;
  const isbnOption = (index: number) => ({ role: "option", "aria-selected": index === isbnActive }) as const;
  const isbnCombobox = isbnEditable
    ? ({
        role: "combobox",
        "aria-autocomplete": "list",
        "aria-expanded": isbnListOpen,
        "aria-controls": isbnListId,
        "aria-activedescendant": isbnListOpen && isbnActive >= 0 ? isbnOptionId(isbnActive) : undefined,
      } as const)
    : {};
  const pickIsbn = (suggestion: IsbnSuggestion) => {
    setIsbnTyping(false);
    setIsbnActive(-1);
    onPickIsbn?.(suggestion);
  };
  const onIsbnKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isbnListOpen) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIsbnActive((current) => (current + step + isbnItems.length) % isbnItems.length);
    } else if (event.key === "Enter" && isbnActive >= 0 && isbnItems[isbnActive]) {
      event.preventDefault();
      pickIsbn(isbnItems[isbnActive]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsbnTyping(false);
      setIsbnActive(-1);
    }
  };

  const errorId = (field: BookField) => `${id}-${field}-error`;
  const contactText = useContactText();
  // Story 14-02 (owner, 12/12/2026): a phone, link, email or HTML in the title, author or
  // publisher, said while typing (an edition is shared by every shop); the API decides.
  const contact: Partial<Record<BookField, ContactReason | null>> = {
    title: useContactWarning(values.title),
    author: useContactWarning(values.author),
    publisher: useContactWarning(values.publisher),
  };
  const errorText = (error: BookError) =>
    error.startsWith("contact:") ? contactText(error.slice("contact:".length) as ContactReason) : t(`errors.${error as Exclude<BookError, `contact:${string}`>}`);
  const errorLine = (field: BookField) => {
    const error = errors[field];
    if (error)
      return (
        <p key={attempt} id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
          {errorText(error)}
        </p>
      );
    return <ContactWarning id={errorId(field)} reason={contact[field] ?? null} />;
  };
  const invalid = (field: BookField) => Boolean(errors[field] || contact[field]);
  // A refused detail, or an ISBN of another book, opens the details.
  const showMore = more || Boolean(errors.publisher || contact.publisher || errors.year || errors.language || errors.rayon || errors.pages || isbnOther);
  const languages: string[] = values.language && !(BOOK_LANGUAGES as readonly string[]).includes(values.language) ? [...BOOK_LANGUAGES, values.language] : [...BOOK_LANGUAGES];

  const sourceKey = (lookup.status === "CATALOGUE" || lookup.status === "FOUND") && lookup.source ? SOURCE_KEY[lookup.source] : null;

  // While the ISBN is looked up, an empty title and author wait for its answer (never hidden once typed).
  const waiting = lookup.status === "LOADING" && !values.title.trim() && !values.author.trim();
  return (
    <div className="mt-4">
      <div data-slot="isbn-first" className="relative mb-4">
        <TextField
          id={`${id}-isbn`}
          label={t("isbn")}
          inputMode="numeric"
          value={values.isbn}
          onChange={(event) => {
            setIsbnTyping(true);
            setIsbnActive(-1);
            setScanUnavailable(false);
            (onIsbnChange ?? ((isbn: string) => onChange({ isbn })))(event.target.value);
          }}
          onKeyDown={onIsbnKey}
          onBlur={() => setIsbnTyping(false)}
          {...isbnCombobox}
          readOnly={Boolean(onAskIsbnChange)}
          maxLength={REFERENCE_RULES.isbnTypedMax}
          invalid={Boolean(isbnError || isbnOther)}
          describedBy={isbnOther ? `${id}-isbn-other` : errorId("isbn")}
          autoComplete="off"
          className={onAskIsbnChange ? "bg-mist font-mono text-ink-2" : "font-mono"}
          aria-describedby={isbnError || isbnOther ? (isbnOther ? `${id}-isbn-other` : errorId("isbn")) : `${id}-isbn-hint`}
          labelAside={
            <span className="flex items-center gap-3">
              {onAskIsbnChange ? (
                <Button variant="link" type="button" className="h-auto px-0 py-1 text-[13px]" onClick={onAskIsbnChange}>
                  {tIsbn("changeIsbn")}
                </Button>
              ) : null}
              {onScanIsbn && !onAskIsbnChange ? (
                <IsbnScanner
                  onIsbn={(isbn) => {
                    setScanUnavailable(false);
                    onScanIsbn(isbn);
                  }}
                  onUnavailable={() => {
                    setScanUnavailable(true);
                    // After the overlay gives the focus back to « Scanner »: the field, to type the ISBN.
                    setTimeout(() => document.getElementById(`${id}-isbn`)?.focus(), 0);
                  }}
                />
              ) : null}
              <Button
                variant="link"
                type="button"
                className="h-auto px-0 py-1 text-[13px]"
                onClick={() => {
                  onEraseIsbn?.();
                  document.getElementById(`${id}-title`)?.focus();
                }}
              >
                {tIsbn("noIsbn")}
              </Button>
            </span>
          }
        >
          <p id={`${id}-isbn-hint`} className="mt-1.5 text-[13px] text-muted">
            {tIsbn("hint")}
          </p>
          {isbnError ? errorLine("isbn") : null}
          <output id={scanUnavailableId} data-slot="isbn-scan-unavailable" className={scanUnavailable ? "mt-1.5 block text-[13px] text-danger" : "sr-only"}>
            {scanUnavailable ? tIsbn("scan.unavailable") : null}
          </output>
          {isbnListOpen && isbnTypo && !isbnError ? (
            <p data-slot="isbn-typo" className="mt-1.5 text-[13px] text-danger">
              {t("errors.isbnInvalid")}
            </p>
          ) : null}
          <div
            id={isbnListId}
            {...listbox}
            aria-label={isbnTypo ? tIsbn("suggest.didYouMean") : tIsbn("suggest.label")}
            hidden={!isbnListOpen}
            data-slot="isbn-suggestions"
            className="absolute inset-x-0 top-[calc(100%+6px)] z-30 flex flex-col gap-0.5 rounded-dialog p-1.5 glass-panel"
          >
            {isbnTypo ? (
              // The listbox is already named « Vouliez-vous dire… »: the visible heading is never read again (review 15-09).
              <p aria-hidden="true" data-slot="isbn-did-you-mean" className="px-2.5 pt-1 pb-0.5 text-[13px] font-semibold text-ink-2">
                {tIsbn("suggest.didYouMean")}
              </p>
            ) : null}
            {(isbnListOpen ? isbnItems : []).map((suggestion, index) => {
              const [before, typedPart, after] = isbnTypo ? (["", "", suggestion.isbn] as const) : typedPartOf(suggestion.isbn, values.isbn);
              const line = [suggestion.author, suggestion.publishedYear, suggestion.publisher].filter(Boolean).join(" · ");
              return (
                <Button
                  variant="bare"
                  type="button"
                  key={suggestion.editionId}
                  id={isbnOptionId(index)}
                  {...isbnOption(index)}
                  tabIndex={-1}
                  // The input keeps the focus: a tap picks before the field's blur closes the list.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pickIsbn(suggestion)}
                  onMouseEnter={() => setIsbnActive(index)}
                  className={cn(
                    "grid min-h-11 w-full cursor-pointer grid-cols-[34px_minmax(0,1fr)] items-center gap-3.5 rounded-field px-2.5 py-1.5 text-left desktop:min-h-15.5",
                    index === isbnActive && "bg-paper",
                  )}
                >
                  {/* The cover's printed title is not read again: the option already says it. */}
                  <span aria-hidden="true" className="block w-[34px]">
                    <BookCover
                      title={suggestion.title}
                      author={suggestion.author}
                      photo={suggestion.coverUrl ? { src: suggestion.coverUrl, alt: "" } : undefined}
                      className="w-full"
                    />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate font-serif text-[19px] text-ink">{suggestion.title}</span>
                    <span className="block truncate text-[12.5px] text-muted">{line}</span>
                    <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-[12.5px] text-ink-2">
                        {before}
                        {typedPart ? <b className="font-semibold text-ink">{typedPart}</b> : null}
                        {after}
                      </span>
                      {suggestion.ownShop ? (
                        <Badge variant="outline" data-slot="isbn-own-shop" className="h-auto rounded-full px-2 py-0 text-[11.5px] text-ink">
                          {tIsbn("suggest.ownShop")}
                        </Badge>
                      ) : null}
                    </span>
                  </span>
                </Button>
              );
            })}
          </div>
        </TextField>
        <div aria-live="polite" className="mt-2">
          {lookup.status === "LOADING" ? (
            <div data-slot="isbn-looking" aria-busy="true" className="flex flex-col gap-2">
              <span className="sr-only">{tIsbn("looking")}</span>
              <Skeleton className="h-12 w-full rounded-field" />
              <Skeleton className="h-12 w-full rounded-field" />
            </div>
          ) : lookup.status === "NONE" ? (
            <p className="text-[13.5px] text-ink-2">{tIsbn("none")}</p>
          ) : lookup.status === "UNKNOWN" ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink-2">
              <p>{tIsbn("unknown")}</p>
              <Button type="button" variant="link" className="h-auto px-0 py-1 text-[13px]" onClick={lookup.retry}>
                {tIsbn("retry")}
              </Button>
            </div>
          ) : sourceKey ? (
            <div data-slot="isbn-source" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              <p className="flex items-center gap-1.5">
                <LockIcon aria-hidden className="size-3.5" />
                {tIsbn(`source.${sourceKey}`)}
              </p>
              {report}
            </div>
          ) : null}
        </div>
      </div>
      <div className="relative" hidden={waiting}>
        <TextField
          id={`${id}-title`}
          label={t("titleLabel")}
          value={values.title}
          onChange={(event) => {
            setTyping(true);
            setActive(-1);
            onChange({ title: event.target.value });
          }}
          {...lockedProps("title")}
          onKeyDown={onTitleKey}
          onBlur={() => setTyping(false)}
          {...combobox}
          aria-required
          maxLength={REFERENCE_RULES.titleMax * 2}
          invalid={invalid("title")}
          describedBy={errorId("title")}
          autoComplete="off"
        >
          {errorLine("title")}
        </TextField>
        <div
          id={listId}
          {...listbox}
          aria-label={t("suggestionsLabel")}
          hidden={!listOpen}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-20 flex flex-col gap-0.5 rounded-dialog p-1.5 glass-panel"
        >
          {(listOpen ? items! : []).map((edition, index) => (
            <Button
              variant="bare"
              type="button"
              key={edition.id}
              id={optionId(index)}
              {...option(index)}
              tabIndex={-1}
              // The input keeps the focus: a tap picks before the field's blur closes the list.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(edition)}
              onMouseEnter={() => setActive(index)}
              className={cn(
                "grid min-h-11 w-full cursor-pointer grid-cols-[34px_minmax(0,1fr)] items-center gap-3.5 rounded-field px-2.5 py-1.5 text-left desktop:min-h-15.5",
                index === active && "bg-paper",
              )}
            >
              <BookCover title={edition.title} author={edition.author} className="w-[34px]" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-serif text-[19px] text-ink">{edition.title}</span>
                <span className="block truncate text-[12.5px] text-muted">{edition.author}</span>
                {editionLine(edition) ? <span className="block truncate text-[12.5px] text-muted">{editionLine(edition)}</span> : null}
              </span>
            </Button>
          ))}
        </div>
      </div>
      <p aria-live="polite" className={cn("mt-2 text-[13px] text-muted", !asking && !filled && "sr-only")}>
        {asking ? (items ? (listOpen ? t("suggestHint") : t("suggestionCount", { count: 0 })) : t("searching")) : filled ? t("filled") : null}
      </p>
      {afterTitle}

      <div className="mt-4" hidden={waiting}>
        <TextField
          id={`${id}-author`}
          label={t("authorLabel")}
          value={values.author}
          onChange={(event) => onChange({ author: event.target.value })}
          {...lockedProps("author")}
          aria-required
          maxLength={REFERENCE_RULES.authorMax * 2}
          invalid={invalid("author")}
          describedBy={errorId("author")}
          autoComplete="off"
        >
          {errorLine("author")}
        </TextField>
      </div>

      <div className="mt-4.5 border-t border-line">
        <Button
          variant="bare"
          type="button"
          aria-expanded={showMore}
          aria-controls={`${id}-details`}
          onClick={() => setMore(!showMore)}
          className={cn("flex min-h-12 w-full flex-wrap items-baseline gap-x-2.5 rounded-sm pt-3.5 pb-2 text-left text-[14.5px] font-medium text-ink", focusRing)}
        >
          {t("more")}
          <span className="text-[12.5px] font-normal text-muted">{t("moreHint")}</span>
        </Button>
        <div id={`${id}-details`} hidden={!showMore}>
          <div className="mt-1.5 grid grid-cols-1 gap-x-3.5 gap-y-4 wide:grid-cols-3">
            <TextField
              id={`${id}-publisher`}
              label={t("publisher")}
              value={values.publisher}
              onChange={(event) => onChange({ publisher: event.target.value })}
              {...lockedProps("publisher")}
              maxLength={REFERENCE_RULES.publisherMax * 2}
              invalid={invalid("publisher")}
              describedBy={errorId("publisher")}
              autoComplete="off"
            >
              {errorLine("publisher")}
            </TextField>
            <TextField
              id={`${id}-year`}
              label={t("year")}
              inputMode="numeric"
              value={values.year}
              onChange={(event) => onChange({ year: event.target.value })}
              maxLength={6}
              invalid={Boolean(errors.year)}
              describedBy={errorId("year")}
              autoComplete="off"
              {...lockedProps("year")}
              className={cn("font-mono", locked.has("year") && "bg-mist text-ink-2")}
            >
              {errorLine("year")}
            </TextField>
            <div>
              <Label id={`${id}-language-label`} htmlFor={`${id}-language`} className="mb-2 flex items-center gap-1.5 text-[13px] text-ink-2">
                {t("language")}
                {locked.has("language") ? <LockIcon aria-label={tIsbn("locked")} role="img" className="size-3.5 text-muted" /> : null}
              </Label>
              <Select disabled={locked.has("language")} value={values.language ?? NONE} onValueChange={(value) => onChange({ language: value === NONE ? null : value })}>
                <SelectTrigger id={`${id}-language`} aria-labelledby={`${id}-language-label`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {languages.map((language) => (
                    <SelectItem key={language} value={language}>
                      {(BOOK_LANGUAGES as readonly string[]).includes(language) ? t(`languages.${language as (typeof BOOK_LANGUAGES)[number]}`) : language}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>{t("languages.none")}</SelectItem>
                </SelectContent>
              </Select>
              {errorLine("language")}
            </div>
            <div>
              <Label id={`${id}-rayon-label`} htmlFor={`${id}-rayon`} className="mb-2 text-[13px] text-ink-2">
                {t("rayon")}
              </Label>
              <Select value={values.rayon ?? NONE} onValueChange={(value) => onChange({ rayon: value === NONE ? null : (value as Rayon) })}>
                <SelectTrigger id={`${id}-rayon`} aria-labelledby={`${id}-rayon-label`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEARCH_FILTERS.rayons.map((rayon) => (
                    <SelectItem key={rayon} value={rayon}>
                      {tFilters(`rayonNames.${rayon}`)}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>{t("rayonNone")}</SelectItem>
                </SelectContent>
              </Select>
              {errorLine("rayon")}
            </div>
            <TextField
              id={`${id}-pages`}
              label={t("pages")}
              inputMode="numeric"
              value={values.pages}
              onChange={(event) => onChange({ pages: event.target.value })}
              maxLength={6}
              invalid={Boolean(errors.pages)}
              describedBy={errorId("pages")}
              autoComplete="off"
              {...lockedProps("pages")}
              className={cn("font-mono", locked.has("pages") && "bg-mist text-ink-2")}
            >
              {errorLine("pages")}
            </TextField>
          </div>
          {isbnOther ? (
            <div
              key={attempt}
              id={`${id}-isbn-other`}
              role="alert"
              data-slot="isbn-other"
              className="mt-4 grid grid-cols-[34px_minmax(0,1fr)] items-start gap-3.5 rounded-field bg-accent-soft px-4 py-3.5 text-[13.5px] text-accent-deep"
            >
              <BookCover title={isbnOther.title} author={isbnOther.author} className="w-[34px]" />
              <span>
                <b className="font-semibold">{t("isbnOther", { title: isbnOther.title, author: isbnOther.author })}</b>
                <span className="mt-1 block">{t("isbnOtherHint")}</span>
                <Button type="button" size="sm" className="mt-3 h-11 rounded-full bg-ink px-4 text-paper hover:bg-ink-2" onClick={() => pick(isbnOther)}>
                  {t("isbnOtherTake")}
                </Button>
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
