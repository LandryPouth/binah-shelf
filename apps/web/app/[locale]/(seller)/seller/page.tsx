import { SHOP_RULES } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { Suspense } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { StockToday, StockTodayLoading } from "@/components/seller/stock-today";
import { ClientMessages } from "@/components/shell/client-messages";
import { StorefrontEditor } from "@/components/storefront/storefront-editor";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getSessionUser } from "@/lib/session";
import { cityNames, getMyStorefront } from "@/lib/shops";

/** Dates read in the platform's country. */
const TIME_ZONE = "Africa/Douala";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storefront");
  return { title: t("title") };
}

/**
 * « Ma vitrine » (stories 03-07, 04-11): the seller's approved shop from `@Roles('SELLER', 'ADMIN')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md). No approved shop (none yet, or one
 * still under review: décision humaine du 02/12/2026) → « Vous n'avez pas encore de boutique »,
 * which leads to `/sell/onboarding`, where an application shows where it stands.
 */
export default async function SellerStorefrontPage() {
  const client = await visitorApi();
  const mine = await getMyStorefront(client);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.seller} />;
  // Not a seller: the layout shows « réservé » in place of this page.
  if (mine.kind === "forbidden") return null;
  const t = await getTranslations("storefront");
  if (mine.kind === "none")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("none.label")}
        title={t("none.title")}
        description={t("none.description")}
        actions={[{ href: routes.sellOnboarding, label: t("none.action"), variant: "ink" }]}
      />
    );

  const { store } = mine;
  const user = await getSessionUser();
  const format = await getFormatter();
  const cityName = await cityNames();
  const day = format.dateTime(new Date(), { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });
  const date = `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
  const firstName = user?.name.trim().split(/\s+/)[0] ?? "";
  return (
    <ClientMessages segment="storefront">
      <StorefrontEditor
        store={store}
        greeting={firstName ? t("greeting", { date, name: firstName }) : t("greetingNoName", { date })}
        cityNames={Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]))}
        today={
          // « Aujourd'hui, N livres sont presque épuisés. » (story 05-04): streamed, the page does not wait for it.
          <Suspense fallback={<StockTodayLoading />}>
            <StockToday />
          </Suspense>
        }
      />
    </ClientMessages>
  );
}
