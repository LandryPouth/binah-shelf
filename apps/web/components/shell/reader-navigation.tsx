"use client";

import { CartIcon, HomeIcon, PersonIcon, SearchIcon } from "@binah/ui/components/nav-icons";
import { Book } from "lucide-react";
import { TabBar } from "@binah/ui/components/tab-bar";
import { searchQueryText } from "@binah/shared";
import { TopNav } from "@binah/ui/components/top-nav";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { useCartCount } from "@/lib/cart-count";
import { activeReaderLink, activeReaderTab, currentPathOf, isHome, routes } from "@/lib/navigation";
import { initialsOf } from "@/lib/initials";
import { modalHref } from "@/lib/overlays";
import { SearchPanel } from "@/components/search/search-panel";
import { useLiveSearchSource } from "@/components/search/use-live-search";
import { closeSearchDrawer, mountSearchPanel, openSearchDrawer, setSearchDrawerOpen, useSearchDrawerOpen } from "@/lib/search-drawer";

/** What the bars show of the signed-in reader: never more than their name. */
export type ShellUser = { name: string };

/**
 * The bars' props: the reader, and their bag's count as the server read it for this render
 * (story 07-02; `null` signed out: no count). Each cart answer moves it without a reload.
 */
type BarProps = { user?: ShellUser | null; cartCount?: number | null };

export function ReaderTopNav({ user = null, cartCount = null }: BarProps) {
  const t = useTranslations("nav");
  const count = useCartCount(user ? cartCount : null) ?? 0;
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  const live = useLiveSearchSource();
  const drawerOpen = useSearchDrawerOpen();
  useEffect(mountSearchPanel, []);
  // The drawer lives with this bar: gone with it (a seller page), it is not found open on the way back.
  useEffect(() => closeSearchDrawer, []);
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
        closeLabel: t("searchClose"),
        closeKey: t("searchCloseKey"),
        live,
        // The page's one search panel, which the tab bar's « Chercher » and the home's hero open too.
        // Before typing it shows the shelves in stock and a few searches (`SearchPanel`).
        drawer: { open: drawerOpen, onOpenChange: setSearchDrawerOpen, idle: <SearchPanel onPick={closeSearchDrawer} /> },
        // Read like the results' heading (trimmed, same bounds), so the bar shows only what the page searched.
        value: pathname === routes.search ? (searchQueryText(params.get("q")) ?? "") : "",
      }}
      sell={{ href: routes.sell, label: t("sell") }}
      shelf={{ href: routes.shelf, label: t("shelf"), text: t("shelf") }}
      cart={{ href: routes.cart, label: t("cart", { count }), count, text: t("tabs.cart") }}
      account={
        user
          ? { href: routes.account, label: t("accountOf", { name: user.name }), initials: initialsOf(user.name) }
          : { href: modalHref(currentPathOf(pathname), search, "login"), label: t("signIn") }
      }
    />
  );
}

export function ReaderTabBar({ user = null, cartCount = null }: BarProps) {
  const t = useTranslations("nav");
  const count = useCartCount(user ? cartCount : null) ?? 0;
  const pathname = usePathname();
  // The page's own query stays under the modal and after sign-in (`/search?q=amal`).
  const search = useSearchParams().toString();
  return (
    <TabBar
      linkAs={Link}
      label={t("mobile")}
      active={activeReaderTab(pathname, user !== null)}
      currentPath={currentPathOf(pathname)}
      items={[
        { key: "home", href: routes.home, label: t("tabs.home"), icon: <HomeIcon /> },
        // A search entry: on a phone it opens the search drawer (decision of 30/11/2026); `/search` without JavaScript.
        { key: "search", href: routes.search, label: t("tabs.search"), icon: <SearchIcon />, onOpen: openSearchDrawer },
        // A book, not a shop front (story 06-02): lighter at 22 px than an open book, and distinct from the shelf.
        { key: "stores", href: routes.stores, label: t("tabs.stores"), icon: <Book aria-hidden="true" size={22} strokeWidth={1.7} /> },
        {
          key: "cart",
          href: routes.cart,
          label: t("tabs.cart"),
          icon: <CartIcon />,
          count,
          countLabel: t("cartCount", { count }),
        },
        {
          key: "me",
          href: user ? routes.account : modalHref(currentPathOf(pathname), search, "login"),
          label: t("tabs.me"),
          icon: <PersonIcon />,
        },
      ]}
    />
  );
}
