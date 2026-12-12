"use client";

import type { OrdersPause } from "@binah/openapi-client";
import { DELIVERY_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import { ContactWarning, useContactWarning } from "@/components/seller/contact-warning";
import { daysFrom, pauseValid } from "@/lib/seller-delivery";

const ACTION = "h-12 px-5.5 text-[15px]";

export type PauseEditorProps = {
  open: boolean;
  pause: OrdersPause | null;
  /** Today in Douala, « YYYY-MM-DD ». */
  today: string;
  /** « 26 déc. » */
  formatDay: (date: string) => string;
  busy: boolean;
  error: string | null;
  onSave: (pause: OrdersPause | null) => void;
  onClose: () => void;
};

/**
 * « Fermeture exceptionnelle » (story 07-03): two days among the next 60 (a Select, never the
 * browser's date picker), an optional note; « Rouvrir les commandes » lifts a pause.
 */
export function PauseEditor(props: PauseEditorProps) {
  return props.open ? <PauseForm {...props} /> : null;
}

function PauseForm({ pause, today, formatDay, busy, error, onSave, onClose }: PauseEditorProps) {
  const t = useTranslations("sellerSettings.pause");
  const id = useId();
  const days = daysFrom(today, DELIVERY_RULES.pauseDaysMax);
  // A pause already running keeps its first day, even if it is before today.
  const fromChoices = pause && pause.from < today ? [pause.from, ...days] : days;
  const [from, setFrom] = useState(pause?.from ?? today);
  const [until, setUntil] = useState(pause?.until ?? today);
  const [note, setNote] = useState(pause?.note ?? "");
  // Story 14-02: a phone, link, email or HTML in the note is said while typing.
  const noteContact = useContactWarning(note);
  const [invalid, setInvalid] = useState(false);

  const submit = () => {
    const ok = pauseValid(from, until, today);
    setInvalid(!ok);
    if (ok) onSave({ from, until, note: note.trim() ? note.trim() : null });
  };

  const day = (value: string, onChange: (date: string) => void, label: string, choices: string[]) => (
    <div>
      <Label htmlFor={`${id}-${label}`} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={`${id}-${label}`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((date) => (
            <SelectItem key={date} value={date}>
              {formatDay(date)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Overlay
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t("editTitle")}
      description={t("editDescription")}
      closeLabel={t("cancel")}
      footer={
        <>
          {pause ? (
            <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => onSave(null)}>
              {t("lift")}
            </Button>
          ) : null}
          <Button type="button" variant="ink" className={ACTION} disabled={busy} aria-busy={busy || undefined} onClick={submit}>
            {t("save")}
          </Button>
        </>
      }
    >
      <div data-slot="pause-editor" className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3">
          {day(from, setFrom, t("from"), fromChoices)}
          {day(until, setUntil, t("until"), days)}
        </div>
        <TextField
          id={`${id}-note`}
          label={t("note")}
          value={note}
          maxLength={DELIVERY_RULES.noteMax}
          invalid={noteContact !== null}
          describedBy={`${id}-note-contact`}
          onChange={(event) => setNote(event.target.value)}
        >
          <ContactWarning id={`${id}-note-contact`} reason={noteContact} />
        </TextField>
        {invalid ? (
          <p role="alert" className="text-[13.5px] text-destructive">
            {t("invalid")}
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
