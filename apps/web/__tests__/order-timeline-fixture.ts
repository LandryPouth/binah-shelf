import type { Order } from "@binah/openapi-client";

type Facts = Pick<Order, "status"> & { paidAt?: string | null; acceptedAt?: string | null; readyAt?: string | null; handedOverAt?: string | null; history?: Order["history"] };

const STEPS = ["PAID", "ACCEPTED", "READY_FOR_HANDOVER", "HANDED_OVER"] as const;

/**
 * The timeline the API sends with an order (story 09-02, `orderTimeline` in apps/api), for the
 * web's fixtures: each reached step with its moment, the one the order stands at `current` (none
 * once handed over), the later ones `upcoming`; an order ended unpaid has its end and no step.
 * A copy for fixtures only: the rule's source of truth is `apps/api/src/orders/order-timeline.ts`,
 * proven by `order-timeline.spec.ts`; change both together.
 */
export function timelineOf(order: Facts): Order["timeline"] {
  if (order.status === "CANCELLED" || order.status === "PAYMENT_EXPIRED") {
    const end = [...(order.history ?? [])].reverse().find((line) => line.to === order.status);
    return { steps: [], end: { status: order.status, at: end?.at ?? null } };
  }
  const reached = (STEPS as readonly string[]).indexOf(order.status);
  const moments = { PAID: order.paidAt, ACCEPTED: order.acceptedAt, READY_FOR_HANDOVER: order.readyAt, HANDED_OVER: order.handedOverAt };
  return {
    steps: STEPS.map((key, index) =>
      index > reached ? { key, state: "upcoming" as const, at: null } : { key, state: index === reached && order.status !== "HANDED_OVER" ? ("current" as const) : ("done" as const), at: moments[key] ?? null },
    ),
    end: null,
  };
}
