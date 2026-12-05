"use client";

import type { SellerEdition } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import type { ProposalErrors, ProposalValues } from "@/lib/edition-proposals";
import { EditionRow, PendingBadge } from "./edition-picker";
import { ReferenceFields } from "./reference-fields";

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
  const similarId = useId();
  const similarHeading = useRef<HTMLHeadingElement>(null);
  // The suggestions answer the button at the bottom of the form: they are brought into view.
  useEffect(() => {
    if (!similar?.length) return;
    similarHeading.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    similarHeading.current?.focus({ preventScroll: true });
  }, [similar]);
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

      <ReferenceFields id={id} withWork={!work} values={values} errors={errors} attempt={attempt} onChange={onChange} />
    </div>
  );
}
