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
  /** Story 09-02: « {shop} a accepté votre commande {ref}. Suivez-la dans l'application. » */
  order_accepted: 'WHATSAPP_TEMPLATE_ORDER_ACCEPTED',
  /** Story 09-02: « Votre commande {ref} chez {shop} est {prête à être livrée|prête au retrait}. Votre code est dans l'application. » Never the code. */
  order_ready: 'WHATSAPP_TEMPLATE_ORDER_READY',
  /** Story 09-02: « Votre commande {ref} chez {shop} vous a été remise. Un problème ? Dites-le dans l'application. » */
  order_handed_over: 'WHATSAPP_TEMPLATE_ORDER_HANDED_OVER',
} as const;
