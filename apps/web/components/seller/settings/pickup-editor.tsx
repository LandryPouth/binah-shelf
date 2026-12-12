"use client";

import type { PickupDay } from "@binah/openapi-client";
import { DELIVERY_RULES, WEEKDAYS } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { Switch } from "@binah/ui/components/switch";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { TextField } from "@/components/auth/fields";
import { ContactWarning, useContactWarning } from "@/components/seller/contact-warning";
import { HALF_HOURS } from "@/lib/seller-delivery";
import { useFormat } from "@/lib/format";

const ACTION = "h-12 px-5.5 text-[15px]";
const TIME = "h-10 w-[104px] rounded-field border-line bg-surface px-3 text-[14px] text-ink";

type Day = { open: boolean; opensAt: number; closesAt: number };

export type PickupEditorProps = {
  open: boolean;
  note: string | null;
  hours: PickupDay[];
  busy: boolean;
  error: string | null;
  onSave: (note: string | null, hours: PickupDay[]) => void;
  onClose: () => void;
};

/** « Retrait en boutique » and the week's hours in the one Overlay (story 07-03): a switch a day, its two times. */
export function PickupEditor(props: PickupEditorProps) {
  return props.open ? <PickupForm {...props} /> : null;
}

function PickupForm({ note: savedNote, hours, busy, error, onSave, onClose }: PickupEditorProps) {
  const t = useTranslations("sellerSettings.pickup");
  const format = useFormat();
  const id = useId();
  const [note, setNote] = useState(savedNote ?? "");
  // Story 14-02: the note shows on every book page, so a phone, link, email or HTML is said while typing.
  const noteContact = useContactWarning(note);
  const [days, setDays] = useState<Day[]>(() =>
    WEEKDAYS.map((weekday) => {
      const day = hours.find((h) => h.weekday === weekday);
      return day ? { open: true, opensAt: day.opensAt, closesAt: day.closesAt } : { open: false, opensAt: 540, closesAt: 1080 };
    }),
  );
  const [invalid, setInvalid] = useState(false);
  const setDay = (index: number, next: Partial<Day>) => setDays((all) => all.map((d, i) => (i === index ? { ...d, ...next } : d)));

  const submit = () => {
    const bad = days.some((d) => d.open && d.opensAt >= d.closesAt);
    setInvalid(bad);
    if (bad) return;
    const week = WEEKDAYS.flatMap((weekday, i) => {
      const day = days[i];
      return day?.open ? [{ weekday, opensAt: day.opensAt, closesAt: day.closesAt }] : [];
    });
    onSave(note.trim() ? note.trim() : null, week);
  };

  const time = (value: number, onChange: (minutes: number) => void, label: string, choices: number[]) => (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger aria-label={label} className={TIME}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map((minutes) => (
          <SelectItem key={minutes} value={String(minutes)}>
            {format.clock(minutes)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Overlay
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t("editTitle")}
      description={t("editDescription")}
      closeLabel={t("cancel")}
      footer={
        <Button type="button" variant="ink" className={ACTION} disabled={busy} aria-busy={busy || undefined} onClick={submit}>
          {t("save")}
        </Button>
      }
    >
      <div data-slot="pickup-editor" className="flex flex-col gap-5">
        <TextField
          id={`${id}-note`}
          label={t("note")}
          value={note}
          placeholder={t("noteHint")}
          maxLength={DELIVERY_RULES.noteMax}
          invalid={noteContact !== null}
          describedBy={`${id}-note-contact`}
          onChange={(event) => setNote(event.target.value)}
        >
          <ContactWarning id={`${id}-note-contact`} reason={noteContact} />
        </TextField>
        <ul className="flex flex-col">
          {WEEKDAYS.map((weekday, i) => {
            const day = days[i] as Day;
            const name = t(`dayNames.${weekday}`);
            return (
              <li key={weekday} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2">
                <Switch id={`${id}-day-${weekday}`} checked={day.open} onCheckedChange={(open) => setDay(i, { open })} aria-label={t("open", { day: name })} />
                <Label htmlFor={`${id}-day-${weekday}`} className="w-24 text-[14.5px] text-ink">
                  {name}
                </Label>
                {day.open ? (
                  <span className="flex items-center gap-2">
                    {time(day.opensAt, (opensAt) => setDay(i, { opensAt }), `${t("opensAt")} · ${name}`, HALF_HOURS.slice(0, -1))}
                    <span aria-hidden="true" className="text-muted">
                      –
                    </span>
                    {time(day.closesAt, (closesAt) => setDay(i, { closesAt }), `${t("closesAt")} · ${name}`, HALF_HOURS.slice(1))}
                  </span>
                ) : (
                  <span className="text-[14px] text-muted">{t("closed")}</span>
                )}
              </li>
            );
          })}
        </ul>
        {invalid ? (
          <p role="alert" className="text-[13.5px] text-destructive">
            {t("hoursInvalid")}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-[13.5px] text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </Overlay>
  );
}
