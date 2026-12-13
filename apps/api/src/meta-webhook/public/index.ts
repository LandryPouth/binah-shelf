/**
 * What other API modules may use from `meta-webhook` (story 11-02): the module, the registry where
 * a domain registers the owner of its message ids and its inbound handler, `applyPending` once a
 * send stored its id, the dev player, and Meta's status words and event timing. The controller,
 * the signature and the event table's rules stay inside.
 */
export { MetaWebhookModule } from '../meta-webhook.module.js';
export {
  MetaWebhookHandlers,
  type InboundHandler,
  type InboundMessage,
  type InboundResult,
  type StatusEvent,
  type StatusOutcome,
  type StatusOwner,
} from '../handlers.js';
export { MetaWebhookService, type WebhookTally } from '../meta-webhook.service.js';
export { MetaWebhookDevPlayer, type DevEvent } from '../dev-player.js';
export { EVENT_MAX_AGE_MS, EVENT_MAX_SKEW_MS, eventTiming, type EventTiming, metaStatus, type MetaStatusWord } from '../event-rules.js';
export { DEV_PHONE_NUMBER_ID } from '../config.js';
