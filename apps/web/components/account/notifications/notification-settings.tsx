"use client";

import { Button } from "@binah/ui/components/button";
import { ErrorState } from "@binah/ui/components/states";
import { Switch } from "@binah/ui/components/switch";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { PhoneCodeStep } from "@/components/onboarding/phone-code-step";
import { useRouter } from "@/i18n/navigation";
import {
  activeCount,
  consentHolds,
  consentToNotifications,
  fetchMyNotifications,
  type MyNotifications,
  type NotificationsOutcome,
  setNotificationKind,
  withdrawNotifications,
} from "@/lib/notifications-client";

/** The two Phase 2 lines of the board: shown, always off, never switchable. */
const LATER = ["follow", "events"] as const;

const ghostLink =
  "inline-flex min-h-11 cursor-pointer items-center bg-transparent p-0 text-sm font-medium text-ink underline underline-offset-3 hover:text-accent-strong focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-disabled:cursor-default aria-disabled:opacity-50";

type Props = {
  /** null: the section could not be read (its error state). */
  value: MyNotifications | null;
  onChange: (next: MyNotifications) => void;
  /** The account's email is confirmed: a code may leave (the API says 403 otherwise). */
  emailVerified: boolean;
  /** The drawer of « Mon compte » mobile (board Compte-notifs-mobile): tighter rows. */
  compact?: boolean;
};

/**
 * « Ce qu'on vous envoie » (story 11-03, boards Compte and Compte-notifs-mobile): the WhatsApp
 * number with « Changer » (epic 03's code step), the yes for it, the four switches and the two
 * Phase 2 lines, off. Nothing is sent without a yes for the current number: until then the
 * switches are off and disabled. A « STOP » sent on WhatsApp shows, with the only way back.
 */
export function NotificationSettings({ value, onChange, emailVerified, compact }: Props) {
  const t = useTranslations("notificationPrefs");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const stopId = useId();

  if (!value)
    return (
      <ErrorState
        level={2}
        title={t("errors.load")}
        retry={{ label: t("errors.retry"), onClick: () => router.refresh() }}
        className="border-t-0 pt-2 pb-2"
      />
    );

  const holds = consentHolds(value);
  const number = value.phone?.phoneMasked ?? value.consent?.phoneMasked ?? null;
  const switchable = holds && !value.optedOut && !busy;

  async function apply(change: () => Promise<NotificationsOutcome>, success?: string) {
    if (busy) return false;
    setBusy(true);
    const outcome = await change();
    setBusy(false);
    if (outcome.ok) {
      onChange(outcome.notifications);
      if (success) toast.success(success);
      return true;
    }
    if (outcome.error === "signedOut") router.refresh();
    else if (outcome.error === "changed") {
      // Another number verified since this page was read: show it, the yes is asked again for it.
      toast.error(t("errors.changed"));
      const fresh = await fetchMyNotifications();
      if (fresh.ok) onChange(fresh.notifications);
    } else toast.error(outcome.error === "notVerified" ? t("errors.notVerified") : t("errors.failed"));
    return false;
  }

  async function verified(phone: string | null) {
    // Null: « Changer de numéro » inside the step itself; the step stays open.
    if (!phone) return;
    if (await apply(() => fetchMyNotifications())) setEditing(false);
  }

  const numberMark = (masked: string) => () => <b className="font-mono font-medium whitespace-nowrap">{masked}</b>;

  return (
    <div data-slot="notification-settings">
      {value.optedOut && number ? (
        <SettingRow
          compact={compact}
          title={t("stop.title")}
          hint={t("stop.hint")}
          action={
            <Button variant="bare" type="button" className={ghostLink} aria-expanded={stopOpen} aria-controls={stopId} onClick={() => setStopOpen((open) => !open)}>
              {t("stop.reactivate")}
            </Button>
          }
        >
          {stopOpen ? (
            <p id={stopId} className="mt-2 text-[13.5px] text-ink-2">
              {t.rich("stop.dialogBody", { number: numberMark(number) })}
            </p>
          ) : null}
        </SettingRow>
      ) : null}

      {editing ? (
        <div className={cn("border-b border-line", compact ? "py-3.5" : "py-4.5")}>
          <PhoneCodeStep purpose="reader" onVerified={verified} disabled={!emailVerified} />
          <Button variant="bare" type="button" className={cn(ghostLink, "mt-2")} onClick={() => setEditing(false)}>
            {t("cancel")}
          </Button>
        </div>
      ) : (
        <SettingRow
          compact={compact}
          title={t("number")}
          hint={number ? <span className="font-mono">{number}</span> : t("noNumber")}
          action={
            <Button
              variant="bare"
              type="button"
              className={ghostLink}
              aria-label={value.phone || holds ? t("changeLabel") : undefined}
              onClick={() => setEditing(true)}
            >
              {/* A yes that holds is a number in use, even once its 30-day verification is purged. */}
              {value.phone || holds ? t("change") : t("confirmNumber")}
            </Button>
          }
        />
      )}

      {value.phone && !holds && !editing ? (
        <div className={cn("border-b border-line", compact ? "py-3.5" : "py-4.5")}>
          <p className="text-[14.5px] text-ink">
            {value.consent
              ? t.rich("consent.changed", { number: numberMark(value.phone.phoneMasked) })
              : t.rich("consent.ask", { number: numberMark(value.phone.phoneMasked) })}
          </p>
          <p className="mt-1 text-[13px] text-muted">{t("consent.hint")}</p>
          <Button
            type="button"
            variant="ink"
            className="mt-3 h-11.5 px-5.5"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => apply(() => consentToNotifications(value.phone!.verifiedAt), t("consent.accepted"))}
          >
            {t("consent.accept")}
          </Button>
        </div>
      ) : null}

      {value.kinds.map(({ kind, enabled }) => (
        <KindRow
          key={kind}
          compact={compact}
          title={t(`kinds.${kind}.title`)}
          hint={t(`kinds.${kind}.hint`)}
          checked={holds && enabled}
          disabled={!switchable}
          onCheckedChange={(next) => apply(() => setNotificationKind(kind, next))}
        />
      ))}
      {LATER.map((line) => (
        <KindRow key={line} compact={compact} title={t(`later.${line}.title`)} hint={t(`later.${line}.hint`)} checked={false} disabled />
      ))}

      {value.consent ? (
        // Apart from the switches (review 11-03): a tap meant for the last switch never stops everything.
        <Button
          variant="bare"
          type="button"
          className={cn(ghostLink, "mt-6 text-danger")}
          aria-disabled={busy || undefined}
          onClick={() => apply(() => withdrawNotifications(), t("withdraw.done"))}
        >
          {t("withdraw.action")}
        </Button>
      ) : null}
    </div>
  );
}

/** The hint of « Ce qu'on vous envoie » in « Mon compte » mobile: « 4 alertes actives sur 4 », or what is missing. */
export function useNotificationsSummary(value: MyNotifications | null): string | undefined {
  const t = useTranslations("notificationPrefs");
  if (!value) return undefined;
  if (value.optedOut && consentHolds(value)) return t("summaryStopped");
  if (!value.phone && !consentHolds(value)) return t("summaryNoNumber");
  return t("summary", { count: activeCount(value), total: value.kinds.length });
}

/** A line of the section (`.row` of board Compte, `.nrow` of the drawer): what, a grey hint, its action. */
function SettingRow({
  title,
  hint,
  action,
  compact,
  children,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("border-b border-line", compact ? "py-3.5" : "py-4.5")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <span className="min-w-0">
          <b className={cn("block", compact ? "font-medium" : "font-semibold")}>{title}</b>
          {hint ? <small className={cn("block break-words text-muted", compact ? "text-[12.5px]" : "mt-0.75 text-[13px]")}>{hint}</small> : null}
        </span>
        {action}
      </div>
      {children}
    </div>
  );
}

function KindRow({
  title,
  hint,
  checked,
  disabled,
  onCheckedChange,
  compact,
}: {
  title: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange?: (next: boolean) => void;
  compact?: boolean;
}) {
  const hintId = useId();
  return (
    <SettingRow
      compact={compact}
      title={title}
      hint={<span id={hintId}>{hint}</span>}
      action={<Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} aria-label={title} aria-describedby={hintId} />}
    />
  );
}
