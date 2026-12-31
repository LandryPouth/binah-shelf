import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { OrdersList } from "@/components/orders/orders-list";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { orderTabOf, readOrders } from "@/lib/orders";
import { requireSession } from "@/lib/session";

/**
 * `/orders` (story 07-05): « Mes commandes ». The layout's guard does not re-run on a soft
 * navigation: the page checks the session itself, beside its data, which comes from
 * `/v1/orders` with the visitor's cookies (`?status=` opens a tab).
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const tab = orderTabOf((await searchParams).status);
  const read = await readOrders(await visitorApi(), tab);
  if (read.kind === "signedOut") return <SessionRefresh next={routes.orders} />;
  const firstName = access.user.name.trim().split(/\s+/)[0] ?? access.user.name;
  return (
    <ClientMessages segment="orders">
      <OrdersList list={read.list} firstName={firstName} initialTab={tab} />
    </ClientMessages>
  );
}
