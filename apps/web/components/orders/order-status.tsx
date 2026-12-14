import type { Order } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { statusKey } from "@/lib/orders";

/**
 * The tone of a status (board Commandes' `.status`): an order still moving reads in the accent,
 * an order ended without being bought reads plain. Tokens only.
 */
const TONES: Record<Order["status"], string> = {
  PENDING_PAYMENT: "bg-accent-soft text-accent-strong",
  PAID: "bg-accent-soft text-accent-strong",
  ACCEPTED: "bg-accent-soft text-accent-strong",
  READY_FOR_HANDOVER: "bg-ok-soft text-ok",
  HANDED_OVER: "bg-ok-soft text-ok",
  PAYMENT_EXPIRED: "bg-mist text-ink-2",
  CANCELLED: "bg-mist text-ink-2",
};

/** « En préparation », « Prête · à retirer »… (story 07-05): the pill of a row and of an order's page. */
export function OrderStatus({ order, className }: { order: Pick<Order, "status" | "mode">; className?: string }) {
  const t = useTranslations("orders");
  return (
    <span
      data-slot="order-status"
      data-status={order.status}
      className={cn(
        "inline-flex h-6.5 max-w-full items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold before:size-1.75 before:shrink-0 before:rounded-full before:bg-current",
        TONES[order.status],
        className,
      )}
    >
      <span className="truncate">{t(`statuses.${statusKey(order)}`)}</span>
    </span>
  );
}
