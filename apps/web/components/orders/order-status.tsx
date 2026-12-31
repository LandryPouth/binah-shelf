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

/**
 * « En préparation », « Prête · à retirer »… (story 07-05): the pill of a row and of an order's page.
 * `label`: said instead, when the status alone would mislead (story 08-01: money received, not « awaiting »).
 */
export function OrderStatus({ order, label, className }: { order: Pick<Order, "status" | "mode">; label?: string; className?: string }) {
  const t = useTranslations("orders");
  return (
    <span
      data-slot="order-status"
      data-status={order.status}
      className={cn(
        // A long status (« Payée · en attente de la boutique ») wraps at 390 px rather than being cut (story 16-04).
        // A fixed radius (the field's, ≥ half the 26 px line) keeps one line a pill and two lines a soft block, never an oval.
        "inline-flex min-h-6.5 max-w-full items-center gap-1.5 rounded-field px-2.5 py-1 text-xs leading-tight font-semibold before:size-1.75 before:shrink-0 before:rounded-full before:bg-current",
        TONES[order.status],
        className,
      )}
    >
      <span className="min-w-0 text-pretty">{label ?? t(`statuses.${statusKey(order)}`)}</span>
    </span>
  );
}
