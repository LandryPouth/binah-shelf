import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { scrubPath } from './redact.js';
import { runWithRequestContext } from './request-context.js';

export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * A caller's id is kept only when it is short and plain, so it cannot forge log
 * lines, and not all digits, which would read as a phone number.
 */
const ACCEPTED_ID = /^(?!\d+$)[A-Za-z0-9._:-]{1,128}$/;

export function resolveRequestId(
  incoming: string | string[] | undefined,
): string {
  const value = Array.isArray(incoming) ? incoming[0] : incoming;
  return value && ACCEPTED_ID.test(value) ? value : randomUUID();
}

const logger = new Logger('Http');

/**
 * The path without its query string, percent-decoded (up to three times, for a
 * double-encoded `%2540`) so the log scrubber sees `@` in an email.
 */
export function readablePath(url: string | undefined): string {
  let path = (url ?? '').split('?')[0] ?? '';
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      break;
    }
    if (decoded === path) break;
    path = decoded;
  }
  return path;
}

const isHealthCheck = (method: string | undefined, path: string) =>
  (method === 'GET' || method === 'HEAD') && (path === '/v1/health' || path === '/v1/health/');

/**
 * Gives each request its id (the caller's `x-request-id`, or a new one), echoes it
 * in the response header, runs the rest of the request inside that context, and
 * writes one access line when the response is sent (none for a successful health check). The line carries the path
 * without its query string and never the body.
 */
export function requestIdMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  res.setHeader(REQUEST_ID_HEADER, requestId);
  const started = performance.now();
  // Read now: the router rewrites req.url once the request reaches a handler.
  const path = scrubPath(
    readablePath(
      (req as IncomingMessage & { originalUrl?: string }).originalUrl ??
        req.url,
    ),
  );
  res.on('finish', () => {
    // The host and the uptime monitors call it all day (story 13-05): only a failure is logged.
    if (isHealthCheck(req.method, path) && res.statusCode < 400) return;
    logger.log({
      msg: 'request completed',
      requestId,
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    });
  });
  runWithRequestContext({ requestId }, next);
}
