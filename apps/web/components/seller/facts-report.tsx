"use client";

import type { FactName } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { ContactWarning, useContactText, useContactWarning } from "@/components/seller/contact-warning";
import { reportFacts } from "@/lib/isbn-facts";
import type { ContactReason } from "@/lib/plain-text-guard";

/** A shop's note on a report, at most (the API's `REPORT_NOTE_MAX`). */
const NOTE_MAX = 300;

/**
 * « Signaler une erreur » (story 15-07): the facts of the ISBN the seller finds wrong, one
 * Checkbox per fact shown, an optional note, « Envoyer ». The owner corrects them on the guichet;
 * meanwhile the seller still publishes with the facts as they are.
 */
export function FactsReport({ isbn, facts }: { isbn: string; facts: FactName[] }) {
  const t = useTranslations("isbnFirst.report");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<FactName[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const contact = useContactWarning(note, true);
  const contactText = useContactText();

  const toggle = (name: FactName, checked: boolean) => setFields((current) => (checked ? [...current, name] : current.filter((field) => field !== name)));
  const send = async () => {
    setBusy(true);
    setError(null);
    const outcome = await reportFacts(isbn, fields, note);
    setBusy(false);
    if (outcome.ok) {
      setOpen(false);
      setFields([]);
      setNote("");
      toast.success(t("sent"));
      return;
    }
    if (outcome.error === "contact") setError(contactText(outcome.reason as ContactReason));
    else setError(t(`errors.${outcome.error}`));
  };

  return (
    <>
      <Button type="button" variant="link" className="h-auto px-0 py-1 text-[13px]" onClick={() => setOpen(true)}>
        {t("open")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        closeLabel={t("close")}
        title={t("title")}
        description={t("description")}
        footer={
          <div className="flex w-full flex-col gap-2.5 desktop:flex-row-reverse">
            <Button type="button" variant="ink" disabled={busy || fields.length === 0 || Boolean(contact)} onClick={() => void send()} className="h-12 w-full text-[15px] desktop:w-auto">
              {t("send")}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="h-12 w-full text-[15px] desktop:w-auto">
              {t("cancel")}
            </Button>
          </div>
        }
      >
        <FieldSet className="mt-2 block min-w-0 gap-0">
          <FieldLegend className="mb-3 text-[14.5px] font-medium text-ink">{t("question")}</FieldLegend>
          <div className="flex flex-col gap-1">
            {facts.map((name) => (
              <div key={name} className="flex min-h-11 items-center gap-3">
                <Checkbox id={`${id}-${name}`} checked={fields.includes(name)} onCheckedChange={(checked) => toggle(name, checked === true)} />
                <Label htmlFor={`${id}-${name}`} className="text-[15px] text-ink">
                  {t(`fields.${name}`)}
                </Label>
              </div>
            ))}
          </div>
        </FieldSet>
        <div className="mt-4">
          <Label htmlFor={`${id}-note`} className="mb-2 text-[13px] text-ink-2">
            {t("note")}
          </Label>
          <Textarea
            id={`${id}-note`}
            value={note}
            maxLength={NOTE_MAX}
            onChange={(event) => setNote(event.target.value)}
            aria-invalid={Boolean(contact) || undefined}
            aria-describedby={`${id}-note-warning`}
            className="min-h-24"
          />
          <ContactWarning id={`${id}-note-warning`} reason={contact} />
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        ) : null}
      </Overlay>
    </>
  );
}
