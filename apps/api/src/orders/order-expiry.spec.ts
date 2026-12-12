import { Logger } from '@nestjs/common';
import type { StockHolds } from '../inventory/public/index.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OrderExpiry } from './order-expiry.service.js';

const NOW = new Date('2026-12-12T10:16:00Z');
const due = (id: string) => ({ id, status: 'PENDING_PAYMENT' as const, holdExpiresAt: new Date('2026-12-12T10:00:00Z') });

/**
 * The sweep (story 07-05, review round 1): one order whose expiry throws is logged and skipped,
 * never stopping the others; asked again, the failed one is left out of the next batch.
 */
describe('OrderExpiry.expireOverdue', () => {
  it('an order that throws is skipped and logged; the next ones still expire', async () => {
    const findMany = vi.fn().mockResolvedValueOnce([due('broken'), due('fine')]);
    const tx = {
      order: { updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === 'broken') throw new Error('row locked too long');
        return { count: 1 };
      }) },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = { order: { findMany }, $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) } as unknown as PrismaService;
    const holds = { endHolderIn: vi.fn().mockResolvedValue(1) } as unknown as StockHolds;
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(new OrderExpiry(prisma, holds).expireOverdue(NOW)).resolves.toBe(1);
    expect(holds.endHolderIn).toHaveBeenCalledWith(tx, 'fine', NOW);
    expect(holds.endHolderIn).not.toHaveBeenCalledWith(tx, 'broken', NOW);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('broken'));
    logged.mockRestore();
  });

  it('a full batch with a failure asks for the next one without the failed order', async () => {
    const first = [due('broken'), ...Array.from({ length: 99 }, (_, i) => due(`ok-${i}`))];
    const findMany = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce([]);
    const tx = {
      order: { updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === 'broken') throw new Error('boom');
        return { count: 1 };
      }) },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = { order: { findMany }, $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) } as unknown as PrismaService;
    const holds = { endHolderIn: vi.fn().mockResolvedValue(1) } as unknown as StockHolds;
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(new OrderExpiry(prisma, holds).expireOverdue(NOW)).resolves.toBe(99);
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany.mock.calls[1]![0].where.id).toEqual({ notIn: ['broken'] });
    logged.mockRestore();
  });
});
