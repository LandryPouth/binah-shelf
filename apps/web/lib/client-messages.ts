import type { AbstractIntlMessages } from "next-intl";

/**
 * The message groups the browser receives. Server components read every message on
 * the server; only what a client component needs is sent down, per segment, so the
 * seller's and the admin's copy never reach an anonymous reader's page.
 */
export const CLIENT_NAMESPACES = {
  /**
   * Every page: the reader bar and its live search (with the books' condition names, and the
   * suggestions and recent searches its phone drawer shows before typing), the offline pill,
   * the error boundaries, the global overlays (auth modal), and the emailed-link pages with
   * the « confirmez » reminder, and the language switcher of the footer and the account menu (story 12-01);
   * « Traduit automatiquement · Voir l’original » under a shop's words on a book page (story 12-04).
   */
  root: ["app", "shell", "nav", "liveSearch", "book", "states", "auth", "accountEmails", "language", "translation"],
  /**
   * /search: the result cards and the grid's next pages, rendered in the browser after the
   * first; the filters, their drawer and the phone's dock (its ↑ bubble says « Haut de page »,
   * the shell's own words); an ISBN search's edition labels and « Autres éditions de ce livre »
   * (story 04-01).
   */
  search: ["book", "search", "nav", "shell", "catalogEditions"],
  /** /account: its sections and forms, the password fields' labels, the sign-out toasts, « Renvoyer le lien », « Langue » (story 12-01). */
  account: ["myAccount", "auth", "accountEmails", "shell", "language"],
  /** /stores/<slug>: « Partager » and its toasts, « Le rayon » with its search and next copies (the result cards, an ISBN's edition labels). */
  stores: ["book", "search", "stores", "catalogEditions"],
  /** /shelf: the kept copies (their cards: condition names, « Plus en stock ») and the hearts that take one off, with their error toasts. */
  shelf: ["shelf", "search", "book"],
  /** The heart of a copy's page (story 06-06): its labels and error toasts only. */
  keepHeart: ["shelf"],
  /** « Ajouter au panier » on a copy's page (story 07-01): its label, toasts and errors only; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` (story 12-02). */
  addToCart: ["cart", "shelf", "states.rateLimited", "errors"],
  /** /cart and /orders/<ref> (story 07-01): the lines, the summary, « Passer la commande » and its errors; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` (story 12-02). */
  cart: ["cart", "book", "orders", "states.rateLimited", "errors"],
  /** /orders and /orders/<ref> (story 07-05): the tabs, the rows and their next pages, « Annuler la commande », « Remettre dans le panier » (a cart write: « Trop d’essais », story 14-03). */
  orders: ["orders", "book", "states.rateLimited"],
  /** /checkout (story 07-04): the modes, the address and pickup forms, the summary, « Payer » and its errors; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` and a refused field’s rule from `validation` (story 12-02). */
  checkout: ["checkout", "book", "states.rateLimited", "errors", "validation"],
  /**
   * /sell/onboarding: the steps of « Ouvrir ma boutique » (story 03-03), its WhatsApp code step
   * (03-02), the shops' public words its live preview borrows (place, specialities), and the
   * contact-details warning under the tagline (story 14-02).
   */
  onboarding: ["onboarding", "phoneCode", "stores", "contactGuard"],
  /**
   * /admin: the guichet's queue, the application's detail and its decisions, and the
   * specialities' and kinds' names only (story 03-04; the book references' words went with
   * their review, story 04-08).
   */
  admin: ["adminDesk", "stores.specialities", "stores.activityTypes"],
  /**
   * /seller/books/new (story 04-02): the form, its edition search (the editions' labels), the
   * condition names, its toasts; its photo section (story 04-03); « Pas dans le catalogue ? » and the
   * rayons' names its chips show (story 04-04). /seller/books/{id} (story 04-06): the same form in
   * edit mode, with « Mes livres »'s words (states, actions, confirmations, toasts). The
   * contact-details warnings under the description (story 14-02).
   */
  listingForm: ["listingForm", "book", "catalogEditions", "listingPhotos", "search.filters.rayonNames", "myBooks", "contactGuard", "validation"],
  /**
   * /seller/books (story 04-06): a refused reference's row, its « Supprimer », confirmation and toasts (D1, review round 1);
   * the stock's − / + and « Corriger un stock » with its reasons, errors and toasts (story 05-01), and its history (« Derniers mouvements », story 05-03);
   * the row note « Stock bas » and « Alerte stock bas à » with its toasts (story 05-04).
   */
  myBooks: ["myBooks", "stock", "stockHistory", "stockHolds", "stockAlerts"],
  /** /seller/*: the seller bar replaces the reader's; the « confirmez » reminder stays. */
  seller: ["app", "shell", "sellerNav", "states", "accountEmails"],
  /**
   * /seller « Ma vitrine » (story 03-07): its edits, the reason and the status of a request, the
   * shops' public words it previews (place, specialities, kinds) and the application's field errors (03-03);
   * the contact-details warnings under its texts (story 14-02).
   */
  storefront: ["storefront", "stores", "onboarding.errors", "contactGuard"],
  /** /seller/settings (story 07-03): the zones, the pickup hours and the pause, with the delays' names the book page shows too; a refused field’s rule from `validation` (story 12-02). */
  sellerSettings: ["sellerSettings", "book.receive", "contactGuard", "errors", "validation"],
  /** /seller/orders (story 07-06): « Accepter », its toasts and errors. */
  sellerParcels: ["sellerParcels"],
} as const;

/**
 * The namespaces not translated into English yet (story 12-01): an `/en` page shows their French
 * words rather than a raw key. Story 12-03 empties this list and 12-07 forbids it from growing; a
 * key missing from `en.json` in any other namespace fails `__tests__/client-messages.test.ts`.
 */
export const PENDING_EN_NAMESPACES = [
  "adminNav",
  "search",
  "shelf",
  "myAccount",
  "onboarding",
  "adminDesk",
  "stores",
  "sell",
  "phoneCode",
  "storefront",
  "catalogEditions",
  "listingForm",
  "listingPhotos",
  "myBooks",
  "stock",
  "stockHolds",
  "stockHistory",
  "stockAlerts",
  "stockShelf",
  "cart",
  "checkout",
  "sellerSettings",
] as const;

type Messages = { [key: string]: string | Messages };

function underlay(base: Messages | string | undefined, over: Messages | string | undefined): Messages | string | undefined {
  if (typeof base !== "object" || typeof over !== "object") return over ?? base;
  const merged: Messages = { ...base };
  for (const [key, value] of Object.entries(over)) merged[key] = underlay(base[key], value)!;
  return merged;
}

/**
 * The messages of a page in `locale`: French as is; English from `en`, with the French words laid
 * under it only for `pending` namespaces (deep merge: an English key wins where it exists).
 */
export function messagesFor(locale: string, fr: Messages, en: Messages, pending: readonly string[] = PENDING_EN_NAMESPACES): Messages {
  if (locale !== "en") return fr;
  const messages: Messages = { ...en };
  for (const namespace of pending) {
    const merged = underlay(fr[namespace], en[namespace]);
    if (merged !== undefined) messages[namespace] = merged;
  }
  return messages;
}

/**
 * The groups `namespaces` of `messages`. An entry `group.part` sends only that part of the group
 * (`stores.specialities`); a group or part missing from the messages is left out.
 */
export function pickMessages(messages: AbstractIntlMessages, namespaces: readonly string[]): AbstractIntlMessages {
  const picked: Record<string, AbstractIntlMessages[string]> = {};
  for (const entry of namespaces) {
    const [group, part] = entry.split(".") as [string, string | undefined];
    const value = messages[group];
    if (value === undefined) continue;
    if (part === undefined) {
      picked[group] = value;
      continue;
    }
    const sub = typeof value === "object" ? value[part] : undefined;
    if (sub === undefined) continue;
    const kept = picked[group];
    picked[group] = { ...(typeof kept === "object" ? kept : {}), [part]: sub };
  }
  return picked;
}
