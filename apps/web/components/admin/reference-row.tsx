"use client";

import type { QueuedReference } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { approveReference } from "@/lib/admin-references";
import { actionClass, KindAndWait, rowClass, type Wait } from "./desk-row";
import type { ReferenceMode } from "./reference-detail";

/**
 * A « Fiche livre » row (story 04-05, board Admin-guichet): « depuis 4 h », « <titre> — <auteur> »,
 * « Créée par <boutique> · ISBN manquant », the copies' photos, and the check line. With a likely
 * duplicate: « Fusionner » (opens the detail on the merge) and « Garder séparée » (« Valider » with
 * the duplicate dismissed); without: « Valider » and « Corriger » (opens the detail on the
 * correction). The admin's own shop's reference: « Voir » only.
 */
export function ReferenceRow({
  reference,
  wait,
  onOpen,
  onDecided,
}: {
  reference: QueuedReference;
  wait: Wait;
  onOpen: (mode: ReferenceMode, button: HTMLElement) => void;
  onDecided: (button: HTMLElement) => void;
}) {
  const t = useTranslations("adminDesk.reference");
  const desk = useTranslations("adminDesk");
  const [pending, setPending] = useState(false);
  const title = t("title", { title: reference.title, author: reference.author });
  const named = { title: reference.title };

  async function approve(button: HTMLElement) {
    if (pending) return;
    setPending(true);
    const outcome = await approveReference(reference.id);
    setPending(false);
    if (outcome.ok) toast.success(t("approved", named));
    else toast[outcome.error === "notPending" ? "info" : "error"](desk(`errors.${outcome.error}`));
    if (outcome.ok || outcome.error === "notPending") onDecided(button);
  }

  const details = [
    t("createdBy", { shop: reference.shop.name }),
    ...(reference.isbn ? [] : [t("isbnMissing")]),
    ...(reference.newWork ? [] : [t("otherEdition")]),
    t("copies", { count: reference.copies }),
  ];
  const duplicate = reference.duplicate;
  // The board's check line: the likely duplicate, else whether the publisher and the year are filled (« Éditeur et année renseignés »).
  const check = duplicate
    ? t("duplicate", { score: duplicate.score })
    : t(`checks.${reference.publisher ? (reference.publishedYear ? "complete" : "yearMissing") : reference.publishedYear ? "publisherMissing" : "bothMissing"}`);

  return (
    <li className={rowClass} data-reference-row={reference.id}>
      <KindAndWait kind={t("kind")} wait={wait} className="text-muted" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{title}</span>
        <span className="mt-1 block text-[13.5px] break-words text-muted">{details.join(" · ")}</span>
        {reference.thumbnails.length ? (
          <span className="mt-2.5 flex gap-1.5" aria-hidden="true">
            {reference.thumbnails.map((src, index) => (
              // A copy's photo, already an allowed URL (the API's allowedPhotoUrl), drawn as BookCover draws one.
              <img key={`${src}-${index}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-[50px] w-[38px] rounded-cover bg-mist object-cover" />
            ))}
          </span>
        ) : null}
        {reference.ownedByYou ? <span className="mt-1.5 block text-[13.5px] font-medium text-accent-strong">{t("own")}</span> : null}
      </span>
      <span className="text-[13.5px] text-ink-2">{check}</span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        {reference.ownedByYou ? (
          <Button type="button" variant="outline" className={actionClass} aria-label={t("viewNamed", named)} onClick={(event) => onOpen("view", event.currentTarget)}>
            {t("view")}
          </Button>
        ) : duplicate ? (
          <>
            <Button type="button" variant="ink" className={actionClass} aria-label={t("mergeNamed", named)} onClick={(event) => onOpen("merge", event.currentTarget)}>
              {t("merge")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={pending}
              aria-busy={pending || undefined}
              aria-label={t("keepSeparateNamed", named)}
              onClick={(event) => approve(event.currentTarget)}
            >
              {t("keepSeparate")}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ink"
              className={actionClass}
              disabled={pending}
              aria-busy={pending || undefined}
              aria-label={t("approveNamed", named)}
              onClick={(event) => approve(event.currentTarget)}
            >
              {t("approve")}
            </Button>
            <Button type="button" variant="outline" className={actionClass} aria-label={t("correctNamed", named)} onClick={(event) => onOpen("correct", event.currentTarget)}>
              {t("correct")}
            </Button>
          </>
        )}
        {reference.ownedByYou ? null : (
          <Button type="button" variant="ghost" className={actionClass} aria-label={t("viewNamed", named)} onClick={(event) => onOpen("view", event.currentTarget)}>
            {t("open")}
          </Button>
        )}
      </span>
    </li>
  );
}
