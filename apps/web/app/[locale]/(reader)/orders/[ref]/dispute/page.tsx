import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ReaderDispute } from "@/components/disputes/reader-dispute";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readDispute } from "@/lib/disputes";
import { routes } from "@/lib/navigation";
import { orderRefOf } from "@/lib/orders";
import { readRefunds } from "@/lib/refunds";
import { requireSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("disputes");
  return { title: t("form.title") };
}

/**
 * `/orders/BNH-…/dispute` (story 09-04, boards Litige and Litige-mobile): « Un souci avec cette
 * commande ? », read from `/v1/orders/{ref}/dispute` with the buyer's cookies. Another reader's
 * order, or an unknown ref, is the 404 page. Story 08-07: its refund, from `/v1/orders/{ref}/refunds`.
 */
export default async function OrderDisputePage({ params }: { params: Promise<{ ref: string }> }) {
  const ref = orderRefOf((await params).ref);
  if (!ref) notFound();
  const here = `${routes.orders}/${ref}/dispute`;
  const access = await requireSession(routes.orders);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const client = await visitorApi();
  const [read, { refunds }] = await Promise.all([readDispute(client, ref, "reader"), readRefunds(client, ref, "reader")]);
  if (read.kind === "signedOut") return <SessionRefresh next={here} />;
  if (read.kind === "none") notFound();
  return (
    <ClientMessages segment="orderDispute">
      <ReaderDispute view={read.view} refunds={refunds} />
    </ClientMessages>
  );
}
