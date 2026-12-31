"use client";

import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { unbroken } from "@/lib/payments";

/**
 * What an Orange payer accepts before anything is sent (story 08-02), naming the number that must
 * dial: in « Payer avec » and in « Payer quand même » (08-11). `missing`: they tried without it.
 */
export function OrangeConsent({ id, msisdn, checked, onCheckedChange, missing, alertRef, className }: { id: string; msisdn: string | null; checked: boolean; onCheckedChange: (checked: boolean) => void; missing: boolean; alertRef?: Ref<HTMLParagraphElement>; className?: string }) {
  const t = useTranslations("orders.payment");
  const tOrders = useTranslations("orders");
  return (
    <div data-slot="orange-consent" className={className}>
      <p className="text-[14px] text-ink-2">{t("orangeNotice")}</p>
      <Label htmlFor={id} className="mt-3 flex cursor-pointer items-start gap-3 py-2 font-normal">
        <Checkbox id={id} checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} className="mt-0.5 size-5" />
        <span className="text-[14px] leading-[1.45] text-ink">{msisdn ? t("consentNumber", { number: unbroken(msisdn) }) : t("consent")}</span>
      </Label>
      {missing ? (
        <p role="alert" ref={alertRef} className="mt-1 text-[13px] text-destructive">
          {tOrders("refused.PAYMENT_CONSENT_REQUIRED")}
        </p>
      ) : null}
    </div>
  );
}
