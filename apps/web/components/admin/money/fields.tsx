"use client";

import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import type { MouseEvent, Ref } from "react";
import { PRICING_REASON } from "@/lib/admin-pricing";

/** A second tap of the same spot (`detail` 2) lands on the next step's button: ignored. */
export function once(event: MouseEvent, action: () => void) {
  if (event.detail < 2) action();
}

export const fieldLabelClass = "mb-2 text-[13px] text-ink-2";

/** « Pourquoi »: the reason the journal keeps, 10 to 300 characters, for an entry as for its undo. */
export function ReasonField({ id, value, error, onChange, ref }: { id: string; value: string; error: "length" | "hidden" | null; onChange: (value: string) => void; ref?: Ref<HTMLTextAreaElement> }) {
  const t = useTranslations("ownerEntries.form");
  return (
    <div>
      <Label htmlFor={id} className={fieldLabelClass}>
        {t("why")}
      </Label>
      <Textarea
        ref={ref}
        id={id}
        value={value}
        maxLength={PRICING_REASON.max}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
      />
      <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
        {t("whyHint", PRICING_REASON)}
      </p>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[13px] text-danger">
          {error === "hidden" ? t("whyHidden") : t("whyInvalid", PRICING_REASON)}
        </p>
      ) : null}
    </div>
  );
}
