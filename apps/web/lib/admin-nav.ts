import { routes } from "./navigation";

/** One tab of the guichet: where it goes, its words, and its count when it has one (« Idées », story 10-01). */
export type AdminNavItem = { key: string; href: string; label: string; count?: number | null; countLabel?: string };

type NavTranslate = (key: "todo" | "shops" | "catalogue" | "ideas" | "orders" | "disputes" | "money" | "translation" | "settings" | "journal" | "unread", values?: { count: number }) => string;

/**
 * The guichet's tabs, in order (story 10-01): « À traiter » (the whole queue), « Boutiques » (its
 * shops' chip), « Catalogue » (story 10-04), « Idées » with its unread count, « Commandes » (story 09-03: an order by its ref), « Litiges » (story 09-05: the escalated disputes), « Argent » (story 08-09; story 08-16’s fees and withdrawals are a link of it), « Traduction » (story 12-05),
 * « Réglages » (story 08-12), « Journal » (story 10-02). Ideas never enter
 * the queue: « À traiter » counts applications only.
 */
export function adminNavItems(t: NavTranslate, unreadIdeas: number | null): AdminNavItem[] {
  return [
    { key: "all", href: routes.admin, label: t("todo") },
    { key: "shops", href: `${routes.admin}?kind=shops`, label: t("shops") },
    { key: "catalogue", href: routes.adminCatalogue, label: t("catalogue") },
    { key: "ideas", href: routes.adminIdeas, label: t("ideas"), count: unreadIdeas, ...(unreadIdeas ? { countLabel: t("unread", { count: unreadIdeas }) } : {}) },
    { key: "orders", href: routes.adminOrders, label: t("orders") },
    { key: "disputes", href: routes.adminDisputes, label: t("disputes") },
    { key: "money", href: routes.adminMoney, label: t("money") },
    { key: "translation", href: routes.adminTranslation, label: t("translation") },
    { key: "settings", href: routes.adminSettings, label: t("settings") },
    { key: "journal", href: routes.adminJournal, label: t("journal") },
  ];
}

/**
 * The tab the page on screen belongs to: a desk page of its own (`/admin/ideas`,
 * `/admin/translation`, `/admin/orders` and an order under it) by its path; on `/admin` itself, the queue's chip (`?kind=shops`) or
 * « À traiter ».
 * « Argent » holds several pages (stories 08-16, 08-19): each is its tab.
 */
export function currentAdminTab(items: readonly AdminNavItem[], pathname: string, kind: string | null): string | undefined {
  if (pathname.includes("/admin/money/")) return "money";
  const page = items.find((item) => item.href !== routes.admin && !item.href.includes("?") && (pathname.endsWith(item.href) || pathname.includes(`${item.href}/`)));
  if (page) return page.key;
  const chip = kind ? items.find((item) => item.href === `${routes.admin}?kind=${kind}`) : undefined;
  return (chip ?? items.find((item) => item.href === routes.admin))?.key;
}
