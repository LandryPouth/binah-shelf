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

describe('redaction holes found in review (round 1)', () => {
  it('names: any key ending in name, and the French name keys', () => {
    const out = JSON.stringify(
      redact({
        buyerName: 'Jean Dupont',
        shopName: 'Page 237',
        nom: 'Dupont',
        prenom: 'Jean',
      }),
    );
    for (const v of ['Jean', 'Dupont', 'Page 237'])
      expect(out).not.toContain(v);
  });

  it('French address keys: adresse, quartier, ville, telephone, numero', () => {
    const out = JSON.stringify(
      redact({
        adresse: 'Rue Joss, Akwa',
        quartier: 'Bonapriso',
        ville: 'Douala',
        telephone: 'six-sept-sept',
        numeroPaiement: 'MTN-77-12',
      }),
    );
    for (const v of [
      'Rue Joss',
      'Bonapriso',
      'Douala',
      'six-sept-sept',
      'MTN-77-12',
    ])
      expect(out).not.toContain(v);
  });

  it('secrets: passwords, client secrets, api keys, tokens, authorization headers', () => {
    const out = JSON.stringify(
      redact({
        newPassword: 'pw-1',
        clientSecret: 'cs-2',
        apiKey: 'ak-3',
        'x-api-key': 'ak-4',
        jwt: 'eyJ-5',
        sessionToken: 'st-6',
        'proxy-authorization': 'Basic-7',
        sessionCookie: 'ck-8',
      }),
    );
    for (const v of [
      'pw-1',
      'cs-2',
      'ak-3',
      'ak-4',
      'eyJ-5',
      'st-6',
      'Basic-7',
      'ck-8',
    ])
      expect(out).not.toContain(v);
  });

  it('one-time codes: otp, pin and delivery codes, but an error code constant stays', () => {
    expect(
      redact({
        otp: '1234',
        pin: '0000',
        code: '4821',
        errorCode: 'P2002',
        status: 500,
      }),
    ).toEqual({
      otp: REDACTED,
      pin: REDACTED,
      code: REDACTED,
      errorCode: 'P2002',
      status: 500,
    });
    expect(redact({ code: 'INTERNAL' })).toEqual({ code: 'INTERNAL' });
  });

  it('trusted top-level keys keep only primitives; their objects are redacted', () => {
    const out = JSON.stringify(
      redact({
        context: { email: 'a@b.cm', fullName: 'Awa N' },
        status: { name: 'Awa N' },
      }),
    );
    expect(out).not.toContain('a@b.cm');
    expect(out).not.toContain('Awa N');
  });

  it('metadata cannot overwrite level, time or the request id', () => {
    const { logger, records } = capture();
    runWithRequestContext({ requestId: 'req-real' }, () =>
      logger.log('x', { level: 'fatal', time: 'forged', requestId: 'forged' }),
    );
    expect(records()[0]).toMatchObject({ level: 'log', requestId: 'req-real' });
    expect(records()[0]!.time).not.toBe('forged');
  });

  it('an array message is redacted like an object', () => {
    const { logger, lines } = capture();
    logger.log([{ name: 'Jean Dupont', email: 'j@d.cm' }]);
    expect(lines.join('')).not.toContain('Jean Dupont');
    expect(lines.join('')).not.toContain('j@d.cm');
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
