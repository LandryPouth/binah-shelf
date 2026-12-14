import { describe, expect, it } from 'vitest';
import { orderTimeline } from './order-timeline.js';

const at = (iso: string) => new Date(iso);
const PAID = at('2026-11-26T13:04:00Z');
const ACCEPTED = at('2026-11-26T15:40:00Z');
const READY = at('2026-11-27T08:15:00Z');
const HANDED = at('2026-11-27T09:12:00Z');
const moments = { paidAt: PAID, acceptedAt: ACCEPTED, readyAt: READY, handedOverAt: HANDED };
const none = { paidAt: null, acceptedAt: null, readyAt: null, handedOverAt: null };

describe('orderTimeline (story 09-02): « Payée · Acceptée · Prête · Remise »', () => {
  it('a ready order: paid and accepted done with their moments, ready current, handed over upcoming with no moment', () => {
    const timeline = orderTimeline({ status: 'READY_FOR_HANDOVER', ...moments, handedOverAt: null }, []);
    expect(timeline).toEqual({
      steps: [
        { key: 'PAID', state: 'done', at: PAID },
        { key: 'ACCEPTED', state: 'done', at: ACCEPTED },
        { key: 'READY_FOR_HANDOVER', state: 'current', at: READY },
        { key: 'HANDED_OVER', state: 'upcoming', at: null },
      ],
      end: null,
    });
  });

  it('a paid order not yet accepted: paid is current, the rest upcoming', () => {
    const timeline = orderTimeline({ status: 'PAID', ...none, paidAt: PAID }, []);
    expect(timeline.steps.map((step) => step.state)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming']);
    expect(timeline.steps.slice(1).every((step) => step.at === null)).toBe(true);
  });

  it('an accepted order: accepted is current', () => {
    const timeline = orderTimeline({ status: 'ACCEPTED', ...none, paidAt: PAID, acceptedAt: ACCEPTED }, []);
    expect(timeline.steps.map((step) => step.state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('a handed-over order: every step done, the handover with its moment, nothing current (the order is closed)', () => {
    const timeline = orderTimeline({ status: 'HANDED_OVER', ...moments }, []);
    expect(timeline.steps).toEqual([
      { key: 'PAID', state: 'done', at: PAID },
      { key: 'ACCEPTED', state: 'done', at: ACCEPTED },
      { key: 'READY_FOR_HANDOVER', state: 'done', at: READY },
      { key: 'HANDED_OVER', state: 'done', at: HANDED },
    ]);
  });

  it('a later status never shows a moment an upcoming step would not have, nor hides a reached one with no moment', () => {
    // An order paid before `paidAt` existed (07-01): the step is reached, its moment unknown.
    const timeline = orderTimeline({ status: 'ACCEPTED', ...none, acceptedAt: ACCEPTED }, []);
    expect(timeline.steps[0]).toEqual({ key: 'PAID', state: 'done', at: null });
    // A moment on a step the status has not reached is ignored.
    const early = orderTimeline({ status: 'PAID', ...moments }, []);
    expect(early.steps.slice(1).map((step) => step.at)).toEqual([null, null, null]);
  });

  it('an order awaiting payment: every step upcoming, no end', () => {
    const timeline = orderTimeline({ status: 'PENDING_PAYMENT', ...none }, []);
    expect(timeline.steps.map((step) => step.state)).toEqual(['upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(timeline.end).toBeNull();
  });

  it.each(['CANCELLED', 'PAYMENT_EXPIRED'] as const)('a %s order shows its end and no step after it', (status) => {
    const endedAt = at('2026-11-26T13:20:00Z');
    const timeline = orderTimeline({ status, ...none }, [
      { to: 'PENDING_PAYMENT', at: at('2026-11-26T13:05:00Z') },
      { to: status, at: endedAt },
    ]);
    expect(timeline).toEqual({ steps: [], end: { status, at: endedAt } });
  });

  it('an ended order with no history line still ends, its moment unknown', () => {
    expect(orderTimeline({ status: 'CANCELLED', ...none }, [])).toEqual({ steps: [], end: { status: 'CANCELLED', at: null } });
  });
});
