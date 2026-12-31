"use client";

import type { JournalLine, JournalPage } from "@binah/openapi-client";
import { AUDIT_KIND_NAMES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { EmptyState } from "@binah/ui/components/states";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { type Format, useFormat } from "@/lib/format";
import { percentText, RATE_FIELDS } from "@/lib/admin-pricing";
import { getOlderJournal, type JournalFilter } from "@/lib/journal";
import { routes } from "@/lib/navigation";
import { actionClass, chipClass, kindClass, rowClass } from "../desk-row";

type Translate = ReturnType<typeof useTranslations<"journal">>;

/** A code's words, or the raw code when no message names it (a code a later story forgot: its test fails first). */
function actionLabel(t: Translate, action: string): string {
  return t.has(`actions.${action}`) ? t(`actions.${action}` as "actions.SHOP_APPROVED") : action;
}

function actorLabel(t: Translate, actor: JournalLine["actor"]): string {
  if (actor.type === "account") return actor.name ?? t("actors.deleted");
  return t(`actors.${actor.type}`);
}

function subjectLabel(t: Translate, subject: JournalLine["subject"]): string | null {
  switch (subject.type) {
    case "shop":
      return subject.name ?? t("subjects.unknown");
    case "account":
      return subject.name ?? t("subjects.deleted");
    case "edition":
      return subject.name ? t("subjects.edition", { isbn: subject.name }) : t("subjects.unknown");
    case "order":
      return subject.name ? t("subjects.order", { ref: subject.name }) : t("subjects.unknown");
    case "setting":
      return t("subjects.setting");
    default:
      return null;
  }
}

/** One value by its name (a status, a city, a speciality…), else as written. */
function oneValue(t: Translate, field: string, value: string): string {
  const key = `values.${field}.${value}`;
  return t.has(key) ? t(key as "values.status.PENDING") : value;
}

/** The items of a list value (`["NEUF","OCCASION"]`, as the API writes an array), or null for any other value. */
function listItems(value: string): string[] | null {
  if (!value.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : null;
  } catch {
    return null;
  }
}

/** A time as the API writes it (`2026-12-14T09:00:00.000Z`): shown as a date and an hour, never raw (09-01, review round 2). */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/**
 * One side of « avant → après »: « vide » for nothing; a time as a date and an hour; a list item by item (a speciality by its
 * name; `fields`, the names of the fields a refused change held, each by its label); else the
 * value by its name, or as written. A rate of « Frais de service » reads in percent (story 08-12).
 */
export function valueLabel(t: Translate, field: string, value: string | null, format?: Format): string {
  if (value === null || value === "") return t("overlay.empty");
  // The rates of « Frais de service » are kept in basis points and read in percent (story 08-12).
  if (format && (RATE_FIELDS as readonly string[]).includes(field) && /^\d+$/.test(value)) return percentText(Number(value), format.locale);
  if (format && ISO_TIME.test(value)) return format.dateTime(value);
  const items = listItems(value);
  if (items === null) return oneValue(t, field, value);
  if (items.length === 0) return t("overlay.empty");
  return items.map((item) => (field === "fields" ? fieldLabel(t, item) : oneValue(t, field, item))).join(", ");
}

export function fieldLabel(t: Translate, field: string): string {
  return t.has(`fields.${field}`) ? t(`fields.${field}` as "fields.status") : field;
}

/**
 * The desk's « Journal » (story 10-02, board Admin-guichet): the chips « Tout · Boutiques · Rappels ·
 * Modération · Réglages » (the URL's `?kind=`), one row per line in the guichet's layout (the kind in
 * mono caps, the action and what it was about, the reason, who and when), « avant → après » in the
 * one Overlay on tap (a drawer on a phone, a dialog on a desktop), « Plus ancien » for the next page.
 * Lines are read only: nothing here edits or deletes one.
 */
export function JournalList({ filter, initial }: { filter: JournalFilter; initial: JournalPage }) {
  const t = useTranslations("journal");
  const format = useFormat();
  const router = useRouter();
  const pathname = usePathname();
  const [lines, setLines] = useState<JournalLine[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<JournalLine | null>(null);

  function choose(value: string) {
    if (!value) return;
    router.replace(value === "all" ? pathname : `${pathname}?kind=${value}`, { scroll: false });
  }

  async function older() {
    if (!cursor) return;
    setLoading(true);
    const outcome = await getOlderJournal(filter, cursor);
    setLoading(false);
    if (outcome.ok) {
      // A line already shown is never shown twice, whatever was written meanwhile.
      setLines((shown) => {
        const seen = new Set(shown.map((line) => line.id));
        return [...shown, ...outcome.page.items.filter((line) => !seen.has(line.id))];
      });
      setCursor(outcome.page.nextCursor);
      return;
    }
    if (outcome.error === "signedOut") router.refresh();
    else toast.error(t("olderFailed"));
  }

  const chips = (
    <ToggleGroup type="single" value={filter} onValueChange={choose} spacing={2} aria-label={t("filters.label")} className="mb-3.5 flex-wrap">
      {(["all", ...AUDIT_KIND_NAMES] as const).map((kind) => (
        <ToggleGroupItem key={kind} value={kind} variant="outline" className={chipClass}>
          {t(`filters.${kind}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  if (lines.length === 0)
    return (
      <>
        {chips}
        {filter === "all" ? (
          <EmptyState art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} className="border-t-2 border-ink" />
        ) : (
          <EmptyState level={2} label={t("emptyKind.label")} title={t("emptyKind.title")} description={t("emptyKind.description")} className="border-t-2 border-ink" />
        )}
      </>
    );

  return (
    <>
      {chips}
      <ul aria-label={t("list")} className="border-t-2 border-ink">
        {lines.map((line) => {
          const action = actionLabel(t, line.action);
          const subject = subjectLabel(t, line.subject);
          return (
            <li key={line.id} className={rowClass}>
              <span className={cn(kindClass, "text-accent-strong")}>{line.kind ? t(`kinds.${line.kind}`) : t("kinds.other")}</span>
              <span className="min-w-0">
                <span className="block text-[15.5px] leading-relaxed text-ink">
                  {action}
                  {subject ? " · " : null}
                  {subject && line.subject.type === "shop" && line.subject.openable ? (
                    <Link
                      href={`${routes.admin}?kind=shops&shop=${encodeURIComponent(line.subject.id)}`}
                      aria-label={t("openShop", { name: subject })}
                      className={cn("rounded-sm font-medium text-ink underline underline-offset-4", focusRing)}
                    >
                      {subject}
                    </Link>
                  ) : subject && line.subject.type === "order" && line.subject.disputeId ? (
                    // A dispute's line opens its dispute in « Litiges », even once decided (review 09-05 round 2).
                    <Link
                      href={`${routes.adminDisputes}/${encodeURIComponent(line.subject.disputeId)}`}
                      aria-label={t("openDispute", { ref: line.subject.name ?? subject })}
                      className={cn("rounded-sm font-medium text-ink underline underline-offset-4", focusRing)}
                    >
                      {subject}
                    </Link>
                  ) : (
                    subject
                  )}
                </span>
                {line.reason ? <span className="mt-1 block text-[14px] break-words text-ink-2">{t("reason", { reason: line.reason })}</span> : null}
                <span className="mt-1.5 block text-[13px] text-muted">{t("byline", { actor: actorLabel(t, line.actor), date: format.dateTime(line.createdAt) })}</span>
              </span>
              <span className="hidden wide:block" />
              <span className="flex wide:justify-end">
                <Button variant="outline" className={actionClass} aria-label={t("showChanges", { action })} onClick={() => setOpen(line)}>
                  {t("overlay.title")}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {cursor ? (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" className={actionClass} disabled={loading} onClick={older}>
            {loading ? t("loading") : t("older")}
          </Button>
        </div>
      ) : null}
      <Overlay
        open={open !== null}
        onOpenChange={(next) => (next ? null : setOpen(null))}
        title={t("overlay.title")}
        description={open ? actionLabel(t, open.action) : undefined}
        closeLabel={t("overlay.close")}
      >
        {open && open.changes.length > 0 ? (
          <ul className="flex flex-col gap-3 pb-2">
            {open.changes.map((change) => (
              <li key={change.field} className="text-[15px] break-words text-ink">
                {t("overlay.change", {
                  field: fieldLabel(t, change.field),
                  before: valueLabel(t, change.field, change.before, format),
                  after: valueLabel(t, change.field, change.after, format),
                })}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pb-2 text-[15px] text-muted">{t("overlay.none")}</p>
        )}
      </Overlay>
    </>
  );
}
