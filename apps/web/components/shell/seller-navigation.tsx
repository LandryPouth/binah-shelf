"use client";

import { MoneyIcon, ParcelIcon, RequestIcon, SettingsIcon, ShowcaseIcon, StockIcon } from "@binah/ui/components/nav-icons";
import { SellerNav } from "@binah/ui/components/seller-nav";
import { TabBar } from "@binah/ui/components/tab-bar";
import { Link, usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { activeSellerTab, currentPathOf, routes } from "@/lib/navigation";

const SECTIONS = [
  { key: "storefront", href: routes.seller, Icon: ShowcaseIcon },
  // « Mes livres » (story 04-06): epic 05 redirects /seller/stock here.
  { key: "stock", href: routes.sellerBooks, Icon: StockIcon },
  { key: "orders", href: routes.sellerOrders, Icon: ParcelIcon },
  // « Demandes » (story 11-01): what readers ask for in the shop's city.
  { key: "requests", href: routes.sellerRequests, Icon: RequestIcon },
  { key: "money", href: routes.sellerMoney, Icon: MoneyIcon },
  { key: "settings", href: routes.sellerSettings, Icon: SettingsIcon },
] as const;

/**
 * The « Colis » count (story 07-06): orders to accept plus orders to prepare; the « Demandes » one
 * (story 11-05): new requests of the city since the last visit, not answered. Read by the layout.
 */
type NavProps = { parcels?: number; requests?: number };

export function SellerTopNav({ parcels = 0, requests = 0 }: NavProps) {
  const t = useTranslations("sellerNav");
  const pathname = usePathname();
  return (
    <SellerNav
      linkAs={Link}
      navLabel={t("label")}
      spaceLabel={t("space")}
      home={{ href: routes.seller, label: t("home") }}
      items={SECTIONS.map(({ key, href }) => ({
        key,
        href,
        label: t(`items.${key}`),
        ...(key === "orders"
          ? { count: parcels, countLabel: t("ordersCount", { count: parcels }) }
          : key === "requests"
            ? { count: requests, countLabel: t("requestsCount", { count: requests }) }
            : {}),
      }))}
      active={activeSellerTab(pathname)}
      currentPath={currentPathOf(pathname)}
      addBook={{ href: routes.sellerBookNew, label: t("addBook"), shortLabel: t("addBookShort") }}
    />
  );
}

export function SellerTabBar({ parcels = 0, requests = 0 }: NavProps) {
  const t = useTranslations("sellerNav");
  const pathname = usePathname();
  return (
    <TabBar
      linkAs={Link}
      label={t("mobile")}
      active={activeSellerTab(pathname)}
      currentPath={currentPathOf(pathname)}
      items={SECTIONS.map(({ key, href, Icon }) => ({
        key,
        href,
        label: t(`tabs.${key}`),
        icon: <Icon />,
        ...(key === "orders"
          ? { count: parcels, countLabel: t("ordersCountShort", { count: parcels }) }
          : key === "requests"
            ? { count: requests, countLabel: t("requestsCountShort", { count: requests }) }
            : {}),
      }))}
    />
  );
}
