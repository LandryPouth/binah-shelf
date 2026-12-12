import type { AuditService } from '../audit/public/index.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SWITCH_CACHE_MS, TranslationSwitchService } from './translation-switch.service.js';

/** The switch's 30 s cache (story 12-05, R7), on a stored row a test changes. */
function setup(stored: { enabled: boolean } | null) {
  let row = stored ? { ...stored, changedAt: null } : null;
  let reads = 0;
  const prisma = {
    translationSwitch: {
      findUnique: async () => {
        reads += 1;
        return row;
      },
    },
  } as unknown as PrismaService;
  const service = new TranslationSwitchService(prisma, {} as AuditService);
  return { service, reads: () => reads, store: (enabled: boolean) => void (row = { enabled, changedAt: null }) };
}

describe('TranslationSwitchService (story 12-05)', () => {
  afterEach(() => vi.useRealTimers());

  it('reads the row once per 30 s: another instance’s change shows within it', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-12T10:00:00Z') });
    const { service, reads, store } = setup({ enabled: false });
    expect(await service.isEnabled()).toBe(false);
    store(true);
    vi.advanceTimersByTime(SWITCH_CACHE_MS - 1);
    expect(await service.isEnabled()).toBe(false);
    expect(reads()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await service.isEnabled()).toBe(true);
    expect(reads()).toBe(2);
  });

  it('a missing row reads as off', async () => {
    expect(await setup(null).service.isEnabled()).toBe(false);
  });
});
