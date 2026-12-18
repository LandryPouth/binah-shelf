import { DISPUTE_REASON_KEYS, DISPUTE_REASONS, DISPUTE_RULES } from './dispute-rules.js';
import { DisputeReason } from '../generated/prisma/enums.js';
import { canEscalate, disputeItems, escalationDue, openableReasons, photosMissing, refundOf, windowOpenFor } from './dispute-window.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = new Date('2026-12-18T10:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

const handedOver = (msAgo: number) => ({ status: 'HANDED_OVER' as const, acceptedAt: ago(msAgo + DAY), readyAt: ago(msAgo + HOUR), handedOverAt: ago(msAgo) });
const ready = (msAgo: number) => ({ status: 'READY_FOR_HANDOVER' as const, acceptedAt: ago(msAgo), readyAt: ago(msAgo), handedOverAt: null });

describe('the dispute reasons (story 09-04, rule R4)', () => {
  it('are the six of the shared table, the same as the database enum, and none is OTHER', () => {
    expect([...DISPUTE_REASON_KEYS].sort()).toEqual(Object.values(DisputeReason).sort());
    expect(DISPUTE_REASON_KEYS).not.toContain('OTHER');
    expect(DISPUTE_REASONS.WRONG_BOOK.photos.min).toBe(1);
    expect(DISPUTE_REASONS.CONDITION_NOT_AS_DESCRIBED.photos.min).toBe(1);
    expect(DISPUTE_REASONS.DAMAGED_OR_PAGES_MISSING.photos.min).toBe(1);
    expect(DISPUTE_REASONS.NOT_HANDED_OVER.photos.min).toBe(0);
    expect(DISPUTE_REASONS.MISSING_BOOK.photos.min).toBe(0);
    expect(DISPUTE_REASONS.CODE_CONTESTED.escalatesAtOnce).toBe(true);
  });
});

describe('the window (24 h after the handover; NOT_HANDED_OVER after 3 days without one)', () => {
  it('a reason after the handover opens 2 h after it, not 25 h after', () => {
    expect(windowOpenFor('DAMAGED_OR_PAGES_MISSING', handedOver(2 * HOUR), now)).toBe(true);
    expect(windowOpenFor('DAMAGED_OR_PAGES_MISSING', handedOver(25 * HOUR), now)).toBe(false);
    expect(windowOpenFor('CODE_CONTESTED', handedOver(DISPUTE_RULES.windowHours * HOUR), now)).toBe(true);
    expect(windowOpenFor('CODE_CONTESTED', handedOver(DISPUTE_RULES.windowHours * HOUR + 1), now)).toBe(false);
  });

  it('NOT_HANDED_OVER: not after 1 day ready, yes after 4 days, never once handed over', () => {
    expect(windowOpenFor('NOT_HANDED_OVER', ready(DAY), now)).toBe(false);
    expect(windowOpenFor('NOT_HANDED_OVER', ready(4 * DAY), now)).toBe(true);
    expect(windowOpenFor('NOT_HANDED_OVER', { status: 'ACCEPTED', acceptedAt: ago(4 * DAY), readyAt: null, handedOverAt: null }, now)).toBe(true);
    expect(windowOpenFor('NOT_HANDED_OVER', handedOver(HOUR), now)).toBe(false);
  });

  it('counts from the acceptance when the parcel turned ready later (the shop committed then)', () => {
    expect(windowOpenFor('NOT_HANDED_OVER', { status: 'READY_FOR_HANDOVER', acceptedAt: ago(4 * DAY), readyAt: ago(DAY), handedOverAt: null }, now)).toBe(true);
  });

  it('an unpaid, paid-not-accepted, cancelled or expired order opens nothing', () => {
    for (const status of ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID'] as const)
      expect(openableReasons({ status, acceptedAt: ago(10 * DAY), readyAt: null, handedOverAt: null }, now)).toEqual([]);
  });

  it('a reason after the handover is not offered before it, nor NOT_HANDED_OVER after it', () => {
    expect(openableReasons(handedOver(HOUR), now)).toEqual(DISPUTE_REASON_KEYS.filter((reason) => reason !== 'NOT_HANDED_OVER'));
    expect(openableReasons(ready(4 * DAY), now)).toEqual(['NOT_HANDED_OVER']);
  });
});

describe('the books concerned', () => {
  const lines = ['a', 'b', 'c'];

  it('NOT_HANDED_OVER and CODE_CONTESTED are about every line, whatever is sent', () => {
    expect(disputeItems('NOT_HANDED_OVER', lines, [])).toEqual(lines);
    expect(disputeItems('CODE_CONTESTED', lines, ['a'])).toEqual(lines);
  });

  it('the other reasons name lines of the order, at least one, each once', () => {
    expect(disputeItems('DAMAGED_OR_PAGES_MISSING', lines, ['b'])).toEqual(['b']);
    expect(disputeItems('MISSING_BOOK', lines, [])).toBeNull();
    expect(disputeItems('WRONG_BOOK', lines, ['z'])).toBeNull();
    expect(disputeItems('WRONG_BOOK', lines, ['a', 'a'])).toBeNull();
  });

  it('an order of one book needs no tick', () => {
    expect(disputeItems('WRONG_BOOK', ['a'], [])).toEqual(['a']);
  });
});

describe('the proof', () => {
  it('a reason that needs a photo, sent without: missing; the others open without one', () => {
    expect(photosMissing('WRONG_BOOK', 0)).toBe(true);
    expect(photosMissing('CONDITION_NOT_AS_DESCRIBED', 0)).toBe(true);
    expect(photosMissing('DAMAGED_OR_PAGES_MISSING', 1)).toBe(false);
    expect(photosMissing('NOT_HANDED_OVER', 0)).toBe(false);
    expect(photosMissing('MISSING_BOOK', 0)).toBe(false);
  });
});

describe('« Rembourser »: the whole order, or books among the dispute’s', () => {
  const lines = ['a', 'b', 'c'];

  it('every line of the order: REFUND_ALL', () => {
    expect(refundOf(lines, ['b'], ['c', 'a', 'b'])).toEqual({ outcome: 'REFUND_ALL', refundItemIds: ['a', 'b', 'c'] });
  });

  it('the dispute’s line: REFUND_ITEMS for it', () => {
    expect(refundOf(lines, ['b'], ['b'])).toEqual({ outcome: 'REFUND_ITEMS', refundItemIds: ['b'] });
  });

  it('a line outside the dispute (and not the whole order), none, or one twice: refused', () => {
    expect(refundOf(lines, ['b'], ['a'])).toBeNull();
    expect(refundOf(lines, ['b'], [])).toBeNull();
    expect(refundOf(lines, ['a', 'b'], ['a', 'a'])).toBeNull();
  });
});

describe('escalation', () => {
  const opened = (msAgo: number) => ({ openedAt: ago(msAgo) });

  it('a party asks from 24 h after the opening, not at 23 h', () => {
    expect(canEscalate(opened(23 * HOUR), now)).toBe(false);
    expect(canEscalate(opened(25 * HOUR), now)).toBe(true);
  });

  it('the shop silent 48 h, or 3 days unsettled: due; an answered dispute before 3 days: not', () => {
    expect(escalationDue({ status: 'OPEN', shopAnsweredAt: null, openedAt: ago(47 * HOUR) }, now)).toBe(false);
    expect(escalationDue({ status: 'OPEN', shopAnsweredAt: null, openedAt: ago(48 * HOUR) }, now)).toBe(true);
    expect(escalationDue({ status: 'SHOP_ANSWERED', shopAnsweredAt: ago(40 * HOUR), openedAt: ago(2 * DAY + HOUR) }, now)).toBe(false);
    expect(escalationDue({ status: 'SHOP_ANSWERED', shopAnsweredAt: ago(40 * HOUR), openedAt: ago(3 * DAY) }, now)).toBe(true);
  });

  it('a settled, escalated or decided dispute is never due', () => {
    for (const status of ['RESOLVED', 'ESCALATED', 'DECIDED'] as const) expect(escalationDue({ status, shopAnsweredAt: null, openedAt: ago(10 * DAY) }, now)).toBe(false);
  });
});
