import { vi } from 'vitest';
import type { ErrorReporter } from '../common/reporting/error-reporter.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PayoutHolderCheckClosed, PayoutHolderChecks } from './payout-holder-checks.service.js';
import { MmgateHolderNames, SimulatedHolderNames } from './provider/holder-names.js';

/** Review round 1, P2-4: an API that can verify no number says so at start, to the logs and to Sentry. */
describe('the holder check that cannot be asked', () => {
  const started = (holders: ConstructorParameters<typeof PayoutHolderChecks>[1]) => {
    const capture = vi.fn();
    new PayoutHolderChecks({} as PrismaService, holders, { capture } as unknown as ErrorReporter).onModuleInit();
    return capture;
  };

  it('MMGate without its identity contract: reported once, with a constant only', () => {
    const capture = started(new MmgateHolderNames('user', 'secret', 'https://mmgate.invalid'));
    expect(capture).toHaveBeenCalledOnce();
    expect(capture.mock.calls[0]![0]).toBeInstanceOf(PayoutHolderCheckClosed);
    expect(capture.mock.calls[0]![1]).toEqual({ source: 'payment', errorCode: 'PAYOUT_HOLDER_CHECK_CLOSED' });
    expect(JSON.stringify([capture.mock.calls[0]![0].message, capture.mock.calls[0]![1]])).not.toContain('secret');
  });

  it('a provider that can be asked: nothing', () => {
    expect(started(new SimulatedHolderNames())).not.toHaveBeenCalled();
    expect(started(new MmgateHolderNames('user', 'secret', 'https://mmgate.invalid', undefined, { urls: () => [], read: () => null }))).not.toHaveBeenCalled();
  });
});
