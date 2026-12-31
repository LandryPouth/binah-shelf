import { PREFERENCE_KIND_OF } from './notifications.service.js';

/** Story 11-04 spec: a found request obeys « Réponses à mes demandes » (REQUEST_ANSWERED's preference). */
describe('PREFERENCE_KIND_OF', () => {
  it('a found request follows the answers preference; an answer its own', () => {
    expect(PREFERENCE_KIND_OF.REQUEST_FOUND).toBe('REQUEST_ANSWERED');
    expect(PREFERENCE_KIND_OF.REQUEST_ANSWERED).toBe('REQUEST_ANSWERED');
  });

  it('the shelf alerts follow their own switches (story 11-06)', () => {
    expect(PREFERENCE_KIND_OF.SHELF_PRICE_DROP).toBe('SHELF_PRICE_DROP');
    expect(PREFERENCE_KIND_OF.SHELF_BACK_IN_STOCK).toBe('SHELF_BACK_IN_STOCK');
  });

  it('every order step follows « Suivi de commande sur WhatsApp » (story 09-02)', () => {
    expect(PREFERENCE_KIND_OF.ORDER_ACCEPTED).toBe('ORDER_TRACKING');
    expect(PREFERENCE_KIND_OF.ORDER_READY).toBe('ORDER_TRACKING');
    expect(PREFERENCE_KIND_OF.ORDER_HANDED_OVER).toBe('ORDER_TRACKING');
  });

  it('a dispute opened or answered follows « Suivi de commande sur WhatsApp » too (story 09-04)', () => {
    expect(PREFERENCE_KIND_OF.DISPUTE_OPENED).toBe('ORDER_TRACKING');
    expect(PREFERENCE_KIND_OF.DISPUTE_ANSWERED).toBe('ORDER_TRACKING');
  });

  it('the owner’s decision on a dispute follows « Suivi de commande sur WhatsApp » for both parties (story 09-05)', () => {
    expect(PREFERENCE_KIND_OF.DISPUTE_DECIDED).toBe('ORDER_TRACKING');
  });
});
