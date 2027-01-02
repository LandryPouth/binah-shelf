"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { PRICING_REASON, pricingReasonError, tidyPricingReason } from "@/lib/admin-pricing";

/**
 * One action of the desk's money and its reason (10 to 300 characters, journaled): the dialog says
 * what will happen before it does.
 */
export function DeskConfirm({
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminPayouts.confirm");
  const [open, setOpen] = useState(true);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<"length" | "hidden" | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={title}
      description={description}
      cancelLabel={t("back")}
      confirmLabel={confirmLabel}
      destructive={destructive}
      onConfirm={() => {
        const found = pricingReasonError(reason);
        if (found) {
          setError(found);
          field.current?.focus();
          return false;
        }
        onConfirm(tidyPricingReason(reason));
        return true;
      }}
    >
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {t("reason", PRICING_REASON)}
      </Label>
      <Textarea
        ref={field}
        id={id}
        value={reason}
        maxLength={PRICING_REASON.max}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          setReason(event.target.value);
          setError(null);
        }}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13.5px] text-destructive">
          {error === "hidden" ? t("reasonHidden") : t("reasonInvalid", PRICING_REASON)}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
