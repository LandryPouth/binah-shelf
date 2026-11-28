import type { LogLevel } from '@nestjs/common';

/** How a log record becomes a line: JSON (production, queried) or Nest-like text (development). */
export type LogFormat = 'json' | 'pretty';

/**
 * `LOG_FORMAT=json|pretty` wins; otherwise development is pretty and every other
 * environment (production, test, unset) stays JSON.
 */
export function resolveLogFormat(
  env: NodeJS.ProcessEnv = process.env,
): LogFormat {
  if (env.LOG_FORMAT === 'pretty' || env.LOG_FORMAT === 'json')
    return env.LOG_FORMAT;
  return env.NODE_ENV === 'development' ? 'pretty' : 'json';
}

/** Colours only on a terminal, and never when `NO_COLOR` is set (https://no-color.org). */
export function resolveColour(
  env: NodeJS.ProcessEnv = process.env,
  isTTY: boolean = process.stdout.isTTY === true,
): boolean {
  return isTTY && !env.NO_COLOR;
}

const ANSI = {
  green: 32,
  yellow: 33,
  red: 31,
  magenta: 35,
  cyan: 36,
  dim: 2,
  bold: 1,
} as const;
type Style = keyof typeof ANSI;

/** Nest's ConsoleLogger palette. */
const LEVEL_STYLE: Record<LogLevel, Style[]> = {
  log: ['green'],
  warn: ['yellow'],
  error: ['red'],
  fatal: ['bold', 'red'],
  debug: ['magenta'],
  verbose: ['cyan'],
};

/** Written by the logger itself; every other key of a record is an extra field. */
const OWN_KEYS = new Set([
  'level',
  'time',
  'context',
  'msg',
  'requestId',
  'stack',
]);

/**
 * One Nest-like line from an already redacted record:
 * `10:42:07.123     LOG [Context] message  requestId=… key=value`, the stack
 * (already reduced to its frames) indented underneath. Formatting only: nothing is
 * added to or removed from what the JSON line would carry.
 */
export function formatPretty(
  record: Record<string, unknown>,
  colour: boolean,
): string {
  const paint = (text: string, ...styles: Style[]) =>
    colour && styles.length > 0
      ? `${styles.map((s) => `\u001b[${ANSI[s]}m`).join('')}${text}\u001b[0m`
      : text;

  const level = (
    typeof record.level === 'string' ? record.level : 'log'
  ) as LogLevel;
  const parts = [
    clock(record.time),
    paint(level.toUpperCase().padStart(7), ...(LEVEL_STYLE[level] ?? [])),
  ];
  if (typeof record.context === 'string')
    parts.push(paint(`[${record.context}]`, 'yellow'));
  parts.push(
    paint(
      typeof record.msg === 'string' ? record.msg : value(record.msg),
      ...(LEVEL_STYLE[level] ?? []),
    ),
  );

  const extras: string[] = [];
  if (record.requestId !== undefined)
    extras.push(`requestId=${value(record.requestId)}`);
  for (const [key, field] of Object.entries(record)) {
    if (!OWN_KEYS.has(key)) extras.push(`${key}=${value(field)}`);
  }

  let line = parts.join(' ');
  if (extras.length > 0) line += `  ${paint(extras.join(' '), 'dim')}`;
  if (typeof record.stack === 'string' && record.stack.length > 0) {
    const stack = record.stack
      .split('\n')
      .map((frame) => `    ${frame.trim()}`)
      .join('\n');
    line += `\n${paint(stack, 'dim')}`;
  }
  return line;
}

/** Local `HH:MM:SS.mmm` of the record's ISO time, as a developer reads it. */
function clock(time: unknown): string {
  const date = typeof time === 'string' ? new Date(time) : new Date(NaN);
  if (Number.isNaN(date.getTime())) return typeof time === 'string' ? time : '';
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function value(field: unknown): string {
  if (typeof field === 'string')
    return /^[^\s"=]+$/.test(field) ? field : JSON.stringify(field);
  if (typeof field === 'number' || typeof field === 'boolean')
    return String(field);
  return JSON.stringify(field) ?? String(field);
}
