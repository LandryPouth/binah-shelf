"use client";

import { MoneyIcon, ParcelIcon, SettingsIcon, StockIcon, StoreIcon } from "@binah/ui/components/nav-icons";
import { SellerNav } from "@binah/ui/components/seller-nav";
import { TabBar } from "@binah/ui/components/tab-bar";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { activeSellerTab, routes } from "@/lib/navigation";

const SECTIONS = [
  { key: "storefront", href: routes.seller, Icon: StoreIcon },
  { key: "stock", href: routes.sellerStock, Icon: StockIcon },
  { key: "orders", href: routes.sellerOrders, Icon: ParcelIcon },
  { key: "money", href: routes.sellerMoney, Icon: MoneyIcon },
  { key: "settings", href: routes.sellerSettings, Icon: SettingsIcon },
] as const;

// Shops, their name and their parcels arrive with epics 03 and 07.
export function SellerTopNav() {
  const t = useTranslations("sellerNav");
  const pathname = usePathname();
  return (
    <SellerNav
      linkAs={Link}
      navLabel={t("label")}
      spaceLabel={t("space")}
      home={{ href: routes.seller, label: t("home") }}
      items={SECTIONS.map(({ key, href }) => ({ key, href, label: t(`items.${key}`) }))}
      active={activeSellerTab(pathname)}
      addBook={{ href: routes.sellerStock, label: t("addBook"), shortLabel: t("addBookShort") }}
    />
  );
}

export function SellerTabBar() {
  const t = useTranslations("sellerNav");
  const pathname = usePathname();
  return (
    <TabBar
      linkAs={Link}
      label={t("mobile")}
      active={activeSellerTab(pathname)}
      items={SECTIONS.map(({ key, href, Icon }) => ({ key, href, label: t(`tabs.${key}`), icon: <Icon /> }))}
    />
  );
}
