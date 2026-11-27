import { Injectable, type LoggerService, type LogLevel } from '@nestjs/common';
import { redact, scrubText } from './redact.js';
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
 * The API's only logger: one JSON object per line, carrying the request id of the
 * request being served, with personal data removed (see `redact`).
 *
 * Registered with `app.useLogger()`, so every `new Logger(Context)` of the code base
 * and Nest's own messages go through it. Accepts Nest's call shapes —
 * `log(message, context?)`, `error(message, stack?, context?)` — and a plain object
 * anywhere in the parameters as extra structured fields.
 */
@Injectable()
export class AppLogger implements LoggerService {
  constructor(private readonly sink: LogSink = toStdout) {}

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
      if (!stack && message instanceof Error) stack = message.stack;
    } else {
      context = strings[strings.length - 1];
    }

    const fields = isMeta(message) ? message : {};
    const msg =
      typeof message === 'string'
        ? message
        : message instanceof Error
          ? message.message
          : typeof fields.msg === 'string'
            ? fields.msg
            : JSON.stringify(redact(message));

    const own = {
      level,
      time: new Date().toISOString(),
      ...(context ? { context } : {}),
      requestId: currentRequestId(),
    };
    // The logger's own fields are written last, so metadata cannot forge them.
    const record: Record<string, unknown> = {
      ...own,
      ...(redact({ ...fields, ...meta }) as Record<string, unknown>),
      msg: scrubText(msg),
      ...own,
    };
    if (stack) record.stack = scrubText(stack);
    if (record.requestId === undefined) delete record.requestId;
    this.sink(`${JSON.stringify(record)}\n`);
  }
}
