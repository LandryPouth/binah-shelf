"use client";

import type { DeskPayout } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { unbroken, useFormat } from "@/lib/format";
import type { PayoutActionName } from "@/lib/payout-desk";
import { actionClass } from "../desk-row";
import { DeskConfirm } from "./desk-confirm";

/** The buttons of a payout: those the API offers, each asking its reason after saying what it does. */
export function PayoutActions({ item, describedBy, onDecide }: { item: DeskPayout; describedBy: string; onDecide: (action: PayoutActionName, reason: string) => void }) {
  const t = useTranslations("adminPayouts");
  const format = useFormat();
  const [asking, setAsking] = useState<PayoutActionName | null>(null);
  // Only what was not paid leaves again, or comes back to the shop.
  const values = { shop: item.shopName, amount: format.price(item.amountXaf - item.sentXaf), number: unbroken(item.numberMasked) };

  return (
    <span className="flex flex-wrap gap-2 wide:justify-end">
      {item.actions.map((action) => (
        <Button key={action} type="button" variant={action === "cancel" ? "outline" : "ink"} className={actionClass} aria-describedby={describedBy} onClick={() => setAsking(action)}>
          {t(`actions.${action}.button`)}
        </Button>
      ))}
      {asking ? (
        <DeskConfirm
          title={t(`actions.${asking}.title`, values)}
          description={t(`actions.${asking}.description`, values)}
          confirmLabel={t(`actions.${asking}.confirm`)}
          destructive={asking === "cancel"}
          onConfirm={(reason) => onDecide(asking, reason)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </span>
  );
}
