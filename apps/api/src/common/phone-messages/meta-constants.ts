/**
 * Meta WhatsApp facts shared by the sender (03-02) and the webhook (03-06), with no Nest module
 * or sender implementation behind them: a module may read them without depending on either.
 */

/** A `wamid` as Meta returns it; anything else is dropped (Meta's answers are untrusted). */
export const WAMID = /^wamid\.[A-Za-z0-9_=+/-]{1,200}$/;

/** The Cloud API sender's variables, all three or none. */
export const WHATSAPP_VARIABLES = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_NAME'] as const;

/** Whether the Cloud API sender is the one in use: its three variables are set. */
export function cloudApiConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return WHATSAPP_VARIABLES.every((name) => Boolean(env[name]?.trim()));
}

/** The Cloud API connection the message sender shares with the code sender (story 11-01). */
export const WHATSAPP_CONNECTION_VARIABLES = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'] as const;

/** The approved Meta template of each message kind (story 11-01): all of them, or none. */
export const WHATSAPP_MESSAGE_TEMPLATE_VARIABLES = {
  request_answered: 'WHATSAPP_TEMPLATE_REQUEST_ANSWERED',
  /** Story 11-04: « Votre livre « {title} » est en vente chez {shop} : {price} ». */
  request_found: 'WHATSAPP_TEMPLATE_REQUEST_FOUND',
  /** Story 11-06: « Prix en baisse sur votre étagère : {title} passe à {price}. Livres en baisse : {count}. » */
  shelf_price_drop: 'WHATSAPP_TEMPLATE_SHELF_PRICE_DROP',
  /** Story 11-06: « {title} est de retour en stock chez {shop} : {price}. » */
  shelf_back_in_stock: 'WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK',
  /**
   * Story 09-02, parameters in this order: shop, ref, link. Text for Meta (Utility, fr; en alike):
   * « {{1}} a accepté votre commande {{2}}. Suivez-la ici : {{3}} »
   */
  order_accepted: 'WHATSAPP_TEMPLATE_ORDER_ACCEPTED',
  /**
   * Story 09-02, parameters in this order: shop, ref, ready words (« prête à être livrée » / « prête
   * au retrait »), link. Never the code. Text for Meta: « Votre commande {{2}} chez {{1}} est {{3}}.
   * Votre code de remise est dans l'application : {{4}} »
   */
  order_ready: 'WHATSAPP_TEMPLATE_ORDER_READY',
  /**
   * Story 09-02, parameters in this order: shop, ref, link. Text for Meta: « Votre commande {{2}}
   * chez {{1}} vous a été remise. Le détail de la commande : {{3}} » (no promise of a dispute flow
   * before 09-04 lands).
   */
  order_handed_over: 'WHATSAPP_TEMPLATE_ORDER_HANDED_OVER',
  /**
   * Story 09-04, to the shop's owner, parameters in this order: ref, link. Never the reader's text,
   * name or photos. Text for Meta (Utility, fr; en alike): « Un lecteur signale un souci sur la
   * commande {{1}}. Répondez-lui sous 48 h : {{2}} »
   */
  dispute_opened: 'WHATSAPP_TEMPLATE_DISPUTE_OPENED',
  /**
   * Story 09-04, to the reader, parameters in this order: shop, ref, link. Never the shop's text.
   * Text for Meta: « {{1}} a répondu à votre signalement sur la commande {{2}} : {{3}} »
   */
  dispute_answered: 'WHATSAPP_TEMPLATE_DISPUTE_ANSWERED',
  /**
   * Story 09-05, to the reader and to the shop's owner, parameters in this order: ref, link (the
   * reader's order page or the shop's parcel page). Never the owner's reason nor the outcome. Text for
   * Meta (Utility, fr; en alike): « Binah Shelf a tranché le litige de la commande {{1}}. Le détail : {{2}} »
   */
  dispute_decided: 'WHATSAPP_TEMPLATE_DISPUTE_DECIDED',
  /**
   * Story 08-05, to a shop's current payout number, parameters in this order: shop, date the new
   * number takes over, link to « Versements ». Never a number. Text for Meta (Utility, fr; en
   * alike): « Le numéro de versement de {{1}} va changer le {{2}}. Ce n'est pas vous ? Annulez ici
   * et contactez-nous : {{3}} »
   */
  payout_number_changing: 'WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING',
  /**
   * Story 08-06, to the shop's owner, parameters in this order: amount sent, masked payout number,
   * « en 1 envoi » / « en 3 envois ». Text for Meta (Utility, fr): « Versement envoyé : {{1}} vers
   * {{2}}, {{3}}. » ; en: « Payout sent: {{1}} to {{2}}, {{3}}. »
   */
  payout_sent: 'WHATSAPP_TEMPLATE_PAYOUT_SENT',
  /**
   * Story 08-06, to the shop's owner, parameters in this order: masked payout number, link to
   * « Versements ». Text for Meta (Utility, fr): « L'opérateur a refusé votre numéro de versement
   * {{1}}. Votre argent reste disponible. Vérifiez votre numéro : {{2}} » ; en: « The operator refused
   * your payout number {{1}}. Your money stays available. Check your number: {{2}} »
   */
  payout_number_refused: 'WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED',
  /**
   * Story 08-07. Parameters: {{1}} the amount sent, {{2}} the order.
   * fr: « Remboursement envoyé : {{1}} pour la commande {{2}}, sur le numéro qui a payé. »
   * en: “Refund sent: {{1}} for order {{2}}, to the number that paid.”
   */
  refund_sent: 'WHATSAPP_TEMPLATE_REFUND_SENT',
} as const;
