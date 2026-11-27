import { Logger } from '@nestjs/common';
import { AppLogger } from './app-logger.js';
import { REDACTED, redact, scrubPath, scrubText } from './redact.js';
import { runWithRequestContext } from './request-context.js';
import { readablePath, resolveRequestId } from './request-id.middleware.js';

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
    logger.error('boom', 'Error: boom\n    at x (/srv/app.js:1:2)', 'Errors', {
      code: 'INTERNAL',
    } as never);
    expect(records()[0]).toMatchObject({
      level: 'error',
      msg: 'boom',
      context: 'Errors',
      code: 'INTERNAL',
    });
    expect(records()[0]!.stack).toContain('at x (/srv/app.js:1:2)');
    // the message line of a stack is never kept (round 2: it can carry user data)
    expect(records()[0]!.stack).not.toContain('Error: boom');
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
  it('replaces every key that is not allowlisted, whatever its value (round 2: allowlist)', () => {
    expect(
      redact({
        email: 'a@b.cm',
        password: 'p',
        nested: { payoutNumber: '677000000' },
        note: 'mail a@b.cm',
        path: 'mail a@b.cm',
      }),
    ).toEqual({
      email: REDACTED,
      password: REDACTED,
      nested: REDACTED,
      note: REDACTED,
      path: 'mail [email]',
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

  it('replaces an all-digit caller id (it would read as a phone number)', () => {
    expect(resolveRequestId('677123456')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('redaction is an allowlist (round 2)', () => {
  // Every key below leaked with the round-1 suffix lists; none is on the allowlist.
  const leaks: Array<[string, unknown, string]> = [
    ['secretKey', 'key-value-1', 'key-value-1'],
    ['STRIPE_SECRET_KEY', 'key-value-2', 'key-value-2'],
    ['secret_key', 'key-value-3', 'key-value-3'],
    ['privateKey', 'pk-private', 'pk-private'],
    ['passwordHash', '$argon2id$v=19', 'argon2id'],
    ['session', 's%3Aabc', 's%3Aabc'],
    ['sid', 'sid-777', 'sid-777'],
    ['mdp', 'motdepasse-1', 'motdepasse-1'],
    ['pwd', 'pwd-1', 'pwd-1'],
    ['credentials', { user: 'u', pass: 'hunter2' }, 'hunter2'],
    ['signature', 'sig-abc', 'sig-abc'],
    ['accessKey', 'AKIA-1', 'AKIA-1'],
    ['addresses', ['Rue Joss'], 'Rue Joss'],
    ['names', ['Jean Dupont'], 'Jean Dupont'],
    ['nom_complet', 'Jean Dupont', 'Jean Dupont'],
    ['prenoms', 'Awa Marie', 'Awa Marie'],
    ['rue', 'Rue Joss', 'Rue Joss'],
    ['lieuDeLivraison', 'Carrefour Bastos', 'Carrefour Bastos'],
    ['city', 'Yaoundé', 'Yaoundé'],
    ['neighborhood', 'Mvog-Mbi', 'Mvog-Mbi'],
    ['district', 'Akwa', 'Akwa'],
    ['location', 'Akwa Nord', 'Akwa Nord'],
    ['landmark', 'derrière la pharmacie', 'derrière la pharmacie'],
    ['buyer', 'Jean Dupont', 'Jean Dupont'],
    ['recipient', 'Awa Ngono', 'Awa Ngono'],
    ['customer', { first: 'Awa', last: 'Ngono' }, 'Ngono'],
    ['lat', 3.8667, '3.8667'],
    ['lng', 11.5167, '11.5167'],
    ['deliveryCodes', ['1234'], '1234'],
    ['codes', ['5678'], '5678'],
    ['whatsapp', 677123456, '677123456'],
    ['momoNumber', 677123456, '677123456'],
    ['phones', [699887766], '699887766'],
  ];

  it.each(leaks)(
    'a value under %s never reaches the output',
    (key, value, secret) => {
      const { logger, lines } = capture();
      logger.log({ msg: 'event', [key]: value });
      logger.log('event', { nested: { [key]: value } });
      expect(lines.join('')).not.toContain(secret);
    },
  );

  it('keeps the allowlisted operational fields', () => {
    const { logger, records } = capture();
    runWithRequestContext({ requestId: 'r-1' }, () =>
      logger.log({
        msg: 'request completed',
        method: 'GET',
        path: '/v1/books/x',
        status: 200,
        durationMs: 12,
        code: 'NOT_FOUND',
        listingSlug: 'x',
        priceXaf: 7500,
      }),
    );
    expect(records()[0]).toMatchObject({
      method: 'GET',
      path: '/v1/books/x',
      status: 200,
      durationMs: 12,
      code: 'NOT_FOUND',
      listingSlug: 'x',
      priceXaf: 7500,
      requestId: 'r-1',
    });
  });

  it('an allowlisted key keeps only a primitive, scrubbed; a code key only a code constant', () => {
    const { logger, lines, records } = capture();
    logger.log({
      msg: 'x',
      status: 'Jean 677123456',
      code: '4821',
      path: { deliveryAddress: 'Bastos' },
    });
    expect(lines.join('')).not.toContain('677123456');
    expect(lines.join('')).not.toContain('4821');
    expect(lines.join('')).not.toContain('Bastos');
    expect(records()[0]!.code).toBe(REDACTED);
  });

  it('a context that is not an identifier is redacted', () => {
    const { logger, lines } = capture();
    logger.log('m', 'Jean Dupont');
    expect(lines.join('')).not.toContain('Jean Dupont');
  });
});

describe('logged errors (round 2)', () => {
  const prismaMessage =
    'Invalid `prisma.user.create()` invocation:\n{ data: { name: "Jean Dupont", address: "Rue Joss Akwa" } }';
  function prismaError() {
    const e = new Error(prismaMessage) as Error & { code?: string };
    e.name = 'PrismaClientValidationError';
    e.code = 'P2009';
    return e;
  }

  it('logger.error(err) writes the type, the code and the frames, never the message', () => {
    const { logger, lines, records } = capture();
    logger.error(prismaError());
    logger.log({ msg: 'failed', err: prismaError() });
    const out = lines.join('');
    expect(out).not.toContain('Jean Dupont');
    expect(out).not.toContain('Rue Joss');
    expect(records()[0]).toMatchObject({
      errorType: 'PrismaClientValidationError',
      errorCode: 'P2009',
    });
    expect(String(records()[0]!.stack)).toMatch(/at .+:\d+:\d+/);
  });

  it('a stack string keeps only V8 frames, not message lines that look like frames', () => {
    const { logger, lines } = capture();
    logger.error(
      'boom',
      `Error: ${prismaMessage}\n    at Rue Joss Akwa\n    at fn (/srv/app.js:1:2)`,
      'Errors',
    );
    const out = lines.join('');
    expect(out).not.toContain('Jean Dupont');
    expect(out).not.toContain('Rue Joss');
    expect(out).toContain('/srv/app.js:1:2');
  });

  it('never throws, even on a BigInt or a circular value', () => {
    const { logger, records } = capture();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => logger.log({ msg: 'big', count: 10n })).not.toThrow();
    expect(() =>
      logger.log({ msg: 'loop', priceXaf: 1, circular }),
    ).not.toThrow();
    expect(records()[0]!.count).toBe('10');
  });
});

describe('free text and paths (round 2)', () => {
  it('keeps an ISBN-13 in a path but scrubs a phone', () => {
    expect(scrubText('/v1/books/9782253183372')).toBe(
      '/v1/books/9782253183372',
    );
    expect(scrubText('/v1/users/677123456')).toBe('/v1/users/[phone]');
  });

  it('scrubs connection credentials whatever the password contains, and secrets in a query', () => {
    expect(scrubText('postgres://admin:pa/ss@word@db.host/binah')).toBe(
      'postgres://[credentials]@db.host/binah',
    );
    expect(scrubText('mysql://user:pa/ss@h')).toBe('mysql://[credentials]@h');
    expect(scrubText('GET /cb?password=hunter2&ok=1')).toBe(
      'GET /cb?password=[redacted]&ok=1',
    );
    expect(scrubText('GET /cb?token=abc')).toBe('GET /cb?token=[redacted]');
  });

  it('strips zero-width characters before scrubbing', () => {
    expect(scrubText('awa​.ngono@example.cm')).toBe('[email]');
  });
});

describe('readablePath', () => {
  it('decodes a double-encoded email so the scrubber sees it', () => {
    expect(
      scrubText(readablePath('/v1/books/awa.ngono%2540example.cm?x=1')),
    ).toBe('/v1/books/[email]');
  });
});

describe('review round 3', () => {
  it('a phone glued to letters, dashes or underscores in a path segment is scrubbed; ISBNs and UUIDs stay', () => {
    expect(scrubPath('/v1/lookup/tel-699112233')).toBe('/v1/lookup/[phone]');
    expect(scrubPath('/v1/books/jean-699112233x')).toBe('/v1/books/[phone]');
    expect(scrubPath('/v1/u/699_112_233')).toBe('/v1/u/[phone]');
    expect(scrubPath('/v1/books/9782253183372')).toBe('/v1/books/9782253183372');
    expect(scrubPath('/v1/books/les-impatientes-978-2-253-18337-2')).toBe(
      '/v1/books/les-impatientes-978-2-253-18337-2',
    );
    expect(
      scrubPath('/v1/orders/550e8400-e29b-41d4-a716-446655440000'),
    ).toBe('/v1/orders/550e8400-e29b-41d4-a716-446655440000');
  });

  it('message lines that look like real frames are never kept from an error', () => {
    const { logger, lines, records } = capture();
    logger.error(new Error('boom\n    at Jean Dupont (Douala:1:2)'));
    expect(lines.join('')).not.toContain('Jean Dupont');
    // Nest's error(message, stack): the message is skipped in the stack it heads.
    const message = 'boom\n    at Jean Dupont (Douala:1:2)';
    logger.error(message, `Error: ${message}\n    at fn (/srv/app.js:1:2)`, 'Errors');
    expect(records()[1]!.stack).toBe('    at fn (/srv/app.js:1:2)');
  });

  it('an error name that is not a type identifier is redacted', () => {
    const { logger, lines, records } = capture();
    const e = new Error('x');
    e.name = 'awa@ex.cm';
    logger.error(e);
    expect(lines.join('')).not.toContain('awa');
    expect(records()[0]!.errorType).toBe(REDACTED);
  });

  it('a context passed as a field obeys the identifier rule', () => {
    const { logger, lines, records } = capture();
    logger.log('m', { context: 'Jean Dupont 699112233' });
    logger.log('m', { context: 'BooksService' });
    expect(lines.join('')).not.toContain('Jean');
    expect(records()[0]!.context).toBe(REDACTED);
    expect(records()[1]!.context).toBe('BooksService');
  });

  it('the fallback line keeps the request id, the context and the message', () => {
    const { logger, records } = capture();
    const hostile = {
      get count() {
        throw new Error('no');
      },
    };
    runWithRequestContext({ requestId: 'req-9' }, () =>
      logger.log('stock checked', hostile, 'StockService'),
    );
    expect(records()[0]).toMatchObject({
      msg: 'stock checked',
      requestId: 'req-9',
      context: 'StockService',
      fieldsDropped: true,
    });
  });

  it('a Date logged alone or in a list becomes its ISO string', () => {
    expect(redact(new Date(0))).toBe('1970-01-01T00:00:00.000Z');
    expect(redact([new Date(0)])).toEqual(['1970-01-01T00:00:00.000Z']);
    const { logger, records } = capture();
    logger.log(new Date(0));
    expect(records()[0]!.msg).toContain('1970-01-01T00:00:00.000Z');
  });
});
