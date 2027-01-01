import { SHOP_RULES } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { TermsPending } from "@/components/legal/terms-pending";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { DeliverySettings } from "@/components/seller/settings/delivery-settings";
import { PayoutSettings } from "@/components/seller/settings/payout-settings";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getMyPayoutNumber } from "@/lib/payout-number-server";
import { getMyDelivery } from "@/lib/seller-delivery-server";
import { getSessionUser } from "@/lib/session";
import { cityNames, getMyStorefront } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sellerSettings");
  return { title: t("title") };
}

/**
 * « Réglages » (story 07-03): the zones, the pickup, the pause and the payout number (story 08-05,
 * `?tab=payout`) of the seller's approved shop, read from `@Roles('SELLER', 'ADMIN')` with the visitor's cookies (the layout's gate is UX only,
 * RULES.md). No approved shop → the way to « Ouvrir ma boutique ».
 */
export default async function SellerSettingsPage({ searchParams }: { searchParams?: Promise<{ tab?: string | string[] }> }) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const client = await visitorApi();
  const [mine, store, payout] = await Promise.all([getMyDelivery(client), getMyStorefront(client), getMyPayoutNumber(client)]);
  const asked = (await searchParams)?.tab;
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerSettings} />;
  // Not a seller: the layout shows « réservé » in place of this page.
  if (mine.kind === "forbidden") return null;
  const t = await getTranslations("sellerSettings");
  // How this account proves a new payout number (story 08-05): its password, or a fresh social sign-in.
  const me = payout.kind === "payout" ? (await client.GET("/v1/me", { cache: "no-store" })).data : undefined;
  const payoutSettings =
    payout.kind === "payout" ? <PayoutSettings payout={payout.payout} proof={{ hasPassword: me?.hasPassword ?? true, providers: me?.providers ?? [] }} /> : undefined;
  // A suspended shop keeps sight of a number waiting, so it can cancel it, and of why one was blocked or refused; nothing else is its to change.
  if (mine.kind === "notApproved" && payout.kind === "payout" && (payout.payout.active || payout.payout.pending || payout.payout.refused || payout.payout.blockedNumbers.length > 0))
    return (
      <ClientMessages segment="sellerSettings">
        <div data-slot="seller-settings" className="flex flex-col gap-6 pt-6 pb-16 desktop:pt-12">
          <h1 className="font-serif text-[clamp(34px,4.4vw,60px)] leading-[1.06] font-normal text-ink">{t("title")}</h1>
          {payoutSettings}
        </div>
      </ClientMessages>
    );
  if (mine.kind === "notApproved")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("notApproved.label")}
        title={t("notApproved.title")}
        description={t("notApproved.description")}
        actions={[{ href: routes.sellOnboarding, label: t("notApproved.action"), variant: "ink" }]}
      />
    );

  const user = await getSessionUser();
  const cityName = await cityNames();
  const shop = store.kind === "store" ? store.store.name : "";
  const name = user?.name.trim() ?? "";
  return (
    <ClientMessages segment="sellerSettings">
      <DeliverySettings
        delivery={mine.delivery}
        eyebrow={name ? t("eyebrow", { shop, name }) : t("eyebrowNoName", { shop })}
        cityNames={Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]))}
        payout={payoutSettings}
        tab={asked === "payout" || asked === "pickup" ? asked : "delivery"}
      />
    </ClientMessages>
  );
}
