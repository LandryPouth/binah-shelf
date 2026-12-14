/**
 * What other API modules may use from `notifications` (epic 11's `## Boundaries`): the module, and
 * the service to queue a notification in their transaction, deliver it after the commit, and
 * register what their kind of message says. The outbox table, the sweep and the sender stay inside.
 */
export { NotificationsModule } from '../notifications.module.js';
export {
  MAX_ATTEMPTS,
  NotificationsService,
  PREFERENCE_KIND_OF,
  type NotificationRef,
  type NotificationRenderer,
  type NotifyInput,
  type QueuedNotification,
} from '../notifications.service.js';
