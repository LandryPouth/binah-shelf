import { charLength } from "./text.ts";

/**
 * « Un souci avec cette commande ? » (story 09-04, rule R4 of `docs/product/business-rules.md`):
 * the closed list of reasons a reader may open a dispute for, in the order the form lists them,
 * with the proof each one asks and when it can be opened. Read by the API (`disputes`) and the web.
 * There is no `OTHER`: a change of mind, a book already read or found cheaper are not reasons.
 *
 * - `when`: `BEFORE_HANDOVER` (no code typed, 3 days after « Acceptée » or « Prête ») or
 *   `AFTER_HANDOVER` (within 24 h of the handover);
 * - `photos`: the photos required, at least `min` (the form takes up to `DISPUTE_RULES.photosMax`);
 * - `allItems`: the dispute is about the whole order (every line), the reader ticks no book;
 * - `escalatesAtOnce`: the owner sees it at once (a code typed without the books: rare, a fraud signal).
 */
export const DISPUTE_REASONS = {
  NOT_HANDED_OVER: { when: "BEFORE_HANDOVER", photos: { min: 0 }, allItems: true, escalatesAtOnce: false },
  CODE_CONTESTED: { when: "AFTER_HANDOVER", photos: { min: 0 }, allItems: true, escalatesAtOnce: true },
  WRONG_BOOK: { when: "AFTER_HANDOVER", photos: { min: 1 }, allItems: false, escalatesAtOnce: false },
  CONDITION_NOT_AS_DESCRIBED: { when: "AFTER_HANDOVER", photos: { min: 1 }, allItems: false, escalatesAtOnce: false },
  DAMAGED_OR_PAGES_MISSING: { when: "AFTER_HANDOVER", photos: { min: 1 }, allItems: false, escalatesAtOnce: false },
  MISSING_BOOK: { when: "AFTER_HANDOVER", photos: { min: 0 }, allItems: false, escalatesAtOnce: false },
} as const satisfies Record<
  string,
  { when: "BEFORE_HANDOVER" | "AFTER_HANDOVER"; photos: { min: number }; allItems: boolean; escalatesAtOnce: boolean }
>;

export type DisputeReason = keyof typeof DISPUTE_REASONS;
export const DISPUTE_REASON_KEYS = Object.keys(DISPUTE_REASONS) as DisputeReason[];

/** « Je ne suis pas d'accord »: the shop's reasons, always with a text. */
export const DISPUTE_DISAGREE_REASONS = ["BOOK_AS_DESCRIBED", "CHECKED_AT_HANDOVER", "NOT_THIS_SHOP_BOOK", "OTHER"] as const;
export type DisputeDisagreeReason = (typeof DISPUTE_DISAGREE_REASONS)[number];

/** A dispute's steps (`Dispute.status`): `DECIDED` is the owner's (story 09-05). */
export const DISPUTE_STATUSES = ["OPEN", "SHOP_ANSWERED", "RESOLVED", "ESCALATED", "DECIDED"] as const;
export type DisputeStatusName = (typeof DISPUTE_STATUSES)[number];

/**
 * The numbers of the dispute rules, as the API checks them. Hours and days are counted on the
 * server's clock from the order's own dates, never sent by the web.
 */
export const DISPUTE_RULES = {
  /** A message's text, trimmed, in code points. */
  textMin: 10,
  textMax: 1000,
  /** Photos of one message. */
  photosMax: 3,
  /** An `AFTER_HANDOVER` reason opens within this many hours of `handedOverAt` (owner, 14/12/2026). */
  windowHours: 24,
  /** `NOT_HANDED_OVER` opens once the order was accepted (or ready) this many days ago without handover. */
  notHandedOverDays: 3,
  /** A party may ask Binah Shelf's help this many hours after the opening. */
  escalateAfterHours: 24,
  /** The shop's silence this long after the opening escalates the dispute. */
  shopSilenceHours: 48,
  /** A dispute still unsettled this many days after the opening escalates. */
  unsettledDays: 3,
  /** A reader's disputes opened over `readerWindowDays` past which the next one goes to the owner at once. */
  readerDisputesBeforeEscalation: 3,
  readerWindowDays: 90,
  /** At most one « la boutique vous a répondu » message per dispute this often (review 09-04 P2); a refund always tells. */
  readerNoticeHours: 1,
} as const;

/**
 * The owner's decision (story 09-05), as the API checks it: an outcome and the side it goes against
 * that go together (a refund: the shop or no one; no refund: the reader or no one), and a reason of
 * 10 to 500 characters, kept on the dispute and in the journal.
 */
export const DISPUTE_DECISION_RULES = {
  outcomes: ["REFUND_ALL", "REFUND_ITEMS", "NO_REFUND"],
  sides: { REFUND_ALL: ["SHOP", "NONE"], REFUND_ITEMS: ["SHOP", "NONE"], NO_REFUND: ["READER", "NONE"] },
  reasonMin: 10,
  reasonMax: 500,
} as const;
export type DisputeDecisionOutcome = (typeof DISPUTE_DECISION_RULES.outcomes)[number];
export type DisputeDecidedAgainstName = "SHOP" | "READER" | "NONE";

/** The text as the API keeps it: trimmed, runs of spaces made one (line breaks kept, at most one blank line). */
export function tidyDisputeText(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whether `text` may be sent: 10 to 1 000 characters once tidied. */
export function disputeTextFits(text: string): boolean {
  const length = charLength(tidyDisputeText(text));
  return length >= DISPUTE_RULES.textMin && length <= DISPUTE_RULES.textMax;
}
