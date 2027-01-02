/**
 * The API's copy of `AUDIT_KINDS` in `@binah/shared` (the API's build never compiles that package);
 * `journal-kinds.spec.ts` holds them equal. Which chip of the owner's « Journal » (story 10-02) each
 * action code of the audit table belongs to; a code no kind lists shows under « Tout » only.
 */
export const JOURNAL_KINDS = ['shops', 'callbacks', 'moderation', 'orders', 'payments', 'settings', 'security'] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export const ACTION_KINDS: Readonly<Record<string, JournalKind>> = {
  SHOP_APPROVED: 'shops',
  SHOP_REFUSED: 'shops',
  SHOP_CHANGES_REQUESTED: 'shops',
  SHOP_REOPENED: 'shops',
  SHOP_CHECK_SEEN: 'shops',
  SHOP_CHECK_CLEARED: 'shops',
  SHOP_PROFILE_CHANGED: 'shops',
  PHONE_CALLBACK_REQUESTED: 'callbacks',
  PHONE_CALLBACK_DONE: 'callbacks',
  SHOP_SUSPENDED: 'moderation',
  SHOP_REINSTATED: 'moderation',
  LISTING_REMOVED: 'moderation',
  LISTING_RESTORED: 'moderation',
  REPORT_DISMISSED: 'moderation',
  REPORT_CLOSED_REMOVED: 'moderation',
  EDITION_COVER_REMOVED: 'moderation',
  // A comment of a rating the owner hid (story 18-04).
  RATING_HIDDEN: 'moderation',
  // A wrong title link the owner takes down (story 15-03).
  TITLE_ALIAS_REMOVED: 'moderation',
  // Two titles the owner joins (story 15-16).
  TITLE_ALIAS_ADDED: 'moderation',
  // A parcel handed over with the reader's code (story 09-01).
  ORDER_HANDED_OVER: 'orders',
  // A new handover code asked by the reader, and a handover the owner confirmed by hand (story 09-03).
  HANDOVER_CODE_RENEWED: 'orders',
  ORDER_HANDED_OVER_BY_ADMIN: 'orders',
  // A reader's dispute on an order: opened, refund agreed by the shop, settled, escalated (story 09-04).
  DISPUTE_OPENED: 'orders',
  DISPUTE_REFUND_AGREED: 'orders',
  DISPUTE_RESOLVED: 'orders',
  DISPUTE_ESCALATED: 'orders',
  // The owner's decision on an escalated dispute (story 09-05).
  DISPUTE_DECIDED: 'orders',
  // Story 08-01: the provider's answers to a reader's payment.
  PAYMENT_SUCCEEDED: 'payments',
  PAYMENT_FAILED: 'payments',
  PAYMENT_UNMATCHED: 'payments',
  // Story 08-11: a reader confirmed a request identical to an earlier one.
  PAYMENT_DUPLICATE_CONFIRMED: 'payments',
  // Story 08-13: an order's money released to its shop, and one paid but not handed over after 7 days.
  ESCROW_RELEASED: 'payments',
  REFUND_CREATED: 'payments',
  REFUND_SENT: 'payments',
  REFUND_FAILED: 'payments',
  ORDER_NOT_HANDED_OVER_SEVEN_DAYS: 'payments',
  // Story 08-14: everything that pays out stopped, and restarted by the owner.
  MONEY_OUT_STOPPED: 'payments',
  MONEY_OUT_RESTARTED: 'payments',
  // Story 08-09: MMGate and the ledger apart, the owner told.
  RECONCILIATION_DRIFT: 'payments',
  // Story 08-05: a shop's payout number, masked in every line.
  PAYOUT_NUMBER_SET: 'payments',
  PAYOUT_NUMBER_CHANGED: 'payments',
  PAYOUT_NUMBER_DECIDED: 'payments',
  PAYOUT_NUMBER_CANCELLED: 'payments',
  PAYOUT_NUMBER_BLOCKED: 'payments',
  // Story 08-06: what became of a shop's payout.
  PAYOUT_SENT: 'payments',
  PAYOUT_FAILED: 'payments',
  PAYOUT_HELD: 'payments',
  // Story 08-19: what the owner decides on a payout.
  PAYOUT_RETRIED: 'payments',
  PAYOUT_CANCELLED: 'payments',
  PAYOUT_NUMBER_CLEARED: 'payments',
  // A reader request the owner hides (story 11-04).
  REQUEST_HIDDEN: 'moderation',
  REQUEST_REPORTED: 'moderation',
  // A book's facts the owner corrects, or whose reports they set aside (story 15-07).
  ISBN_FACTS_CORRECTED: 'moderation',
  ISBN_FACTS_REPORT_DISMISSED: 'moderation',
  TRANSLATION_SWITCHED: 'settings',
  // The rates of « Frais de service » changed in the guichet (story 08-12).
  PRICING_CHANGED: 'settings',
  // The owner records MMGate's fees and their own withdrawals, or undoes a line (story 08-16).
  PROVIDER_FEE_BOOKED: 'payments',
  OWNER_WITHDRAWAL_BOOKED: 'payments',
  OWNER_ENTRY_UNDONE: 'payments',
  // The guichet's second factor (story 10-07).
  SECOND_FACTOR_ENROLLED: 'security',
  SECOND_FACTOR_VERIFIED: 'security',
  SECOND_FACTOR_FAILED: 'security',
  SECOND_FACTOR_RECOVERY_USED: 'security',
  SECOND_FACTOR_RESET: 'security',
};

/** A journal page holds at most this many lines. */
export const JOURNAL_PAGE_MAX = 50;

export function kindOf(action: string): JournalKind | null {
  return Object.hasOwn(ACTION_KINDS, action) ? ACTION_KINDS[action]! : null;
}

export function actionsOf(kind: JournalKind): string[] {
  return Object.keys(ACTION_KINDS).filter((action) => ACTION_KINDS[action] === kind);
}
