/**
 * The owner's « Journal » (story 10-02): which kind each action code of the audit table belongs
 * to, for the chips « Boutiques · Rappels · Modération · Commandes · Paiements · Réglages · Sécurité ». One table: a later story that
 * writes a new code adds it here (and its `journal.actions.<CODE>` message), and the journal shows
 * it with no other change. `apps/web/__tests__/audit-actions.test.ts` fails naming any code written
 * in `apps/api/src` that is missing here or has no message.
 */
export const AUDIT_KIND_NAMES = ["shops", "callbacks", "moderation", "orders", "payments", "settings", "security"] as const;
export type AuditKind = (typeof AUDIT_KIND_NAMES)[number];

export const AUDIT_KINDS = {
  // A shop's application and its public page (stories 03-02, 03-04, 03-07, 04-11).
  SHOP_APPROVED: "shops",
  SHOP_REFUSED: "shops",
  SHOP_CHANGES_REQUESTED: "shops",
  SHOP_REOPENED: "shops",
  SHOP_CHECK_SEEN: "shops",
  SHOP_CHECK_CLEARED: "shops",
  SHOP_PROFILE_CHANGED: "shops",
  // « Rappel demandé » and « Fait » (story 03-04).
  PHONE_CALLBACK_REQUESTED: "callbacks",
  PHONE_CALLBACK_DONE: "callbacks",
  // What the owner takes down (epic 10 stories 10-03 to 10-05, epic 15's cover removal).
  SHOP_SUSPENDED: "moderation",
  SHOP_REINSTATED: "moderation",
  LISTING_REMOVED: "moderation",
  LISTING_RESTORED: "moderation",
  REPORT_DISMISSED: "moderation",
  REPORT_CLOSED_REMOVED: "moderation",
  EDITION_COVER_REMOVED: "moderation",
  RATING_HIDDEN: "moderation",
  // A wrong title link the owner takes down (story 15-03).
  TITLE_ALIAS_REMOVED: "moderation",
  // Two titles the owner joins (story 15-16).
  TITLE_ALIAS_ADDED: "moderation",
  // A parcel handed over with the reader's code (story 09-01).
  ORDER_HANDED_OVER: "orders",
  // A new handover code asked by the reader, and a handover the owner confirmed by hand (story 09-03).
  HANDOVER_CODE_RENEWED: "orders",
  ORDER_HANDED_OVER_BY_ADMIN: "orders",
  // A reader's dispute on an order: opened, refund agreed by the shop, settled, escalated (story 09-04).
  DISPUTE_OPENED: "orders",
  DISPUTE_REFUND_AGREED: "orders",
  DISPUTE_RESOLVED: "orders",
  DISPUTE_ESCALATED: "orders",
  // The owner's decision on an escalated dispute (story 09-05).
  DISPUTE_DECIDED: "orders",
  // A reader's payment the provider confirmed, refused, or confirmed for an order that could no longer
  // be paid (late or suspended shop: booked and refunded by 08-04 / 08-07), story 08-01.
  PAYMENT_SUCCEEDED: "payments",
  PAYMENT_FAILED: "payments",
  PAYMENT_UNMATCHED: "payments",
  // A reader who confirmed a request identical to an earlier one (story 08-11).
  PAYMENT_DUPLICATE_CONFIRMED: "payments",
  // Story 08-13: an order's money released to its shop, and one paid but not handed over after 7 days.
  ESCROW_RELEASED: "payments",
  REFUND_CREATED: "payments",
  REFUND_SENT: "payments",
  REFUND_FAILED: "payments",
  ORDER_NOT_HANDED_OVER_SEVEN_DAYS: "payments",
  // The money going out stopped for everyone, and restarted by the owner (story 08-14).
  MONEY_OUT_STOPPED: "payments",
  MONEY_OUT_RESTARTED: "payments",
  // The night found MMGate and the ledger apart, and the owner was told (story 08-09).
  RECONCILIATION_DRIFT: "payments",
  // A shop's payout number: first set, a change confirmed, the admin's decision, a change cancelled.
  PAYOUT_NUMBER_SET: "payments",
  PAYOUT_NUMBER_CHANGED: "payments",
  PAYOUT_NUMBER_DECIDED: "payments",
  PAYOUT_NUMBER_CANCELLED: "payments",
  PAYOUT_NUMBER_BLOCKED: "payments",
  // Story 08-06: what became of a shop's payout.
  PAYOUT_SENT: "payments",
  PAYOUT_FAILED: "payments",
  PAYOUT_HELD: "payments",
  // Story 08-19: what the owner decides on a payout.
  PAYOUT_RETRIED: "payments",
  PAYOUT_CANCELLED: "payments",
  PAYOUT_NUMBER_CLEARED: "payments",
  // A reader request the owner hides (story 11-04).
  REQUEST_HIDDEN: "moderation",
  REQUEST_REPORTED: "moderation",
  // A book's facts the owner corrects, or whose reports they set aside (story 15-07).
  ISBN_FACTS_CORRECTED: "moderation",
  ISBN_FACTS_REPORT_DISMISSED: "moderation",
  // The owner's settings (story 12-05's translation switch, story 08-12's rates).
  TRANSLATION_SWITCHED: "settings",
  PRICING_CHANGED: "settings",
  // The owner records MMGate's fees and their own withdrawals, or undoes a line (story 08-16).
  PROVIDER_FEE_BOOKED: "payments",
  OWNER_WITHDRAWAL_BOOKED: "payments",
  OWNER_ENTRY_UNDONE: "payments",
  // The guichet's second factor (story 10-07): set up, a code given, a wrong code, a recovery code used, the reset script.
  SECOND_FACTOR_ENROLLED: "security",
  SECOND_FACTOR_VERIFIED: "security",
  SECOND_FACTOR_FAILED: "security",
  SECOND_FACTOR_RECOVERY_USED: "security",
  SECOND_FACTOR_RESET: "security",
} as const satisfies Record<string, AuditKind>;

/**
 * Codes no code writes any more but that past lines still hold (review 1, P3): book references
 * reviewed on the desk (story 04-05, dropped by 04-08: the migration `no_reference_moderation` keeps
 * the lines) and a refused change of a shop's page (story 03-07, replaced by live edits in 04-11).
 * They belong to no kind (« Tout » only) and still have their `journal.actions.<CODE>` message.
 */
export const HISTORICAL_AUDIT_ACTIONS = [
  "REFERENCE_APPROVED",
  "REFERENCE_CORRECTED",
  "REFERENCE_MERGED",
  "REFERENCE_REFUSED",
  "SHOP_PROFILE_CHANGE_REFUSED",
] as const;

export type AuditAction = keyof typeof AUDIT_KINDS;
export const AUDIT_ACTIONS = Object.keys(AUDIT_KINDS) as AuditAction[];

/** The kind of `action`, or null for a code no kind lists (a historical code: it shows under « Tout », named). */
export function auditKindOf(action: string): AuditKind | null {
  return Object.hasOwn(AUDIT_KINDS, action) ? AUDIT_KINDS[action as AuditAction] : null;
}

/** The codes of `kind`, for the API's `action IN (…)`. */
export function auditActionsOf(kind: AuditKind): AuditAction[] {
  return AUDIT_ACTIONS.filter((action) => AUDIT_KINDS[action] === kind);
}

/** A journal page holds at most this many lines (`GET /v1/admin/journal`). */
export const JOURNAL_PAGE_MAX = 50;

