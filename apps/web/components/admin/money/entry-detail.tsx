"use client";

import type { ExpectedFee, OwnerEntries, OwnerEntry } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { Skeleton } from "@binah/ui/components/skeleton";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { pricingReasonError, tidyPricingReason } from "@/lib/admin-pricing";
import { useFormat } from "@/lib/format";
import { readExpectedFee, undoEntry } from "@/lib/owner-entries";
import { ExpectedLine } from "./entry-form";
import { once, ReasonField } from "./fields";
import { useOutcomeText } from "./outcome-text";

/** What a line is called, in the list and on its sheet: « Retrait », or the days a fee covers. */
export function useEntryLabel() {
  const t = useTranslations("ownerEntries.row");
  const format = useFormat();
  const day = (value: string) => format.calendarDay(value, { year: true });
  return (entry: OwnerEntry) => (entry.periodFrom && entry.periodTo ? t("fee", { from: day(entry.periodFrom), to: day(entry.periodTo) }) : t("withdrawal"));
}

/** « Annulé le … » and « Annule la ligne du … »: a line and its reverse name each other. */
export function EntryNotes({ entry }: { entry: OwnerEntry }) {
  const t = useTranslations("ownerEntries.row");
  const format = useFormat();
  const note = entry.undoneAt ? t("undone", { date: format.date(entry.undoneAt) }) : entry.reversesAt ? t("undoes", { date: format.date(entry.reversesAt) }) : null;
  return note ? <span className="mt-1 block text-[14px] font-medium text-accent-strong">{note}</span> : null;
}

export function useActorLabel() {
  const t = useTranslations("ownerEntries.row.actors");
  return (actor: OwnerEntry["actor"]) => {
    if (actor.type === "you") return t("you");
    if (actor.type === "system") return t("system");
    return (actor.type === "account" && actor.name) || t("deleted");
  };
}

/**
 * One line opened (story 08-16): its reason and author, for a fee how it compares with the rates, and
 * « Annuler cette ligne », a second step with its own reason. A line undone, or undoing one, has no
 * such button. Mounted for one line: the undo's id is chosen once and sent again by a retry.
 */
export function EntryDetail({
  entry,
  onRecorded,
  onGone,
  onUnanswered,
  onClose,
}: {
  entry: OwnerEntry;
  onRecorded: (entries: OwnerEntries) => void;
  onGone: () => void;
  /** An undo got no answer and the sheet steps back or closes: read the list again. */
  onUnanswered: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("ownerEntries");
  const format = useFormat();
  const label = useEntryLabel();
  const actorLabel = useActorLabel();
  const outcomeText = useOutcomeText();
  const id = useId();
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const [undoId] = useState(() => crypto.randomUUID());
  const [undoing, setUndoing] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<"length" | "hidden" | null>(null);
  const [pending, setPending] = useState(false);
  const [expected, setExpected] = useState<ExpectedFee | "failed" | null>(null);
  /** A fee that counts: one undone, or an undo, has nothing to compare. */
  const compared = entry.periodFrom && entry.periodTo && !entry.undoneAt && !entry.reversesId ? { from: entry.periodFrom, to: entry.periodTo } : null;
  const from = compared?.from;
  const to = compared?.to;

  useEffect(() => {
    if (!from || !to) return;
    let shown = true;
    void readExpectedFee(from, to).then((answer) => {
      if (shown) setExpected(answer.ok ? answer.data : "failed");
    });
    return () => {
      shown = false;
    };
  }, [from, to]);

  const amount = format.price(entry.amountXaf);
  const undoable = !entry.undoneAt && !entry.reversesId;
  /** The undo got no answer: it may be written. */
  const lost = useRef(false);

  function back() {
    if (lost.current) onUnanswered();
    setUndoing(false);
  }

  function close() {
    if (lost.current) onUnanswered();
    onClose();
  }

  async function undo() {
    if (pending) return;
    const error = pricingReasonError(reason);
    setReasonError(error);
    if (error) {
      reasonField.current?.focus();
      return;
    }
    setPending(true);
    const outcome = await undoEntry(entry.id, { id: undoId, reason: tidyPricingReason(reason) });
    setPending(false);
    if (outcome.ok) {
      toast.success(t("saved"));
      onRecorded(outcome.entries);
    } else if (outcome.error === "signedOut") onGone();
    else if (outcome.error === "refused") {
      toast.error(outcomeText(outcome.refusal));
      onGone();
    } else {
      if (outcome.error === "unanswered") lost.current = true;
      // After a lost answer, « Rien n’a été enregistré » could be false.
      toast.error(lost.current ? t("unanswered") : t("failed"));
    }
  }

  return (
    <Overlay
      open
      onOpenChange={(isOpen) => (isOpen || pending ? undefined : close())}
      title={undoing ? t("undo.title", { amount }) : label(entry)}
      closeLabel={t("row.close")}
      footer={
        undoing ? (
          <>
            <Button key="back" type="button" variant="outline" disabled={pending} onClick={(event) => once(event, back)}>
              {t("confirm.back")}
            </Button>
            <Button key="undo" type="button" disabled={pending} aria-busy={pending || undefined} onClick={(event) => once(event, undo)}>
              {t("undo.action")}
            </Button>
          </>
        ) : (
          <>
            <Button key="close" type="button" variant="outline" onClick={close}>
              {t("row.close")}
            </Button>
            {undoable ? (
              <Button key="start" type="button" onClick={(event) => once(event, () => setUndoing(true))}>
                {t("undo.action")}
              </Button>
            ) : null}
          </>
        )
      }
    >
      {undoing ? (
        <div className="flex flex-col gap-4 pb-1">
          <p className="text-[14.5px] text-ink-2">{t("undo.message")}</p>
          <ReasonField
            ref={reasonField}
            id={`${id}-reason`}
            value={reason}
            error={reasonError}
            onChange={(value) => {
              setReason(value);
              setReasonError(null);
            }}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3 pb-2">
          <p className="font-serif text-[34px] leading-none text-ink tabular-nums">{amount}</p>
          <EntryNotes entry={entry} />
          <p className="text-[15px] break-words text-ink-2">{entry.reason}</p>
          <p className="text-[13px] text-muted">
            {actorLabel(entry.actor)} · {format.dateTime(entry.createdAt)}
          </p>
          {compared ? (
            expected === null ? (
              <Skeleton className="h-10 w-full" />
            ) : expected === "failed" ? (
              <p role="alert" className="text-[14px] text-danger">
                {t("expectedFailed")}
              </p>
            ) : (
              <ExpectedLine expectedXaf={expected.expectedXaf} gapXaf={expected.gapXaf} />
            )
          ) : null}
        </div>
      )}
    </Overlay>
  );
}
