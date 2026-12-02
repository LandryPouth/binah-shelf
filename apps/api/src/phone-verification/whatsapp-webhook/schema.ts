import { z } from 'zod';
import { WAMID } from '../../common/phone-messages/whatsapp-cloud-code-sender.js';

/**
 * Meta's webhook body, read 02/12/2026 on
 * https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples and the
 * status reference: `{ object: 'whatsapp_business_account', entry: [{ id, changes: [{ field:
 * 'messages', value: { messaging_product, metadata: { display_phone_number, phone_number_id },
 * contacts?, messages?, statuses?: [{ id, status, timestamp, recipient_id, errors?: [{ code,
 * title, … }] }] } }] }] }`. Only what a delivery status needs is read; unknown fields are
 * dropped (zod strips them), and every list is bounded. A status is parsed on its own
 * (`STATUS`), so one malformed entry does not drop the others.
 */
export const ENVELOPE = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z
    .array(
      z.object({
        changes: z.array(z.object({ field: z.string().max(64), value: z.unknown() })).max(100),
      }),
    )
    .max(100),
});

/** A `messages` change: the phone number it is for, and its statuses (unparsed one by one). */
export const MESSAGES_VALUE = z.object({
  metadata: z.object({ phone_number_id: z.string().max(64) }),
  statuses: z.array(z.unknown()).max(1000).optional(),
});

/** One status: the message id, Meta's word, its Unix time in seconds, and its first error code. */
export const STATUS = z.object({
  id: z.string().regex(WAMID),
  status: z.string().regex(/^[a-z_]{1,32}$/),
  timestamp: z.string().regex(/^[0-9]{1,12}$/),
  errors: z
    .array(z.object({ code: z.number().int().optional() }))
    .max(20)
    .optional(),
});

export type MetaStatus = z.infer<typeof STATUS>;
