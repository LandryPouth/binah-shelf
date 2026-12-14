"use client";

import type { OwnerOrder } from "@binah/openapi-client";
import { ORDER_HANDOVER_RULES } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { confirmHandover, handoverReasonFits } from "@/lib/admin-orders";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { statusKey } from "@/lib/orders";

/**
 * One order as the owner reads it (story 09-03, row style of board Admin-litige): its status, shop,
 * books and total, never the code nor the reader's contact. While it is ready, « Confirmer la
 * remise » asks a reason (10–300 characters) in an AlertOverlay (a bottom drawer on a phone): the
 * order is then handed over by Binah Shelf, the reason in the journal.
 */
export function OwnerOrderView({ order }: { order: OwnerOrder }) {
  const t = useTranslations("adminOrders");
  const tOrders = useTranslations("orders");
  const format = useFormat();
  const [asking, setAsking] = useState(false);
  const ready = order.status === "READY_FOR_HANDOVER";
  const rows: [string, string][] = [
    [t("row.shop"), `${order.shopName} · ${order.shopDistrict}`],
    [t("row.mode"), tOrders(`modes.${order.mode}`)],
    [t("row.books"), order.titles.join(", ")],
    [t("row.total"), format.price(order.totalXaf)],
  ];
  if (order.readyAt) rows.push([t("row.readyAt"), `${format.dayMonth(order.readyAt)} ${format.clockAt(order.readyAt)}`]);

  return (
    <section aria-labelledby="owner-order-title" className="mt-8 max-w-[720px] border-t-2 border-ink pt-5">
      <h2 id="owner-order-title" className="font-mono text-[22px] text-ink">
        {order.ref}
      </h2>
      <p data-slot="owner-order-status" className="mt-1 text-[15px] font-semibold text-ink-2">
        {tOrders(`statuses.${statusKey(order)}`)}
      </p>
      <dl className="mt-4 divide-y divide-line border-y border-line">
        {rows.map(([term, value]) => (
          <div key={term} className="grid gap-1 py-3 desktop:grid-cols-[180px_minmax(0,1fr)] desktop:gap-4">
            <dt className="text-[13.5px] text-muted">{term}</dt>
            <dd className="min-w-0 text-[15px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {order.status === "HANDED_OVER" && order.handedOverAt ? (
        <output className="mt-5 block text-base font-semibold text-ok">
          {t("handedOver", { day: format.dayMonth(order.handedOverAt), time: format.clockAt(order.handedOverAt) })}
          {order.handedOverByAdmin ? <span className="mt-0.5 block text-[14.5px] font-normal text-ink-2">{t("byAdmin")}</span> : null}
        </output>
      ) : null}
      {ready ? (
        <div className="mt-5">
          {order.handoverBlocked ? <p className="text-[14.5px] text-danger">{order.renewalsLeft === 0 ? t("blockedNoRenewal") : t("blocked")}</p> : null}
          <p className="mt-1 text-[14.5px] text-ink-2">{t("confirm.lead")}</p>
          <Button type="button" variant="ink" size="lg" className="mt-4 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8" onClick={() => setAsking(true)}>
            {t("confirm.action")}
          </Button>
          {asking ? <ReasonOverlay order={order} onClose={() => setAsking(false)} /> : null}
        </div>
      ) : order.status !== "HANDED_OVER" ? (
        <p className="mt-5 text-[14.5px] text-ink-2">{t("notReady")}</p>
      ) : null}
    </section>
  );
}

/** The reason asked before confirming: said under the field when too short, the overlay stays open. */
function ReasonOverlay({ order, onClose }: { order: OwnerOrder; onClose: () => void }) {
  const t = useTranslations("adminOrders");
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  async function send() {
    const outcome = await trackLoading(confirmHandover(order.ref, reason));
    if (outcome.ok) toast.success(t("confirm.done", { ref: order.ref }));
    // Refused by the desk's gate: the page read again shows the 404 or the code screen, nothing to say here.
    else if (outcome.error !== "refused") toast[outcome.error === "failed" || outcome.error === "ownOrder" ? "error" : "info"](t(`errors.${outcome.error}`));
    onClose();
    router.refresh();
  }

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={t("confirm.title", { ref: order.ref })}
      description={t("confirm.description")}
      cancelLabel={t("confirm.cancel")}
      confirmLabel={t("confirm.action")}
      onConfirm={() => {
        if (!handoverReasonFits(reason)) {
          setShort(true);
          field.current?.focus();
          return false;
        }
        void send();
        return true;
      }}
    >
      <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
        {t("confirm.reason")}
      </Label>
      <Textarea
        ref={field}
        id={`${id}-reason`}
        value={reason}
        maxLength={ORDER_HANDOVER_RULES.reasonMax}
        rows={3}
        aria-invalid={short || undefined}
        aria-describedby={`${id}-hint${short ? ` ${id}-short` : ""}`}
        onChange={(event) => {
          setReason(event.target.value);
          setShort(false);
        }}
        className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
      />
      <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
        {t("confirm.reasonHint", { min: ORDER_HANDOVER_RULES.reasonMin, max: ORDER_HANDOVER_RULES.reasonMax })}
      </p>
      {short ? (
        <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
          {t("confirm.reasonShort", { min: ORDER_HANDOVER_RULES.reasonMin })}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
