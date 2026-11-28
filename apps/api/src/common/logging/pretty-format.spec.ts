import { AppLogger } from './app-logger.js';
import {
  formatPretty,
  type LogFormat,
  resolveColour,
  resolveLogFormat,
} from './pretty-format.js';
import { REDACTED } from './redact.js';
import { runWithRequestContext } from './request-context.js';

const ESC = '\u001b[';

function capture(options: { format?: LogFormat; colour?: boolean }) {
  const lines: string[] = [];
  return { logger: new AppLogger((line) => lines.push(line), options), lines };
}

describe('log format selection', () => {
  it('development is pretty, production, test and unset stay JSON', () => {
    expect(resolveLogFormat({ NODE_ENV: 'development' })).toBe('pretty');
    expect(resolveLogFormat({ NODE_ENV: 'production' })).toBe('json');
    expect(resolveLogFormat({ NODE_ENV: 'test' })).toBe('json');
    expect(resolveLogFormat({})).toBe('json');
  });

  it('LOG_FORMAT wins over NODE_ENV', () => {
    expect(
      resolveLogFormat({ NODE_ENV: 'production', LOG_FORMAT: 'pretty' }),
    ).toBe('pretty');
    expect(
      resolveLogFormat({ NODE_ENV: 'development', LOG_FORMAT: 'json' }),
    ).toBe('json');
    expect(
      resolveLogFormat({ NODE_ENV: 'production', LOG_FORMAT: 'rainbow' }),
    ).toBe('json');
  });

  it('colours need a TTY and no NO_COLOR', () => {
    expect(resolveColour({}, true)).toBe(true);
    expect(resolveColour({}, false)).toBe(false);
    expect(resolveColour({ NO_COLOR: '1' }, true)).toBe(false);
  });
});

describe('formatPretty', () => {
  const at = new Date(2026, 10, 28, 9, 5, 7, 42).toISOString();

  it('reads like Nest: time, level, [Context], message, then request id and fields', () => {
    const line = formatPretty(
      {
        listingSlug: 'abc',
        msg: 'book page served',
        level: 'log',
        time: at,
        context: 'BooksController',
        requestId: 'req-1',
      },
      false,
    );
    expect(line).toBe(
      '09:05:07.042     LOG [BooksController] book page served  requestId=req-1 listingSlug=abc',
    );
  });

  it.each([
    ['log', '32'],
    ['warn', '33'],
    ['error', '31'],
    ['debug', '35'],
    ['verbose', '36'],
  ])(
    'colours the %s level (ANSI %s), the context yellow, the fields dimmed',
    (level, code) => {
      const line = formatPretty(
        { msg: 'm', level, time: at, context: 'Ctx', requestId: 'r', n: 1 },
        true,
      );
      expect(line).toContain(
        `${ESC}${code}m${level.toUpperCase().padStart(7)}${ESC}0m`,
      );
      expect(line).toContain(`${ESC}33m[Ctx]${ESC}0m`);
      expect(line).toContain(`${ESC}2mrequestId=r n=1${ESC}0m`);
    },
  );

  it('writes no escape code when colours are off', () => {
    const line = formatPretty(
      { msg: 'm', level: 'error', time: at, context: 'Ctx', stack: 'at x' },
      false,
    );
    expect(line).not.toContain('\u001b');
  });

  it('prints the stack under the line, indented', () => {
    const line = formatPretty(
      {
        msg: 'TypeError',
        errorType: 'TypeError',
        level: 'error',
        time: at,
        stack: 'TypeError\n    at a (/srv/a.js:1:2)\n    at b (/srv/b.js:3:4)',
      },
      false,
    );
    const [head, ...frames] = line.split('\n');
    expect(head).toBe('09:05:07.042   ERROR TypeError  errorType=TypeError');
    expect(frames).toEqual([
      '    TypeError',
      '    at a (/srv/a.js:1:2)',
      '    at b (/srv/b.js:3:4)',
    ]);
  });

  it('quotes a field value with spaces and serialises objects', () => {
    const line = formatPretty(
      { msg: 'm', level: 'log', time: at, note: 'two words', body: { a: 1 } },
      false,
    );
    expect(line).toContain('note="two words" body={"a":1}');
  });
});

describe('AppLogger formats', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('JSON mode writes the same line as before, byte for byte', () => {
    const { logger, lines } = capture({ format: 'json' });
    runWithRequestContext({ requestId: 'req-7' }, () =>
      logger.warn('slow query', 'Prisma', { durationMs: 812 } as never),
    );
    expect(lines).toEqual([
      '{"durationMs":812,"msg":"slow query","level":"warn","time":"2026-11-28T10:00:00.000Z","context":"Prisma","requestId":"req-7"}\n',
    ]);
  });

  it('defaults to JSON outside development (vitest runs with NODE_ENV=test)', () => {
    const json = capture({ format: 'json' });
    const auto = capture({});
    json.logger.log('same', 'Ctx', { a: 1 } as never);
    auto.logger.log('same', 'Ctx', { a: 1 } as never);
    expect(auto.lines).toEqual(json.lines);
  });

  it('pretty mode redacts personal data exactly as JSON mode', () => {
    const json = capture({ format: 'json' });
    const pretty = capture({ format: 'pretty', colour: false });
    const call = (logger: AppLogger) =>
      logger.log('signup from awa.ngono@example.cm, call +237 6 77 12 34 56', {
        body: {
          email: 'awa.ngono@example.cm',
          phone: '677123456',
          password: 'hunter2-secret',
          address: 'Rue 1.234, Bastos',
        },
      });
    call(json.logger);
    call(pretty.logger);
    const out = pretty.lines.join('');
    for (const leak of [
      'awa.ngono@example.cm',
      '6 77 12 34 56',
      '677123456',
      'hunter2-secret',
      'Bastos',
    ])
      expect(out).not.toContain(leak);
    // Same record behind both lines: the pretty fields are the JSON ones.
    const record = JSON.parse(json.lines[0]!) as Record<string, unknown>;
    expect(out).toContain(String(record.msg));
    expect(record.body).toBe(REDACTED);
    expect(out).toContain(`body=${REDACTED}`);
  });

  it('pretty mode keeps the reduced error record: frames only, never the message', () => {
    const { logger, lines } = capture({ format: 'pretty', colour: false });
    const error = new TypeError('cannot read awa.ngono@example.cm');
    error.stack =
      'TypeError: cannot read awa.ngono@example.cm\n    at handler (/srv/app.js:10:5)';
    logger.error(error, 'Errors');
    const [head, ...frames] = lines[0]!.trimEnd().split('\n');
    expect(head).toContain('ERROR [Errors] TypeError');
    expect(frames).toContain('    at handler (/srv/app.js:10:5)');
    expect(lines[0]).not.toContain('awa.ngono@example.cm');
  });

  it('pretty mode still writes a line when the fields cannot be serialised', () => {
    const { logger, lines } = capture({ format: 'pretty', colour: false });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    logger.log('with a cycle', 'Ctx', { listingSlug: cyclic } as never);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[Ctx] with a cycle');
    expect(lines[0]!.endsWith('\n')).toBe(true);
  });
});
