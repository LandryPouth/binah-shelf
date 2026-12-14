"use client";

import type { ReportedCopy } from "@binah/openapi-client";
import { LISTING_MODERATION_RULES } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { removalReasonFits } from "@/lib/admin-listings";
import { useFormat } from "@/lib/format";
import { dismissReports, removeReportedCopy } from "@/lib/reports";
import { actionClass, KindAndWait, rowClass, type Wait } from "./desk-row";

/** Thumbnails a row shows at most (the board's « Litige » row). */
const THUMBNAILS = 3;

/**
 * « Signalement » (story 10-05, board Admin-guichet): one row per reported copy. « 3 signalements ·
 * depuis 6 h », « Ville cruelle · Feuillets · 4 300 F », the reasons with their counts, the notes
 * (text only, with the reporter's first name and initial), the copy's photos; « Retirer » asks the
 * reason (prefilled with the main one) and removes the copy (10-04), « Ignorer » closes the reports.
 * A copy its shop withdrew meanwhile says « retiré par la boutique » in mono.
 */
export function ReportRow({ copy, wait }: { copy: ReportedCopy; wait: Wait }) {
  const t = useTranslations("adminDesk.reports");
  const tBook = useTranslations("book");
  const format = useFormat();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [asking, setAsking] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const reasonName = (reason: string) => t(`reasons.${reason}`);
  const main = copy.reasons[0]?.reason;
  const named = { title: copy.title, shop: copy.shopName };
  const pictures = (copy.photos.length ? copy.photos : copy.photoUrl ? [copy.photoUrl] : []).slice(0, THUMBNAILS);

  function leave() {
    const next = row.current?.nextElementSibling?.querySelector<HTMLElement>("a, button") ?? document.getElementById("desk-title");
    router.refresh();
    next?.focus();
  }

  async function dismiss() {
    if (pending) return;
    setPending(true);
    const outcome = await dismissReports(copy.listingId);
    setPending(false);
    if (outcome.ok) toast.success(t("dismissedToast", named));
    else toast[outcome.error === "gone" ? "info" : "error"](t(`errors.${outcome.error}`));
    leave();
  }

  return (
    <li ref={row} className={rowClass} data-report-row={copy.listingId}>
      <KindAndWait kind={t("kind")} wait={wait} className="text-danger" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{copy.title}</span>
        <span className="mt-1 block text-[13.5px] text-muted">
          {t("copyLine", { shop: copy.shopName, condition: tBook(`conditions.${copy.condition}`), price: format.price(copy.priceXaf) })}
        </span>
        {copy.status === "WITHDRAWN" ? <span className="mt-1 block font-mono text-[12.5px] text-accent-strong">{t("withdrawn")}</span> : null}
        {pictures.length ? (
          <span className="mt-2.5 flex gap-1.5" data-slot="report-thumbnails">
            {pictures.map((photo, index) => (
              // Cloudinary already delivers it optimised (f_auto,q_auto), as BookCover's photo.
              // oxlint-disable-next-line nextjs/no-img-element
              <img
                key={`${index}-${photo}`}
                src={photo}
                alt={t("photoAlt", { n: index + 1, ...named })}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="aspect-[3/4] w-[38px] rounded-lg bg-mist object-cover"
              />
            ))}
          </span>
        ) : null}
        {copy.notes.map((note, index) => (
          <span key={index} className="mt-1.5 block text-[13.5px] break-words text-ink-2">
            « {note.note} » <span className="text-muted">— {note.reporter ?? t("formerReader")}</span>
          </span>
        ))}
      </span>
      <span className="text-[13.5px] text-ink-2">
        <span className="block font-medium text-ink">{t("count", { count: copy.count })}</span>
        {copy.reasons.map(({ reason, count }) => (count > 1 ? t("reasonTimes", { reason: reasonName(reason), count }) : reasonName(reason))).join(" · ")}
      </span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        <Button type="button" variant="ink" className={actionClass} aria-label={t("removeNamed", named)} onClick={() => setAsking(true)}>
          {t("remove")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={pending}
          aria-busy={pending || undefined}
          aria-label={t("dismissNamed", named)}
          onClick={dismiss}
        >
          {t("dismiss")}
        </Button>
      </span>
      {asking ? (
        <RemoveOverlay
          copy={copy}
          initialReason={main ? reasonName(main) : ""}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            leave();
          }}
        />
      ) : null}
    </li>
  );
}

/** « Retirer » asks why (5–300 characters, prefilled with the main reason): the seller reads it; too short is said under the field. */
function RemoveOverlay({ copy, initialReason, onClose, onDone }: { copy: ReportedCopy; initialReason: string; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("adminDesk.reports");
  const [reason, setReason] = useState(initialReason);
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const named = { title: copy.title, shop: copy.shopName };

  async function send() {
    const outcome = await removeReportedCopy(copy.listingId, reason);
    if (outcome.ok) toast.success(t("removedToast", named));
    else toast[outcome.error === "gone" ? "info" : "error"](t(`errors.${outcome.error}`));
    onDone();
  }

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={t("removeAsk.title", named)}
      description={t("removeAsk.description")}
      cancelLabel={t("cancel")}
      confirmLabel={t("remove")}
      destructive
      onConfirm={() => {
        if (!removalReasonFits(reason)) {
          setShort(true);
          field.current?.focus();
          return false;
        }
        void send();
        return true;
      }}
    >
      <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
        {t("reason")}
      </Label>
      <Textarea
        ref={field}
        id={`${id}-reason`}
        value={reason}
        maxLength={LISTING_MODERATION_RULES.reasonMax}
        rows={3}
        aria-invalid={short || undefined}
        aria-describedby={short ? `${id}-short` : undefined}
        onChange={(event) => {
          setReason(event.target.value);
          setShort(false);
        }}
        className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
      />
      {short ? (
        <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
          {t("reasonShort", { min: LISTING_MODERATION_RULES.reasonMin })}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
