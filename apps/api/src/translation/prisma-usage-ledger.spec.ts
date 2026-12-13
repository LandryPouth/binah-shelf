import type { UsageRow } from '@binah/translation';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PrismaUsageLedger } from './prisma-usage-ledger.js';

const row = (author: string): UsageRow => ({
  day: '2026-12-12',
  author,
  provider: 'deepl',
  billedCharacters: 10,
  calls: 1,
  failures: 0,
});

describe('PrismaUsageLedger.record (story 12-05, R6)', () => {
  it('one row the database refuses does not lose the rows after it, and the refusal still surfaces', async () => {
    const written: unknown[] = [];
    let call = 0;
    const prisma = {
      $executeRaw: vi.fn(async (sql: { values: unknown[] }) => {
        call += 1;
        if (call === 1) throw new Error('check constraint');
        written.push(sql.values[1]);
        return 1;
      }),
    } as unknown as PrismaService;
    const ledger = new PrismaUsageLedger(prisma);
    await expect(
      ledger.record([row('account:x'), row('store:a'), row('store:b')]),
    ).rejects.toThrow('check constraint');
    expect(written).toEqual(['store:a', 'store:b']);
  });
});
