import { OrderStatus } from '../generated/prisma/enums.js';
import { ORDER_TABS } from './order-tabs.js';

describe('the tabs of « Mes commandes » (story 07-05)', () => {
  it('group the statuses as packages/shared does', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as { ORDER_TABS: Record<string, readonly string[]> };
    expect(shared.ORDER_TABS).toEqual(ORDER_TABS);
  }, 20_000);

  it('« Toutes » holds every status: a status a later epic adds fails here until it is listed', () => {
    expect([...ORDER_TABS.all].sort()).toEqual(Object.values(OrderStatus).sort());
  });
});
