import { OrderStatus } from '../generated/prisma/enums.js';
import { contactOpen } from './contact.js';

describe('contactOpen (story 07-07, owner 12/12/2026): the buyer and the shop reach each other from the acceptance on', () => {
  it('is open for ACCEPTED and READY_FOR_HANDOVER only, of every status the machine has', () => {
    expect(Object.values(OrderStatus).filter((status) => contactOpen(status))).toEqual(['ACCEPTED', 'READY_FOR_HANDOVER']);
  });
});
