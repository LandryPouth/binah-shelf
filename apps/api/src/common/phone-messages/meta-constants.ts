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
