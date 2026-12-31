"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { OrangeConsent } from "@/components/payments/orange-consent";
import { useSecondsUntil } from "@/components/payments/use-seconds-until";
import { useFormat } from "@/lib/format";
import { doualaTime } from "@/lib/orders";
import { type OtherRequest, type PayBy, unbroken } from "@/lib/payments";

/**
 * The last thing asked, kept while its overlay closes: it stays mounted, closed, so the focus goes
 * back to the element that opened it. `opened` runs when something new is asked.
 */
function useLast<T>(ask: T | null, opened?: () => void): T | null {
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) {
    setLast(ask);
    opened?.();
  }
  return ask ?? last;
}

/** The words' `<b>`: the number, the amount and the order's reference, never cut across two lines. */
export const bold = (chunks: ReactNode) => <b className="font-medium whitespace-nowrap text-ink">{chunks}</b>;

/**
 * What the overlay says before a request is sent again (story 08-11). `here`: asked by « Payer quand
 * même » on the payment page, where an Orange payer ticks the box; elsewhere the sheet's box is
 * ticked already and `by` holds it.
 */
export type ConfirmAsk = { kind: "confirm"; by: PayBy; amountXaf: number; other: OtherRequest | null; here: boolean };

/** « Envoyer une nouvelle demande ? »: the other order's request named if there is one, else this order's refusal. */
export function ConfirmPayment({ ask, onClose, onConfirm }: { ask: ConfirmAsk | null; onClose: () => void; onConfirm: (by: PayBy) => void }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const [consent, setConsent] = useState(false);
  const [missing, setMissing] = useState(false);
  // Another opening is another consent.
  const shown = useLast(ask, () => {
    setConsent(false);
    setMissing(false);
  });
  if (!shown) return null;

  const boxed = shown.here && shown.by.operator === "ORANGE";
  const values = { amount: format.price(shown.amountXaf), number: unbroken(shown.by.msisdn), ref: shown.other?.orderRef ?? "", b: bold };
  // Another order's request wins over this order's own refusal.
  const words = !shown.other ? t.rich("duplicate.confirmHere", values) : shown.other.state === "RECEIVED" ? t.rich("duplicate.confirmReceived", values) : t.rich("duplicate.confirmOpen", values);
  function confirm() {
    if (!ask) return;
    if (boxed && !consent) {
      setMissing(true);
      document.getElementById("confirm-payment-consent")?.focus();
      return false;
    }
    onConfirm({ ...ask.by, ...(boxed ? { consent } : {}), confirmDuplicate: true, ...(ask.other ? { confirmOther: ask.other } : {}) });
  }

  return (
    <AlertOverlay
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("duplicate.confirmTitle")}
      description={words}
      cancelLabel={t("duplicate.cancel")}
      confirmLabel={t("pay", { total: format.price(shown.amountXaf) })}
      onConfirm={confirm}
    >
      {boxed ? (
        <OrangeConsent
          id="confirm-payment-consent"
          msisdn={shown.by.msisdn}
          checked={consent}
          onCheckedChange={(checked) => {
            setConsent(checked);
            setMissing(false);
          }}
          missing={missing}
        />
      ) : null}
    </AlertOverlay>
  );
}

/**
 * « Un paiement identique est en cours » (story 08-11): another order's request of less than 10 minutes,
 * nothing was sent. Unless `payableAfterWait`, this order's reservation ends too soon to wait for it.
 * `orangeUntil`: the phone's time after which another number can only be an MTN one.
 */
export type HeldAsk = { kind: "held"; msisdn: string; amountXaf: number; other: OtherRequest; secondsLeft: number; payableAfterWait: boolean; holdExpiresAt: string; orangeUntil: number | null };

export function HeldPayment({ ask, onClose, onFollow, onOtherNumber }: { ask: HeldAsk | null; onClose: () => void; onFollow: (orderRef: string) => void; onOtherNumber: () => void }) {
  const t = useTranslations("orders.payment");
  const format = useFormat();
  const shown = useLast(ask);
  const orange = useSecondsUntil(shown?.orangeUntil ?? null);
  if (!shown) return null;
  const values = { amount: format.price(shown.amountXaf), number: unbroken(shown.msisdn), ref: shown.other.orderRef, b: bold };
  return (
    <AlertOverlay
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("duplicate.heldTitle")}
      description={
        shown.payableAfterWait
          ? t.rich("duplicate.held", { ...values, minutes: Math.max(1, Math.ceil(shown.secondsLeft / 60)) })
          : t.rich("duplicate.heldLate", { ...values, time: doualaTime(shown.holdExpiresAt, format.locale), network: orange === 0 ? "mtn" : "any" })
      }
      cancelLabel={t("close")}
      alternative={{ label: t("duplicate.other"), onSelect: onOtherNumber }}
      confirmLabel={t("duplicate.follow")}
      onConfirm={() => onFollow(shown.other.orderRef)}
    />
  );
}
