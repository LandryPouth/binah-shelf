import type { NotificationStatus } from '../generated/prisma/enums.js';
import type { MetaStatusWord } from '../meta-webhook/public/index.js';

/**
 * Where Meta's statuses move a sent notification (story 11-02): SENT → DELIVERED → READ, and FAILED
 * from SENT only, like epic 03's codes. `read` never goes back to `delivered`; a delivered message is
 * never « failed » later. The statuses an update to `to` may start from: the update's condition.
 */
export function previousNotificationStatuses(to: MetaStatusWord): NotificationStatus[] {
  switch (to) {
    case 'DELIVERED':
      return ['SENT'];
    case 'READ':
      return ['SENT', 'DELIVERED'];
    case 'FAILED':
      return ['SENT'];
    case 'SENT':
      return [];
  }
}

/** The words that turn a number's WhatsApp messages off or back on (trimmed, case and accents ignored). */
export type OptOutWord = 'STOP' | 'START';

export function optOutWord(text: string): OptOutWord | null {
  const word = text
    .trim()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase();
  if (word === 'STOP' || word === 'ARRET') return 'STOP';
  if (word === 'START') return 'START';
  return null;
}

/** The confirmation of « STOP » / « START », in the number owner's language (French when none). */
export const OPT_OUT_REPLIES: Readonly<Record<OptOutWord, Record<'fr' | 'en', string>>> = {
  STOP: {
    fr: 'Binah Shelf ne vous enverra plus de messages WhatsApp. Répondez START pour les réactiver.',
    en: 'Binah Shelf will send you no more WhatsApp messages. Reply START to turn them back on.',
  },
  START: {
    fr: 'Les messages WhatsApp de Binah Shelf sont réactivés. Répondez STOP pour les couper.',
    en: 'WhatsApp messages from Binah Shelf are back on. Reply STOP to turn them off.',
  },
};
