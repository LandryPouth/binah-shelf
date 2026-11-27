import { Logger } from '@nestjs/common';
import { AppLogger } from './app-logger.js';
import { REDACTED, redact, scrubText } from './redact.js';
import { runWithRequestContext } from './request-context.js';
import { resolveRequestId } from './request-id.middleware.js';

function capture() {
  const lines: string[] = [];
  const logger = new AppLogger((line) => lines.push(line));
  return {
    logger,
    records: () => lines.map((l) => JSON.parse(l) as Record<string, unknown>),
    lines,
  };
}

describe('AppLogger', () => {
  it('logs are json with request id: one JSON object per line carrying the current request id', () => {
    const { logger, lines, records } = capture();
    runWithRequestContext({ requestId: 'req-123' }, () =>
      logger.log('book page served', 'BooksController'),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]!.endsWith('\n')).toBe(true);
    expect(records()[0]).toMatchObject({
      level: 'log',
      msg: 'book page served',
      context: 'BooksController',
      requestId: 'req-123',
    });
    expect(typeof records()[0]!.time).toBe('string');
  });

  it('omits the request id outside a request', () => {
    const { logger, records } = capture();
    logger.warn('boot');
    expect(records()[0]).not.toHaveProperty('requestId');
  });

  it('reads Nest error(message, stack, context) and structured fields', () => {
    const { logger, records } = capture();
    logger.error('boom', 'Error: boom\n    at x', 'Errors', {
      code: 'INTERNAL',
    } as never);
    expect(records()[0]).toMatchObject({
      level: 'error',
      msg: 'boom',
      context: 'Errors',
      code: 'INTERNAL',
    });
    expect(records()[0]!.stack).toContain('at x');
  });

  it('is what Nest Logger instances write through once registered', () => {
    const { logger, records } = capture();
    Logger.overrideLogger(logger);
    try {
      runWithRequestContext({ requestId: 'r-9' }, () =>
        new Logger('Catalog').log({ msg: 'listing read', listingSlug: 'x' }),
      );
    } finally {
      Logger.overrideLogger(true);
    }
    expect(records()[0]).toMatchObject({
      msg: 'listing read',
      context: 'Catalog',
      requestId: 'r-9',
      listingSlug: 'x',
    });
  });

  it('redacts email phone address: personal data never reaches the output', () => {
    const { logger, lines } = capture();
    logger.log('signup from awa.ngono@example.cm, call +237 6 77 12 34 56', {
      body: {
        email: 'awa.ngono@example.cm',
        phone: '677123456',
        address: 'Rue 1.234, Bastos',
        deliveryAddress: 'Mvog-Mbi',
      },
      user: { contactEmail: 'x@y.cm' },
    });
    const out = lines.join('');
    expect(out).not.toContain('awa.ngono@example.cm');
    expect(out).not.toContain('6 77 12 34 56');
    expect(out).not.toContain('677123456');
    expect(out).not.toContain('Bastos');
    expect(out).not.toContain('Mvog-Mbi');
    expect(out).not.toContain('x@y.cm');
  });
});

describe('redact', () => {
  it('replaces sensitive keys whatever their value and scrubs free text', () => {
    expect(
      redact({
        email: 'a@b.cm',
        password: 'p',
        nested: { payoutNumber: '677000000' },
        note: 'mail a@b.cm',
      }),
    ).toEqual({
      email: REDACTED,
      password: REDACTED,
      nested: { payoutNumber: REDACTED },
      note: 'mail [email]',
    });
  });

  it('keeps request ids, times and amounts intact', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    expect(
      redact({
        requestId: id,
        time: '2026-11-27T10:00:00.000Z',
        priceXaf: 7500,
        status: 200,
      }),
    ).toEqual({
      requestId: id,
      time: '2026-11-27T10:00:00.000Z',
      priceXaf: 7500,
      status: 200,
    });
    expect(scrubText(`request ${id} took 12 ms on 2026-11-27`)).toBe(
      `request ${id} took 12 ms on 2026-11-27`,
    );
  });

  it('scrubs credentials out of connection strings', () => {
    expect(
      scrubText('connect ECONNREFUSED postgres://admin:hunter2@10.0.0.4/binah'),
    ).toBe('connect ECONNREFUSED postgres://[credentials]@10.0.0.4/binah');
  });

  it('scrubs Cameroon phone numbers in their usual spellings', () => {
    for (const phone of [
      '677123456',
      '+237677123456',
      '+237 6 77 12 34 56',
      '00237 677-12-34-56',
      '6.77.12.34.56',
    ]) {
      expect(scrubText(`tel ${phone}.`)).toBe('tel [phone].');
    }
  });
});

describe('resolveRequestId', () => {
  it('keeps a plain caller id and replaces a missing or forged one', () => {
    expect(resolveRequestId('abc-123')).toBe('abc-123');
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId('evil"\n{"level":"error"}')).toMatch(
      /^[0-9a-f-]{36}$/,
    );
    expect(resolveRequestId('x'.repeat(200))).toMatch(/^[0-9a-f-]{36}$/);
  });
});
