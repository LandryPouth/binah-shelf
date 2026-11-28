"use client";

import { CartIcon, HomeIcon, PersonIcon, SearchIcon, StoreIcon } from "@binah/ui/components/nav-icons";
import { TabBar } from "@binah/ui/components/tab-bar";
import { TopNav } from "@binah/ui/components/top-nav";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { activeReaderLink, activeReaderTab, currentPathOf, isHome, routes } from "@/lib/navigation";

// The cart arrives with epic 07; until then it is empty.
const CART_COUNT = 0;

export function ReaderTopNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <TopNav
      linkAs={Link}
      navLabel={t("main")}
      home={{ href: routes.home, label: t("home") }}
      links={[
        { key: "books", href: routes.search, label: t("books") },
        { key: "stores", href: routes.stores, label: t("stores") },
      ]}
      active={activeReaderLink(pathname)}
      currentPath={currentPathOf(pathname)}
      overlay={isHome(pathname)}
      search={{
        action: routes.search,
        label: t("searchField"),
        placeholder: t("searchPlaceholder"),
        submitLabel: t("search"),
        clearLabel: t("searchClear"),
      }}
      sell={{ href: routes.seller, label: t("sell") }}
      shelf={{ href: routes.shelf, label: t("shelf") }}
      cart={{ href: routes.cart, label: t("cart", { count: CART_COUNT }), count: CART_COUNT }}
      account={{ href: routes.account, label: t("account") }}
    />
  );
}

export function ReaderTabBar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <TabBar
      linkAs={Link}
      label={t("mobile")}
      active={activeReaderTab(pathname)}
      currentPath={currentPathOf(pathname)}
      items={[
        { key: "home", href: routes.home, label: t("tabs.home"), icon: <HomeIcon /> },
        { key: "search", href: routes.search, label: t("tabs.search"), icon: <SearchIcon /> },
        { key: "stores", href: routes.stores, label: t("tabs.stores"), icon: <StoreIcon /> },
        {
          key: "cart",
          href: routes.cart,
          label: t("tabs.cart"),
          icon: <CartIcon />,
          count: CART_COUNT,
          countLabel: t("cartCount", { count: CART_COUNT }),
        },
        { key: "me", href: routes.account, label: t("tabs.me"), icon: <PersonIcon /> },
      ]}
    />
  );
}
