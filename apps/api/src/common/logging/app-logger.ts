import {
  HttpException,
  Injectable,
  type LoggerService,
  type LogLevel,
} from '@nestjs/common';
import {
  describeError,
  errorTypeOf,
  messageLines,
  REDACTED,
  redact,
  scrubText,
  stackFrames,
} from './redact.js';
import {
  formatPretty,
  type LogFormat,
  resolveColour,
  resolveLogFormat,
} from './pretty-format.js';
import { currentRequestId } from './request-context.js';

/** Where log lines go; replaced in tests to read them back. */
export type LogSink = (line: string) => void;

const toStdout: LogSink = (line) => {
  process.stdout.write(line);
};

function isMeta(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error)
  );
}

/**
 * The API's only logger: one JSON object per line (a Nest-like coloured line in
 * development, see `formatPretty`), carrying the request id of the
 * request being served, with personal data removed (see `redact`: structured
 * fields are an allowlist). An `Error` that is not an HttpException is reduced to
 * its type, library code and V8 frames, never its message. It never throws.
 *
 * Registered with `app.useLogger()`, so every `new Logger(Context)` of the code base
 * and Nest's own messages go through it. Accepts Nest's call shapes —
 * `log(message, context?)`, `error(message, stack?, context?)` — and a plain object
 * anywhere in the parameters as extra structured fields.
 */
@Injectable()
export class AppLogger implements LoggerService {
  private readonly format: LogFormat;
  private readonly colour: boolean;

  /**
   * The format follows `LOG_FORMAT`, else `NODE_ENV` (development is pretty, the
   * rest JSON); colours need a TTY and no `NO_COLOR`. Only the final line differs:
   * both formats print the same redacted record.
   */
  constructor(
    private readonly sink: LogSink = toStdout,
    options: { format?: LogFormat; colour?: boolean } = {},
  ) {
    this.format = options.format ?? resolveLogFormat();
    this.colour = options.colour ?? resolveColour();
  }

  log(message: unknown, ...params: unknown[]): void {
    this.write('log', message, params);
  }
  error(message: unknown, ...params: unknown[]): void {
    this.write('error', message, params);
  }
  warn(message: unknown, ...params: unknown[]): void {
    this.write('warn', message, params);
  }
  debug(message: unknown, ...params: unknown[]): void {
    this.write('debug', message, params);
  }
  verbose(message: unknown, ...params: unknown[]): void {
    this.write('verbose', message, params);
  }
  fatal(message: unknown, ...params: unknown[]): void {
    this.write('fatal', message, params);
  }

  private write(level: LogLevel, message: unknown, params: unknown[]): void {
    let line: string;
    try {
      // `redact` already turns a BigInt into a string; a cycle or a throwing getter lands below.
      line = this.serialise(this.record(level, message, params));
    } catch {
      // Still write a line, without the fields but with what finds the request back.
      line = this.serialise(fallbackRecord(level, message, params));
    }
    try {
      this.sink(`${line}\n`);
    } catch {
      // Logging never breaks the request that logs.
    }
  }

  private serialise(record: Record<string, unknown>): string {
    return this.format === 'pretty'
      ? formatPretty(record, this.colour)
      : JSON.stringify(record);
  }

  private record(
    level: LogLevel,
    message: unknown,
    params: unknown[],
  ): Record<string, unknown> {
    const rest = [...params];
    const metaIndex = rest.findIndex(isMeta);
    const meta =
      metaIndex >= 0
        ? (rest.splice(metaIndex, 1)[0] as Record<string, unknown>)
        : {};
    const strings = rest.filter((p): p is string => typeof p === 'string');

    let context: string | undefined;
    let stack: string | undefined;
    if (level === 'error' || level === 'fatal') {
      // Nest: error(message, stack?, context?) — a lone string is the context unless it spans lines.
      if (strings.length >= 2)
        [stack, context] = [strings[0], strings[strings.length - 1]];
      else if (strings.length === 1) {
        if (strings[0]!.includes('\n')) stack = strings[0];
        else context = strings[0];
      }
    } else {
      context = strings[strings.length - 1];
    }

    // A context passed as a field obeys the same rule as one passed as a string.
    if (context === undefined && typeof meta.context === 'string')
      context = meta.context;

    let errorFields: Record<string, unknown> = {};
    let msg: string;
    if (message instanceof HttpException) {
      msg = message.message;
      stack ??= message.stack;
    } else if (message instanceof Error) {
      // A library error may print user data in its message (Prisma prints the query).
      errorFields = describeError(message);
      msg = errorTypeOf(message);
    } else if (typeof message === 'string') {
      msg = message;
    } else if (isMeta(message) && typeof message.msg === 'string') {
      msg = message.msg;
    } else {
      msg = JSON.stringify(redact(message));
    }
    const fields = isMeta(message) ? message : {};

    const own = {
      level,
      time: new Date().toISOString(),
      ...(context
        ? { context: IDENTIFIER.test(context) ? context : REDACTED }
        : {}),
      requestId: currentRequestId(),
    };
    // The logger's own fields are written last, so metadata cannot forge them.
    const {
      msg: _ignored,
      context: _context,
      ...structured
    } = { ...fields, ...meta };
    const record: Record<string, unknown> = {
      ...(redact(structured) as Record<string, unknown>),
      ...errorFields,
      msg: scrubText(msg),
      ...own,
    };
    if (stack)
      record.stack = stackFrames(
        stack,
        messageLines(stack, typeof message === 'string' ? message : msg),
      );
    if (record.requestId === undefined) delete record.requestId;
    return record;
  }
}

/** A logging context is a class or module name, never free text. */
const IDENTIFIER = /^[A-Za-z_$][\w$.:-]{0,63}$/;

/** The line written when the fields cannot be serialised: level, time, request id, context, message. */
function fallbackRecord(
  level: LogLevel,
  message: unknown,
  params: unknown[],
): Record<string, unknown> {
  const context = params
    .filter((p): p is string => typeof p === 'string')
    .at(-1);
  const record: Record<string, unknown> = {
    level,
    time: new Date().toISOString(),
    msg:
      typeof message === 'string'
        ? scrubText(message)
        : 'log fields could not be serialised',
    fieldsDropped: true,
  };
  if (context && IDENTIFIER.test(context)) record.context = context;
  try {
    const requestId = currentRequestId();
    if (requestId !== undefined) record.requestId = requestId;
  } catch {
    // no request context
  }
  return record;
}
