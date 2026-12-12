"use client";

import type { TranslationOverview } from "@binah/openapi-client";
import { Badge } from "@binah/ui/components/badge";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Switch } from "@binah/ui/components/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@binah/ui/components/table";
import { Textarea } from "@binah/ui/components/textarea";
import { useRouter } from "@/i18n/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { SWITCH_REASON, setTranslationSwitch, switchReasonFits } from "@/lib/admin-translation";

/** Dates of the desk read in the platform's country; the register's days are UTC. */
const TIME_ZONE = "Africa/Douala";
const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

type State = "on" | "off" | "unconfigured";

/**
 * The owner's switch of machine translation and what it costs (story 12-05, R8). Turning it on
 * or off asks for a reason in the shared Overlay (a dialog on desktop, a bottom drawer on a
 * phone); the journal keeps it. With no provider configured the switch cannot be turned on, but one left on can still be turned off.
 */
export function TranslationPanel({ initial }: { initial: TranslationOverview }) {
  const t = useTranslations("adminTranslation");
  const format = useFormatter();
  const router = useRouter();
  const id = useId();
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const [overview, setOverview] = useState(initial);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const [pending, setPending] = useState(false);

  const state: State = !overview.configured ? "unconfigured" : overview.enabled ? "on" : "off";
  const number = (value: number) => format.number(value);
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });

  function close() {
    setAsking(null);
    setReason("");
    setReasonError(false);
  }

  async function confirm() {
    if (asking === null || pending) return;
    if (!switchReasonFits(reason)) {
      setReasonError(true);
      reasonField.current?.focus();
      return;
    }
    setPending(true);
    const outcome = await setTranslationSwitch(asking, reason);
    setPending(false);
    if (!outcome.ok) {
      toast.error(t(`errors.${outcome.error}`));
      return;
    }
    setOverview(outcome.overview);
    toast.success(outcome.overview.enabled ? t("switch.turnedOn") : t("switch.turnedOff"));
    close();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-10 desktop:gap-12">
      <section aria-labelledby={`${id}-switch`} className="flex flex-col gap-4 border-t border-line pt-6">
        <h2 id={`${id}-switch`} className={sectionTitle}>
          {t("switch.title")}
        </h2>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Switch
            id={`${id}-toggle`}
            checked={overview.enabled}
            disabled={pending || (!overview.configured && !overview.enabled)}
            aria-describedby={`${id}-state`}
            onCheckedChange={(next) => setAsking(next)}
          />
          <Label htmlFor={`${id}-toggle`} className="text-[15px] font-normal text-ink">
            {t("switch.label")}
          </Label>
          <Badge id={`${id}-state`} variant={state === "on" ? "default" : "secondary"}>
            {t(`state.${state}`)}
          </Badge>
        </div>
        {state === "unconfigured" ? <p className="text-[14px] text-muted">{t("switch.noKey")}</p> : null}
        {overview.changedAt ? <p className="text-[13px] text-muted">{t("switch.changedAt", { date: date(overview.changedAt) })}</p> : null}
      </section>

      <section aria-labelledby={`${id}-costs`} className="flex flex-col gap-6 border-t border-line pt-6">
        <h2 id={`${id}-costs`} className={sectionTitle}>
          {t("costs.title")}
        </h2>
        <div className="grid gap-6 desktop:grid-cols-2 desktop:gap-10">
          <Meter label={t("costs.month")} used={overview.monthBilledCharacters} budget={overview.monthlyBudget} text={t("costs.of", { used: number(overview.monthBilledCharacters), budget: number(overview.monthlyBudget) })} />
          <Meter label={t("costs.today")} used={overview.todayBilledCharacters} budget={overview.dailyBudget} text={t("costs.of", { used: number(overview.todayBilledCharacters), budget: number(overview.dailyBudget) })} />
        </div>
        <p className="text-[13px] text-muted">{t("costs.shopBudget", { budget: number(overview.shopDailyBudget) })}</p>
      </section>

      <section aria-labelledby={`${id}-shops`} className="flex flex-col gap-4 border-t border-line pt-6">
        <h2 id={`${id}-shops`} className={sectionTitle}>
          {t("shops.title")}
        </h2>
        {overview.topShopsToday.length === 0 ? (
          <p className="text-[14.5px] text-muted">{t("shops.empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("shops.shop")}</TableHead>
                <TableHead className="text-right">{t("shops.characters")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Read-only and ordered by the server; two shops may share a name, and no id is sent. */}
              {overview.topShopsToday.map((shop, rank) => (
                <TableRow key={`${rank}-${shop.shopName}`}>
                  <TableCell className="text-ink">{shop.shopName}</TableCell>
                  <TableCell className="text-right tabular-nums">{number(shop.billedCharacters)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section aria-labelledby={`${id}-circuit`} className="flex flex-col gap-3 border-t border-line pt-6">
        <h2 id={`${id}-circuit`} className={sectionTitle}>
          {t("circuit.title")}
        </h2>
        <p className="text-[15px] text-ink">
          {overview.circuit.open && overview.circuit.until
            ? overview.circuit.reason === "quota"
              ? t("circuit.quota", { date: date(overview.circuit.until) })
              : t("circuit.failures", { date: date(overview.circuit.until) })
            : t("circuit.closed")}
        </p>
      </section>

      <Overlay
        open={asking !== null}
        onOpenChange={(open) => !open && close()}
        title={asking ? t("confirm.onTitle") : t("confirm.offTitle")}
        description={asking ? t("confirm.onDescription") : t("confirm.offDescription")}
        closeLabel={t("confirm.cancel")}
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              {t("confirm.cancel")}
            </Button>
            <Button type="button" variant={asking ? "default" : "destructive"} disabled={pending} onClick={confirm}>
              {asking ? t("confirm.on") : t("confirm.off")}
            </Button>
          </>
        }
      >
        <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
          {t("confirm.reason")}
        </Label>
        <Textarea
          ref={reasonField}
          id={`${id}-reason`}
          value={reason}
          maxLength={SWITCH_REASON.max}
          rows={3}
          aria-invalid={reasonError || undefined}
          aria-describedby={`${id}-reason-hint${reasonError ? ` ${id}-reason-error` : ""}`}
          onChange={(event) => {
            setReason(event.target.value);
            setReasonError(false);
          }}
          className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
        />
        <p id={`${id}-reason-hint`} className="mt-1.5 text-[12.5px] text-muted">
          {t("confirm.reasonHint", { min: SWITCH_REASON.min, max: SWITCH_REASON.max })}
        </p>
        {reasonError ? (
          <p id={`${id}-reason-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
            {t("confirm.reasonShort", { min: SWITCH_REASON.min })}
          </p>
        ) : null}
      </Overlay>
    </div>
  );
}

/** A budget's bar: what is used of it, full (and red) past it. */
function Meter({ label, used, budget, text }: { label: string; used: number; budget: number; text: string }) {
  const share = budget > 0 ? Math.min(used / budget, 1) : 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[14px] text-ink-2">{label}</p>
      {/* The browser's <meter> is a native element (ui rules): a drawn bar with the meter role instead. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={budget} aria-valuenow={Math.min(used, budget)} aria-valuetext={text} className="h-2.5 w-full overflow-hidden rounded-full bg-mist">
        <div className={used >= budget ? "h-full bg-danger" : "h-full bg-accent"} style={{ width: `${share * 100}%` }} />
      </div>
      <p className="font-serif text-[22px] text-ink tabular-nums">{text}</p>
    </div>
  );
}
