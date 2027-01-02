import type { AbstractIntlMessages } from "next-intl";

/**
 * The message groups the browser receives. Server components read every message on
 * the server; only what a client component needs is sent down, per segment, so the
 * seller's and the admin's copy never reach an anonymous reader's page.
 */
/** The refusals of a rating's writes (story 18-04), and « Trop d'essais ». */
const RATING_ERRORS = ["errors.RATING_WINDOW_CLOSED", "errors.RATING_ALREADY_SENT", "errors.RATING_OWN_SHOP", "errors.RATING_ALREADY_ANSWERED", "errors.RATING_NOT_FOUND", "errors.RATE_LIMITED"] as const;

export const CLIENT_NAMESPACES = {
  /**
   * Every page: the reader bar and its live search (with the books' condition names, and the
   * suggestions and recent searches its phone drawer shows before typing), the offline pill,
   * the error boundaries, the global overlays (auth modal), and the emailed-link pages with
   * the « confirmez » reminder, and the language switcher of the footer and the account menu (story 12-01);
   * « Traduit automatiquement · Voir l’original » under a shop's words on a book page (story 12-04); the other title a live search row matched, its book page line and the admin's « Retirer ce titre » (story 15-03);
   * the terms to accept, on whatever page the account is, and « Supprimer mon compte » from there (story 13-03).
   */
  root: ["app", "shell", "nav", "liveSearch", "search.card", "search.discover", "search.filters.rayonChips", "book", "states", "auth", "accountEmails", "language", "translation", "titleAlias", "terms", "myAccount.delete", "myAccount.errors", "myAccount.reauth"],
  /**
   * /search: the result cards and the grid's next pages, rendered in the browser after the
   * first; the filters, their drawer and the phone's dock (its ↑ bubble says « Haut de page »,
   * the shell's own words); an ISBN search's edition labels and « Autres éditions de ce livre »
   * (story 04-01); « Paru en anglais sous le titre … » under a card found by another title (story 15-03).
   */
  search: ["book", "search", "nav", "shell", "catalogEditions", "titleAlias"],
  /** /account: its sections and forms, the password fields' labels, the sign-out toasts, « Renvoyer le lien », « Langue » (story 12-01), « Ce qu’on vous envoie » and its WhatsApp code steps (story 11-03). */
  account: ["myAccount", "auth", "accountEmails", "shell", "language", "notificationPrefs", "phoneCode", "ratings.account", "ratings.tags"],
  /** /stores/<slug>: « Partager » and its toasts, « Le rayon » with its search and next copies (the result cards, an ISBN's edition labels, the other title a card matched: story 15-03). */
  stores: ["book", "search", "stores", "catalogEditions", "titleAlias", "ratings.store", "ratings.hide", "ratings.tags", "ratings.starsValue", "ratings.failed", "ratings.anonymous", "shell.close", ...RATING_ERRORS],
  /** /help (story 10-01): « Une idée ? », its characters left, « Envoyer » and its toasts. */
  help: ["ideas"],
  /** /shelf: the kept copies (their cards: condition names, « Plus en stock ») and the hearts that take one off, with their error toasts. */
  shelf: ["shelf", "search", "book", "copyLanguage"],
  /** The heart of a copy's page (story 06-06): its labels and error toasts only. */
  keepHeart: ["shelf"],
  /** « Ajouter au panier » on a copy's page (story 07-01): its label, toasts and errors only; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` (story 12-02). */
  addToCart: ["cart", "shelf", "states.rateLimited", "errors"],
  /** /cart (story 07-01): the lines, the summary, « Passer la commande » and its errors; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` (story 12-02). */
  cart: ["cart", "book", "orders", "serviceFee", "states.rateLimited", "errors", "copyLanguage"],
  /** /orders and /orders/<ref> (story 07-05): the tabs, the rows and their next pages, « Annuler la commande », « Remettre dans le panier » (a cart write: « Trop d’essais », story 14-03); « Écrire à … sur WhatsApp » (story 11-08); the order page's « Frais de service » and its explanation (story 08-03). */
  orders: ["orders", "orderContact", "orderTimeline", "book", "states.rateLimited", "serviceFee", "copyLanguage", "ratings.reader", "ratings.contact", "ratings.tags", "ratings.starsValue", "ratings.starsLegend", "ratings.tagsLegend", "ratings.sent", "ratings.count", "ratings.tooLong", "ratings.anonymous", "ratings.failed", ...RATING_ERRORS],
  /** /orders/<ref>/dispute (story 09-04): the form, the thread, its actions and toasts; a refusal's sentence from `errors`. */
  orderDispute: ["disputes", "errors", "copyLanguage"],
  /** /checkout (story 07-04): the modes, the address and pickup forms, the summary, « Payer » and its errors; « Trop d’essais » (story 14-03); a refusal's sentence from `errors` and a refused field’s rule from `validation` (story 12-02). */
  checkout: ["checkout", "book", "states.rateLimited", "serviceFee", "errors", "validation", "copyLanguage"],
  /**
   * /sell/onboarding: the steps of « Ouvrir ma boutique » (story 03-03), its WhatsApp code step
   * (03-02), the shops' public words its live preview borrows (place, specialities), and the
   * contact-details warning under the tagline (story 14-02).
   */
  onboarding: ["onboarding", "phoneCode", "stores", "contactGuard"],
  /**
   * /admin: the guichet's queue, the application's detail and its decisions, and the
   * specialities' and kinds' names only (story 03-04; the book references' words went with
   * their review, story 04-08); the conditions' names of a « Signalement » row (story 10-05).
   */
  admin: ["adminDesk", "stores.specialities", "stores.activityTypes", "book.conditions"],
  /** /admin/translation (story 12-05): the switch, its reason, the costs and the circuit. */
  adminTranslation: ["adminTranslation"],
  /** /admin/settings (story 08-12): the rates, their example and changes, the form, its confirmation and refusals. */
  adminSettings: ["adminSettings", "errors.PRICING_STALE", "errors.PRICING_UNCHANGED"],
  /** /admin/money (story 08-09): the comparisons, their detail, the totals, the shops and « Comparer maintenant ». */
  adminMoney: ["adminMoney"],
  /** /admin/money/entries (story 08-16): « à vous », the rows, the form, its confirmation and refusals, the undo. */
  adminMoneyEntries: ["ownerEntries", "errors.ENTRY_ID_TAKEN", "errors.ENTRY_ALREADY_UNDONE", "errors.PERIOD_OVERLAP", "errors.PERIOD_NOT_OVER"],
  /** /admin/money/payouts (story 08-19): the gate, the payouts, why they wait, the dialogs and the refusals. */
  adminPayouts: ["adminPayouts", "heldReasons", "errors.STOP_CHANGED", "errors.PAYOUT_NOT_PAYABLE", "errors.PAYOUT_ABOVE_DAILY_LIMIT", "errors.PAYOUT_NO_ROOM", "errors.PAYOUT_NOT_HELD", "errors.PAYOUT_NOT_CANCELLABLE", "errors.PAYOUT_NOT_FOUND", "errors.PAYOUT_NUMBER_NOT_REFUSED"],
  /** /admin/ideas (story 10-01): the rows, their author line, « Marquer lue » and its toasts. */
  adminIdeas: ["adminIdeas"],
  /** /admin before the second factor (story 10-07): the code screen, the setup, the recovery codes and their toasts. */
  secondFactor: ["secondFactor"],
  /** /admin/journal (story 10-02): the chips, the rows, « avant → après » and « Plus ancien ». */
  adminJournal: ["journal"],
  /** /admin/orders (story 09-03): the ref search, the order's rows and statuses, « Confirmer la remise » with its reason and toasts. */
  adminOrders: ["adminOrders", "orders.statuses", "orders.modes"],
  /** /admin/disputes (story 09-05): the rows, the dispute's steps, books, thread and counts, the decision form, its overlay and toasts. */
  adminDisputes: ["adminDisputes", "adminDesk.wait", "disputes.reasons", "disputes.disagreeReasons", "disputes.thread", "copyLanguage"],
  /** /admin/catalogue (story 10-04): the search, the chips, the rows, the reason overlay and its toasts; the conditions' names. */
  adminCatalogue: ["adminCatalogue", "book.conditions"],
  /**
   * /seller/studio/<draft> (story 15-06, the one studio of /seller/books/new and /seller/books/<id>): its steps, save indicator, missing list and actions (`studio`), a publish refusal's sentence (`errors`); the form, its edition search (the editions' labels), the
   * condition names, its toasts; its photo section (story 04-03); « Pas dans le catalogue ? » and the
   * rayons' names its chips show (story 04-04). /seller/books/{id} (story 04-06): the same form in
   * edit mode, with « Mes livres »'s words (states, actions, confirmations, toasts). The
   * contact-details warnings under the description (story 14-02). « L'ISBN d'abord »: the lookup's states, the change-ISBN confirmation and « Signaler une erreur » (story 15-07). The condition a request accepts, said when the copy will not answer it (story 11-09 review).
   */
  listingForm: ["isbnFirst", "listingForm", "studio", "book", "catalogEditions", "listingPhotos", "search.filters.rayonNames", "myBooks", "contactGuard", "validation", "errors", "titleAlias.languages", "storefront.suspended", "requests.form.conditions"],
  /**
   * /seller/books (story 04-06): a refused reference's row, its « Supprimer », confirmation and toasts (D1, review round 1);
   * the stock's − / + and « Corriger un stock » with its reasons, errors and toasts (story 05-01), and its history (« Derniers mouvements », story 05-03);
   * the row note « Stock bas » and « Alerte stock bas à » with its toasts (story 05-04); « À compléter » with its missing codes (story 15-06).
   */
  myBooks: ["myBooks", "stock", "stockHistory", "stockHolds", "stockAlerts", "studio.missingShort", "storefront.suspended"],
  /** /seller/*: the seller bar replaces the reader's; the « confirmez » reminder stays. */
  seller: ["app", "shell", "sellerNav", "states", "accountEmails"],
  /**
   * /seller « Ma vitrine » (story 03-07): its edits, the reason and the status of a request, the
   * shops' public words it previews (place, specialities, kinds) and the application's field errors (03-03);
   * the contact-details warnings under its texts (story 14-02).
   */
  storefront: ["storefront", "stores", "onboarding.errors", "contactGuard"],
  /** /seller/settings (story 07-03): the zones, the pickup hours and the pause, with the delays' names the book page shows too; a refused field’s rule from `validation` (story 12-02); the password field’s « Afficher » (story 08-05). */
  sellerSettings: ["sellerSettings", "book.receive", "contactGuard", "errors", "validation", "auth.fields"],
  /** /seller/ratings (story 18-04): the rows, « Répondre » and its refusals. */
  sellerRatings: ["ratings.seller", "ratings.store", "ratings.contact", "ratings.tags", "ratings.starsValue", "ratings.count", "ratings.tooLong", "ratings.anonymous", "ratings.failed", "shell.close", ...RATING_ERRORS],
  /** /seller/orders (story 07-06): « Accepter », its toasts and errors. */
  sellerParcels: ["sellerParcels", "storefront.suspended"],
  /** /requests (stories 11-01, 11-04): the form with its field errors, toasts and the cities' names; the tabs and rows, a found copy's condition from `book`; the drawer's « Fermer »; a refusal's sentence from `errors`; « Trop d’essais ». */
  requests: ["requests", "search.filters.cities", "states.rateLimited", "errors", "book.conditions", "shell.close", "notificationPrefs.errors"],
  /** /seller/requests (stories 11-01, 11-09): « Demandé N fois », « Je l’ai » (a link to the studio), « Signaler » with its toasts; a refusal’s sentence from `errors`. */
  sellerRequests: ["sellerRequests", "states.rateLimited", "errors", "requests.form.conditions"],
  /** /seller/orders/<ref> (story 07-07): the parcel, its checklist and « Colis prêt », and 07-06’s « Accepter » on a paid order;
   * the pickup half-day and the delivery delay worded in the page's language (`useHandoverWords`, story 16-04); the order's timeline (story 09-02). */
  sellerParcel: ["sellerParcel", "sellerParcels", "disputes", "errors", "book.conditions", "orderContact", "storefront.suspended", "orders.slot", "orders.weekdays", "orders.delays", "orderTimeline", "copyLanguage", "ratings.shop", "ratings.tags", "ratings.sent", "ratings.failed"],
  /** / signed in (story 11-07): « Vos goûts », its chips, « Plus tard », « Mettre à jour » and its errors. */
  connectedHome: ["connectedHome.tastes"],
  /** /dev/whatsapp (story 11-02, development only): the simulated outbox, its statuses and its buttons. */
  devWhatsapp: ["devWhatsapp"],
} as const;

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
