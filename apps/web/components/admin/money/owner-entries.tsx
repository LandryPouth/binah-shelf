"use client";

import type { OwnerEntries, OwnerEntry } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { readOwnerEntries } from "@/lib/owner-entries";
import { actionClass, kindClass, rowClass } from "../desk-row";
import { EntryDetail, EntryNotes, useActorLabel, useEntryLabel } from "./entry-detail";
import { EntryForm, type EntryKind } from "./entry-form";

/**
 * « Frais et retraits » (story 08-16, rows as on board Admin-guichet): « à vous », the two forms, then
 * the lines newest first, each opening its sheet on tap. The figures are the API's: every write
 * answers the first page again, and nothing is added up here.
 */
export function OwnerEntriesPanel({ initial }: { initial: OwnerEntries }) {
  const t = useTranslations("ownerEntries");
  const format = useFormat();
  const router = useRouter();
  const label = useEntryLabel();
  const actorLabel = useActorLabel();
  const id = useId();
  const [entries, setEntries] = useState(initial);
  const [form, setForm] = useState<EntryKind | null>(null);
  const [open, setOpen] = useState<OwnerEntry | null>(null);
  const [loading, setLoading] = useState(false);
  /** The list could not be read again: what is shown may miss a line. */
  const [stale, setStale] = useState(false);
  /** Which list is the latest: a read answered after a newer one is dropped. */
  const version = useRef(0);

  function close() {
    setForm(null);
    setOpen(null);
  }

  function show(next: OwnerEntries) {
    version.current += 1;
    setStale(false);
    setEntries(next);
  }

  function recorded(next: OwnerEntries) {
    show(next);
    close();
  }

  /** The first page again. When it cannot be read the page says so, and the gate answers if the session is gone. */
  async function reread() {
    const asked = ++version.current;
    const answer = await readOwnerEntries();
    if (asked !== version.current) return;
    if (answer.ok) show(answer.data);
    else {
      setStale(true);
      router.refresh();
    }
  }

  /** The list moved under the form, or the session is gone. */
  function gone() {
    close();
    void reread();
  }

  async function older() {
    if (!entries.nextCursor) return;
    setLoading(true);
    const asked = version.current;
    const answer = await readOwnerEntries(entries.nextCursor);
    setLoading(false);
    // A newer list since: these figures are old, and the line that moved page would be skipped.
    if (asked !== version.current) return;
    if (answer.ok) {
      // A line already shown is never shown twice, whatever was written meanwhile.
      setEntries((shown) => {
        const seen = new Set(shown.items.map((item) => item.id));
        return { ...answer.data, items: [...shown.items, ...answer.data.items.filter((item) => !seen.has(item.id))] };
      });
    } else if (answer.error === "signedOut") router.refresh();
    else toast.error(t("olderFailed"));
  }

  return (
    <div className="flex flex-col gap-8 desktop:gap-10">
      <div className="flex flex-col gap-4 border-t border-line pt-6">
        <p className="font-serif text-[34px] leading-tight text-ink tabular-nums desktop:text-[40px]">{t("yourShare", { amount: format.price(entries.yourShareXaf) })}</p>
        {entries.shortXaf > 0 ? <p className="text-[14.5px] text-danger">{t("short", { amount: format.price(entries.shortXaf) })}</p> : null}
        <div className="flex flex-col gap-2.5 desktop:flex-row">
          <Button type="button" className="h-11.5 px-5.5" onClick={() => setForm("WITHDRAWAL")}>
            {t("recordWithdrawal")}
          </Button>
          <Button type="button" variant="outline" className="h-11.5 px-5.5" onClick={() => setForm("FEE")}>
            {t("recordFee")}
          </Button>
        </div>
      </div>

      {stale ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-[14.5px] text-danger">
            {t("stale")}
          </p>
          <Button type="button" variant="outline" className="h-11 px-5" onClick={() => void reread()}>
            {t("reread")}
          </Button>
        </div>
      ) : null}

      {entries.items.length === 0 ? (
        <p className="border-t-2 border-ink pt-5 text-[15px] text-muted">{t("empty")}</p>
      ) : (
        <ul aria-label={t("list")} className="border-t-2 border-ink">
          {entries.items.map((entry) => (
            <li key={entry.id} className={rowClass}>
              <span className={cn(kindClass, "text-muted")}>{format.date(entry.createdAt)}</span>
              <span className="min-w-0">
                <span id={`${id}-${entry.id}`} className="block text-[15.5px] leading-relaxed text-ink">
                  {label(entry)}
                </span>
                <EntryNotes entry={entry} />
                <span className="mt-1 block text-[14px] break-words text-ink-2">{entry.reason}</span>
                <span className="mt-1.5 block text-[13px] text-muted">{actorLabel(entry.actor)}</span>
              </span>
              <span className={cn("font-mono text-[15px] whitespace-nowrap tabular-nums wide:text-right", entry.undoneAt || entry.reversesId ? "text-muted line-through" : "text-ink")}>
                {format.price(entry.amountXaf)}
              </span>
              <span className="flex wide:justify-end">
                <Button type="button" variant="outline" className={actionClass} aria-describedby={`${id}-${entry.id}`} onClick={() => setOpen(entry)}>
                  {t("row.open")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {entries.nextCursor ? (
        <Button type="button" variant="outline" className="h-11 self-start px-5" disabled={loading} aria-busy={loading || undefined} onClick={older}>
          {t("older")}
        </Button>
      ) : null}

      {form ? (
        <EntryForm
          kind={form}
          lastOverDay={entries.lastOverDay}
          firstUncoveredDay={entries.firstUncoveredDay}
          feesNotRecordedSince={entries.feesNotRecordedSince}
          onRecorded={recorded}
          onGone={gone}
          onUnanswered={() => void reread()}
          onClose={close}
        />
      ) : null}
      {open ? (
        <EntryDetail
          // The line as the list reads it now: undone meanwhile, its sheet says so.
          entry={entries.items.find((item) => item.id === open.id) ?? open}
          onRecorded={recorded}
          onGone={gone}
          onUnanswered={() => void reread()}
          onClose={close}
        />
      ) : null}
    </div>
  );
}
