import { deliveryErrorFor } from '../../common/phone-messages/whatsapp-errors.js';
import { eventTiming, metaStatus, movesForward, previousStatusesFor } from './delivery-rules.js';

describe('Meta status words', () => {
  it('maps the four statuses a code goes through; anything else is ignored', () => {
    expect(metaStatus('sent')).toBe('SENT');
    expect(metaStatus('delivered')).toBe('DELIVERED');
    expect(metaStatus('read')).toBe('READ');
    expect(metaStatus('failed')).toBe('FAILED');
    expect(metaStatus('played')).toBeNull();
    expect(metaStatus('DELIVERED')).toBeNull();
    expect(metaStatus('__proto__')).toBeNull();
  });
});

describe('statuses only move forward (sent → delivered → read; failed from sent only)', () => {
  it('moves forward', () => {
    expect(movesForward('SENT', 'DELIVERED')).toBe(true);
    expect(movesForward('SENT', 'READ')).toBe(true); // read immediately: Meta skips delivered
    expect(movesForward('DELIVERED', 'READ')).toBe(true);
    expect(movesForward('SENT', 'FAILED')).toBe(true);
  });

  it('failed is final: a late delivered or read after failed changes nothing', () => {
    expect(movesForward('FAILED', 'DELIVERED')).toBe(false);
    expect(movesForward('FAILED', 'READ')).toBe(false);
    expect(movesForward('FAILED', 'SENT')).toBe(false);
    expect(movesForward('FAILED', 'FAILED')).toBe(false);
  });

  it('delivered is final too (décidé par l’humain le 02/12): a later failed changes nothing', () => {
    expect(movesForward('DELIVERED', 'FAILED')).toBe(false);
    expect(movesForward('READ', 'FAILED')).toBe(false);
  });

  it('never moves back nor repeats', () => {
    expect(movesForward('READ', 'DELIVERED')).toBe(false);
    expect(movesForward('DELIVERED', 'SENT')).toBe(false);
    expect(movesForward('DELIVERED', 'DELIVERED')).toBe(false);
  });

  it('gives the statuses an update may start from (the database condition)', () => {
    expect(previousStatusesFor('SENT')).toEqual([]);
    expect(previousStatusesFor('DELIVERED')).toEqual(['SENT']);
    expect(previousStatusesFor('READ')).toEqual(['SENT', 'DELIVERED']);
    expect(previousStatusesFor('FAILED')).toEqual(['SENT']);
  });
});

describe('event timing (Meta timestamp)', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  const at = (ms: number) => new Date(now.getTime() + ms);
  it('within 24 h in the past, or up to 5 minutes ahead (clock skew), is on time', () => {
    expect(eventTiming(at(0), now)).toBe('ON_TIME');
    expect(eventTiming(at(-24 * 3600_000 + 1000), now)).toBe('ON_TIME');
    expect(eventTiming(at(5 * 60_000), now)).toBe('ON_TIME');
  });
  it('older than 24 h is stale; more than 5 minutes ahead is future', () => {
    expect(eventTiming(at(-24 * 3600_000 - 1000), now)).toBe('STALE');
    expect(eventTiming(at(5 * 60_000 + 1000), now)).toBe('FUTURE');
  });
});

describe('deliveryErrorFor (Meta error code of a failed status)', () => {
  it('131026 is a number without WhatsApp', () => {
    expect(deliveryErrorFor(131026)).toBe('NOT_ON_WHATSAPP');
  });
  it('recipient-side refusals are undeliverable', () => {
    for (const code of [131049, 131050, 131047, 131030, 131021, 131056]) expect(deliveryErrorFor(code)).toBe('UNDELIVERABLE');
  });
  it('anything else, or no code, is other', () => {
    for (const code of [131000, 131016, 132001, 190, undefined]) expect(deliveryErrorFor(code)).toBe('OTHER');
  });
});
