"use client";

import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { Textarea } from "@binah/ui/components/textarea";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { useTrackLoading } from "@/lib/loading";
import { useOverlays, withParams } from "@/lib/overlays";
import { REPORT_REASONS, REPORT_RULES, type ReportReason, type ReportSendError, reportNoteFits, sendReport, tidyReportNote } from "@/lib/reports";

/**
 * « Signaler » under an offer of the book page (story 10-05): a quiet link that opens « Signaler cet
 * exemplaire » in the one Overlay (a drawer on a phone, a window on a computer), with the 4 reasons
 * (shadcn RadioGroup), a note (required for « Autre ») and « Envoyer ». Signed out (or the session
 * gone meanwhile), the sign-in modal opens with `next` back to this copy (`?listing=`). Sent, a toast
 * thanks the reader; they are never told what the owner does with it.
 */
export function ReportCopy({ listingId, userId, label }: { listingId: string; userId: string | null; label: string }) {
  const t = useTranslations("book.report");
  const { openModal, pathname, params } = useOverlays();
  const track = useTrackLoading();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const id = useId();
  const noteId = `${id}-note`;
  const hintId = `${id}-hint`;

  const signIn = () =>
    openModal("login", { next: withParams(pathname, params.toString(), { modal: null, next: null, social: null, social_provider: null, listing: listingId }) });
  const left = REPORT_RULES.noteMax - Array.from(tidyReportNote(note)).length;
  const fits = reason !== null && reportNoteFits(reason, note);

  function start() {
    if (userId === null) {
      signIn();
      return;
    }
    setOpen(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason || !fits || sending) return;
    setSending(true);
    const outcome = await track(sendReport(listingId, reason, note));
    setSending(false);
    if (outcome.ok) {
      setOpen(false);
      setReason(null);
      setNote("");
      toast.success(t("sent"));
      return;
    }
    if (outcome.error === "signedOut") {
      setOpen(false);
      signIn();
      return;
    }
    toast.error(t(`errors.${outcome.error satisfies Exclude<ReportSendError, "signedOut">}`));
  }

  return (
    <>
      <Button
        variant="bare"
        type="button"
        data-slot="offer-report"
        onClick={start}
        aria-label={label}
        className={cn("inline-flex min-h-11 cursor-pointer items-center text-[12.5px] text-muted underline decoration-muted/40 underline-offset-3 hover:text-ink desktop:min-h-0 desktop:text-[13px]", focusRing)}
      >
        {t("link")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("lead")}
        closeLabel={t("close")}
        footer={
          <Button type="submit" form={`${id}-form`} variant="ink" disabled={!fits || sending} className="h-12 px-5.5 text-[15px]">
            {t("send")}
          </Button>
        }
      >
        <form id={`${id}-form`} onSubmit={submit} noValidate data-slot="report-form">
          <RadioGroup value={reason ?? ""} onValueChange={(value) => setReason(value as ReportReason)} aria-label={t("reasonLabel")} className="gap-0 border-t border-line">
            {REPORT_REASONS.map((value) => (
              <Label key={value} htmlFor={`${id}-${value}`} className="grid min-h-12 cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3 font-normal">
                <RadioGroupItem id={`${id}-${value}`} value={value} />
                <span className="text-[15px] text-ink">{t(`reasons.${value}`)}</span>
              </Label>
            ))}
          </RadioGroup>
          <Label htmlFor={noteId} className="mt-5 block text-[14px] font-semibold text-ink">
            {reason === "OTHER" ? t("noteRequired") : t("note")}
          </Label>
          <Textarea
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-describedby={hintId}
            aria-invalid={left < 0 || undefined}
            placeholder={t("placeholder")}
            className="mt-2 min-h-24 bg-surface text-[15px]"
          />
          <p id={hintId} aria-live="polite" className={left < 0 ? "mt-2 text-[13px] text-danger" : "mt-2 text-[13px] text-muted"}>
            {t("left", { count: left })}
          </p>
        </form>
      </Overlay>
    </>
  );
}
