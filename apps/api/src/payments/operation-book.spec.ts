import { Logger } from '@nestjs/common';
import { vi } from 'vitest';
import type { AuditService } from '../audit/public/index.js';
import { scrubText } from '../common/logging/redact.js';
import { scrubEvent } from '../common/reporting/scrub.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OperationBook, WRITE_RETRY_MS } from './operation-book.js';

/** An all-digits IDOPER, the shape a scrubber takes for a phone number. */
const IDOPER = '671731432001';
const ID = '7d0a3c1e-0000-4000-8000-000000000001';

describe('OperationBook.afterCollect (story 08-01, review 1): the answer to a request is never lost in silence', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function book(failures: number) {
    const transaction = vi.fn(async () => undefined);
    for (let i = 0; i < failures; i++) transaction.mockRejectedValueOnce(new Error('value 671731430 refused'));
    const capture = vi.fn();
    const logged: string[] = [];
    for (const level of ['warn', 'error'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((line: unknown) => void logged.push(String(line)));
    return { book: new OperationBook({ $transaction: transaction } as unknown as PrismaService, {} as AuditService, { capture }), transaction, capture, logged };
  }

  it('writes again after a failure, and says nothing was lost', async () => {
    const { book: b, transaction, capture } = book(2);
    const written = b.afterCollect(ID, { kind: 'accepted', idoper: IDOPER }, new Date());
    await vi.runAllTimersAsync();
    await written;
    expect(transaction).toHaveBeenCalledTimes(3);
    expect(capture).not.toHaveBeenCalled();
  });

  it('an IDOPER under an unexpected code is reported by a code of its own (review 2)', async () => {
    const { book: b, capture, logged } = book(0);
    await b.afterCollect(ID, { kind: 'accepted', idoper: IDOPER, unexpected: { route: 'collect', etat: 500, codeInterpretation: null } }, new Date());
    expect(capture.mock.calls).toEqual([[expect.objectContaining({ name: 'ProviderAnswerProblem' }), { source: 'payment', errorCode: 'PROVIDER_ACCEPTED_UNEXPECTED', operationId: ID }]]);
    expect(logged.join()).toContain('ETAT 500');
  });

  it('a duplicate that names an operation is reported by a code of its own (review 3)', async () => {
    const { book: b, capture } = book(0);
    await b.afterCollect(ID, { kind: 'duplicate', unexpected: { route: 'collect', etat: 600, codeInterpretation: null } }, new Date());
    expect(capture.mock.calls).toEqual([[expect.anything(), { source: 'payment', errorCode: 'PROVIDER_DUPLICATE_UNEXPECTED', operationId: ID }]]);
  });

  it('past the last try: the operation and its IDOPER are logged and reported, readable once scrubbed, and it does not throw', async () => {
    const { book: b, transaction, capture, logged } = book(WRITE_RETRY_MS.length + 1);
    const written = b.afterCollect(ID, { kind: 'accepted', idoper: IDOPER }, new Date());
    await vi.runAllTimersAsync();
    await expect(written).resolves.toBeUndefined();
    expect(transaction).toHaveBeenCalledTimes(WRITE_RETRY_MS.length + 1);
    const context = { source: 'payment', errorCode: 'PAYMENT_ANSWER_LOST', operationId: ID, providerRef: `IDOPER-${IDOPER}` };
    expect(capture.mock.calls).toEqual([[expect.objectContaining({ name: 'PaymentOperationProblem' }), context]]);
    expect(scrubEvent({ tags: context } as never)).toMatchObject({ tags: context });
    const line = scrubText(logged.at(-1)!);
    expect(line).toContain(ID);
    expect(line).toContain(IDOPER);
    expect(logged.join()).not.toContain('671731430');
  });
});
