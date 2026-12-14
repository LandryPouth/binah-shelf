import { randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { OrdersService } from './orders.service.js';
import { SellerParcelService } from './seller-parcel.service.js';

/**
 * Story 09-01, criterion 6 (review round 2): the API refuses to START without `HANDOVER_CODE_SECRET`
 * in production. The two services that use the key read it when Nest builds them, so building them
 * fails, naming the variable. A key read later (on the first handover) would let the API start: this
 * test would then fail.
 */
describe('the handover key is read when the API starts (story 09-01)', () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, HANDOVER_CODE_SECRET: process.env.HANDOVER_CODE_SECRET };

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const build = (service: typeof OrdersService | typeof SellerParcelService) =>
    Test.createTestingModule({ providers: [service] }).useMocker(() => ({})).compile();

  it.each([
    ['OrdersService', OrdersService],
    ['SellerParcelService', SellerParcelService],
  ] as const)('%s: production without the key refuses to build, naming the variable', async (_name, service) => {
    process.env.NODE_ENV = 'production';
    delete process.env.HANDOVER_CODE_SECRET;
    await expect(build(service)).rejects.toThrow(/HANDOVER_CODE_SECRET/);
  });

  it('production with a key: both build', async () => {
    process.env.NODE_ENV = 'production';
    process.env.HANDOVER_CODE_SECRET = randomBytes(24).toString('hex');
    await expect(build(OrdersService)).resolves.toBeDefined();
    await expect(build(SellerParcelService)).resolves.toBeDefined();
  });
});
