"use client";

import type { SellerEdition } from "@binah/openapi-client";
import { SEARCH_RULES } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { Skeleton } from "@binah/ui/components/skeleton";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { TextField } from "@/components/auth/fields";
import { EditionLabel } from "@/components/catalog/edition-label";
import { searchEditions } from "@/lib/seller-listings";

/** Letters typed before the catalogue is asked (one letter matches too much to help). */
export const EDITION_QUERY_MIN = 2;
/** The pause in the typing that sends the question. */
const DEBOUNCE_MS = 300;

/** The catalogue's answer to the question `q` (a newer question shows « loading » until its own answer comes). */
type Answer =
  | { kind: "results"; q: string; items: SellerEdition[] }
  | { kind: "failed"; q: string }
  | { kind: "invalid"; q: string }
  | { kind: "notApproved"; q: string };

/** « En attente de vérification » (story 04-04): a reference the seller's shop proposed, not yet checked. */
export function PendingBadge() {
  const t = useTranslations("editionProposal");
  return <span className="inline-flex h-7 items-center rounded-full bg-mist px-3 text-[12.5px] font-semibold whitespace-nowrap text-ink-2">{t("pending")}</span>;
}

/** One edition of the catalogue: its generated cover, the work's title, then « author · publisher · format · year · ISBN ». */
export function EditionRow({ edition, aside }: { edition: SellerEdition; aside?: React.ReactNode }) {
  return (
    <span className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3.5 desktop:grid-cols-[70px_minmax(0,1fr)_auto] desktop:gap-4">
      <BookCover title={edition.title} author={edition.author} className="w-[52px] desktop:w-[70px]" />
      <span className="min-w-0">
        <span className="block font-serif text-xl leading-tight text-ink desktop:text-2xl">{edition.title}</span>
        <span className="block text-[13px] text-muted">
          {edition.author}
          {edition.publisher || edition.format || edition.publishedYear || edition.isbn ? " · " : null}
          <EditionLabel edition={{ ...edition, isbn: edition.isbn ?? undefined }} className="text-[13px]" />
        </span>
      </span>
      {aside}
    </span>
  );
}

/**
 * Section 01 « Quel livre ? » (boards Vendeur-ajout, Vendeur-ajout-mobile): the catalogue's
 * editions as the seller types, in stock anywhere or not; one picked shows « Sélectionné ».
 * Under the search, « Pas dans le catalogue ? Créer la fiche du livre » (story 04-04), and under
 * a picked approved edition « Une autre édition de ce livre »: both open the proposal in place
 * (`onPropose`), on both widths. The shop's own pending references show « En attente de
 * vérification ». « Scanner le code-barres » is Phase 2 (not rendered).
 */
export function EditionPicker({
  id,
  selected,
  onSelect,
  error,
  attempt,
  onNotApproved,
  onPropose,
}: {
  id: string;
  selected: SellerEdition | null;
  onSelect: (edition: SellerEdition | null) => void;
  error?: string;
  attempt: number;
  onNotApproved: () => void;
  /** Opens the proposal: a new book (`null`), or another edition of `work`. None: no proposal offered (the edit view, story 04-06). */
  onPropose?: (work: SellerEdition | null) => void;
}) {
  const t = useTranslations("listingForm.edition");
  const tProposal = useTranslations("editionProposal");
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const text = q.trim();
  const asking = !selected && Array.from(text).length >= EDITION_QUERY_MIN;
  // What the list shows: a hint before two letters, « loading » until this question's own answer.
  const shown = !asking ? "idle" : answer?.q === text ? answer.kind : "loading";

  useEffect(() => {
    if (!asking) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchEditions(text, controller.signal).then(
        (outcome) => {
          if (outcome.ok) setAnswer({ kind: "results", q: text, items: outcome.items });
          else if (outcome.reason === "notApproved") {
            setAnswer({ kind: "notApproved", q: text });
            onNotApproved();
          } else setAnswer({ kind: outcome.reason, q: text });
        },
        () => undefined, // aborted: a newer question is on its way
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asking, text, retry, onNotApproved]);

  const errorId = `${id}-error`;
  // The form's error (no book chosen) first; else a question the API refused, said at the field.
  const fieldError = error ?? (shown === "invalid" ? t("invalid", { max: SEARCH_RULES.queryMax }) : undefined);
  const errorLine = fieldError ? (
    <p key={attempt} id={errorId} role="alert" className="mt-1.5 text-[13px] text-danger">
      {fieldError}
    </p>
  ) : null;

  if (selected)
    return (
      <div data-slot="edition-selected" className="mt-4">
        <div className="border-b border-line py-4">
          <EditionRow
            edition={selected}
            aside={
              selected.status === "PENDING_REVIEW" ? (
                <PendingBadge />
              ) : (
                <span className="inline-flex h-7 items-center rounded-full bg-ok-soft px-3 text-[12.5px] font-semibold text-ok">{t("selected")}</span>
              )
            }
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4"
            onClick={() => {
              onSelect(null);
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            {t("change")}
          </Button>
          {selected.status === "APPROVED" && onPropose ? (
            <button type="button" onClick={() => onPropose(selected)} className={cn("min-h-11 rounded-sm text-[13.5px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}>
              {tProposal("otherEdition")}
            </button>
          ) : null}
        </div>
      </div>
    );

  return (
    <div className="mt-4">
      <TextField
        ref={input}
        id={`${id}-q`}
        type="search"
        label={t("label")}
        placeholder={t("placeholder")}
        value={q}
        onChange={(event) => setQ(event.target.value)}
        autoComplete="off"
        enterKeyHint="search"
        maxLength={SEARCH_RULES.queryMax}
        invalid={Boolean(fieldError)}
        describedBy={errorId}
      >
        {errorLine}
      </TextField>
      <div aria-live="polite" aria-busy={shown === "loading" || undefined}>
        {shown === "idle" ? <p className="mt-3 text-[13px] text-muted">{t("hint")}</p> : null}
        {shown === "loading" ? (
          <div data-slot="edition-loading" className="mt-2">
            <span className="sr-only">{t("searching")}</span>
            {[0, 1].map((row) => (
              <div key={row} className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-4 desktop:grid-cols-[70px_minmax(0,1fr)]">
                <Skeleton className="aspect-[2/3] w-full rounded-cover" />
                <span>
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="mt-2 h-3.5 w-1/2" />
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {shown === "failed" ? (
          <p className="mt-3 flex flex-wrap items-center gap-3 text-[13.5px] text-ink-2">
            {t("failed")}
            <Button type="button" variant="outline" className="h-10 px-4" onClick={() => {
                setAnswer(null);
                setRetry((n) => n + 1);
              }}>
              {t("retry")}
            </Button>
          </p>
        ) : null}
        {answer?.kind === "results" && shown === "results" && answer.items.length === 0 ? (
          <p className="mt-3 text-[13.5px] text-ink-2">{t("empty", { q: answer.q })}</p>
        ) : null}
        {answer?.kind === "results" && shown === "results" && answer.items.length > 0 ? (
          <ul aria-label={t("resultsLabel")} className="mt-2">
            {answer.items.map((edition) => (
              <li key={edition.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => onSelect(edition)}
                  className={cn("w-full rounded-sm py-4 text-left transition-colors hover:bg-surface", focusRing)}
                >
                  <EditionRow
                    edition={edition}
                    aside={
                      <span className="flex flex-col items-end gap-1.5">
                        {edition.status === "PENDING_REVIEW" ? <PendingBadge /> : null}
                        <span className="text-[13px] font-medium text-accent">{t("pick")}</span>
                      </span>
                    }
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {onPropose ? (
      <p className="mt-3 text-[13px] text-muted">
        {tProposal("missing")}{" "}
        <button type="button" onClick={() => onPropose(null)} className={cn("min-h-11 rounded-sm font-medium text-accent underline-offset-4 hover:underline", focusRing)}>
          {tProposal("create")}
        </button>{" "}
        {tProposal("checked")}
      </p>
      ) : null}
    </div>
  );
}
