/**
 * The routes of the app shell and which navigation item each one lights up. The
 * navigation components in packages/ui are presentational: this module is the one
 * place that maps a pathname to the active item.
 */

export type ReaderTab = "home" | "search" | "stores" | "cart" | "me";
/** The desktop bar: its two main links, and the shelf, bag and account icons. */
export type ReaderLink = "books" | "stores" | "shelf" | "cart" | "account";
export type SellerTab = "storefront" | "stock" | "orders" | "requests" | "money" | "settings";

export const routes = {
  home: "/",
  search: "/search",
  stores: "/stores",
  shelf: "/shelf",
  cart: "/cart",
  /** « Remise & paiement » (story 07-04): from the cart to the order. */
  checkout: "/checkout",
  /** « Mes commandes » (story 07-05) and an order's page `/orders/BNH-…` (story 07-01). */
  orders: "/orders",
  /** « On cherche… », ask for a book and « Mes demandes » (story 11-01). */
  requests: "/requests",
  account: "/account",
  /** « Ma fiabilité » (story 18-01). */
  reliability: "/account/reliability",
  login: "/login",
  signup: "/signup",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  confirmEmail: "/confirm-email",
  help: "/help",
  /** The four legal pages (story 13-03), public, linked in every footer. */
  legalTerms: "/legal/terms",
  legalPrivacy: "/legal/privacy",
  legalNotice: "/legal/notice",
  legalCookies: "/legal/cookies",
  sell: "/sell",
  sellOnboarding: "/sell/onboarding",
  seller: "/seller",
  /** The stock lives on « Mes livres » (story 05-01): this path redirects there (`PERMANENT_REDIRECTS`). */
  sellerStock: "/seller/stock",
  /** « Mes livres » (story 04-06); `new`: « Ajouter un livre » (story 04-02). */
  sellerBooks: "/seller/books",
  sellerBookNew: "/seller/books/new",
  /** The studio (story 15-06): `/seller/studio/{draftId}`, see `studioHref`. */
  sellerStudio: "/seller/studio",
  sellerOrders: "/seller/orders",
  /** « Ce que les lecteurs n'ont pas trouvé » (story 11-01). */
  sellerRequests: "/seller/requests",
  sellerMoney: "/seller/money",
  sellerRatings: "/seller/ratings",
  sellerSettings: "/seller/settings",
  /** « Fiabilité de la boutique » (story 18-01), reached from « Ma vitrine ». */
  sellerReliability: "/seller/reliability",
  admin: "/admin",
  /** The desk's « Idées » (story 10-01). */
  adminIdeas: "/admin/ideas",
  /** The desk's « Traduction » (story 12-05). */
  adminTranslation: "/admin/translation",
  /** The desk's « Réglages » (story 08-12): the rates of « Frais de service ». */
  adminSettings: "/admin/settings",
  /** The desk's « Journal » (story 10-02). */
  adminJournal: "/admin/journal",
  /** The desk's « Commandes »: an order by its ref, its handover confirmed by hand (story 09-03). */
  adminOrders: "/admin/orders",
  /** « Argent » of the guichet (story 08-16): MMGate’s fees and the owner’s withdrawals. */
  adminMoneyEntries: "/admin/money/entries",
  /** « Versements aux boutiques » of « Argent » (story 08-19): the gate and the payouts that wait. */
  adminMoneyPayouts: "/admin/money/payouts",
  /** « Litiges » of the guichet (story 09-05): the escalated disputes, one under it by id. */
  adminDisputes: "/admin/disputes",
  // Story 08-09: « Argent », the money and the comparison with MMGate.
  adminMoney: "/admin/money",
  /** « Catalogue » of the guichet (story 10-04): remove or restore a copy. */
  adminCatalogue: "/admin/catalogue",
} as const;

/**
 * Paths that moved for good, answered 308 by Next before any page (`redirects()` of
 * next.config.ts): `/seller/stock` is « Mes livres » (story 05-01, decided by the human on
 * 05/12/2026). The « Livres » tab stays lit on both (`SELLER_TABS`).
 */
export const PERMANENT_REDIRECTS = [
  { source: routes.sellerStock, destination: routes.sellerBooks, permanent: true },
  { source: `${routes.sellerStock}/:path*`, destination: routes.sellerBooks, permanent: true },
  // In either language (story 12-01): `/en/seller/stock` → `/en/seller/books`.
  { source: `/:locale(fr|en)${routes.sellerStock}`, destination: `/:locale${routes.sellerBooks}`, permanent: true },
  { source: `/:locale(fr|en)${routes.sellerStock}/:path*`, destination: `/:locale${routes.sellerBooks}`, permanent: true },
] as const;

type Rule<K> = { key: K; exact?: string[]; prefixes?: string[] };

function pathOf(url: string): string {
  const path = url.split(/[?#]/)[0] || "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function match<K>(rules: Rule<K>[], url: string): K | undefined {
  const path = pathOf(url);
  return rules.find(
    (rule) => rule.exact?.includes(path) || rule.prefixes?.some((prefix) => underPrefix(path, prefix)),
  )?.key;
}

const READER_TABS: Rule<ReaderTab>[] = [
  { key: "home", exact: [routes.home] },
  { key: "search", prefixes: [routes.search, "/books"] },
  { key: "stores", prefixes: [routes.stores] },
  { key: "cart", prefixes: [routes.cart, routes.checkout] },
  { key: "me", prefixes: [routes.account, routes.orders, routes.requests, routes.help, routes.forgotPassword, routes.resetPassword, routes.confirmEmail] },
];

const READER_LINKS: Rule<ReaderLink>[] = [
  { key: "books", prefixes: [routes.search, "/books"] },
  { key: "stores", prefixes: [routes.stores] },
  { key: "shelf", prefixes: [routes.shelf] },
  { key: "cart", prefixes: [routes.cart, routes.checkout] },
  { key: "account", prefixes: [routes.account, routes.orders] },
];

const SELLER_TABS: Rule<SellerTab>[] = [
  { key: "storefront", exact: [routes.seller], prefixes: [routes.sellerReliability, routes.sellerRatings] },
  { key: "stock", prefixes: [routes.sellerStock, routes.sellerBooks, routes.sellerStudio] },
  { key: "orders", prefixes: [routes.sellerOrders] },
  { key: "requests", prefixes: [routes.sellerRequests] },
  { key: "money", prefixes: [routes.sellerMoney] },
  { key: "settings", prefixes: [routes.sellerSettings] },
];

/**
 * The current tab. Signed out, « Moi » opens the sign-in, not the page under it: a public page of
 * its group (`/requests`) marks no tab rather than « Moi » (story 16-04).
 */
export const activeReaderTab = (url: string, signedIn = true) => {
  const tab = match(READER_TABS, url);
  return tab === "me" && !signedIn ? undefined : tab;
};
export const activeReaderLink = (url: string) => match(READER_LINKS, url);
export const activeSellerTab = (url: string) => match(SELLER_TABS, url);

/** The path of a URL, as navigation items compare it with their href. */
export const currentPathOf = pathOf;

/** The home page draws its hero under a transparent top bar. */
export const isHome = (url: string) => pathOf(url) === routes.home;

/** A draft in the studio (story 15-06). */
export const studioHref = (draftId: string) => `${routes.sellerStudio}/${encodeURIComponent(draftId)}`;
