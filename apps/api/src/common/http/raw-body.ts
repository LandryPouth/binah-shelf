import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpException, HttpStatus } from '@nestjs/common';
import { toApiError } from '../errors/api-error.js';
import { REQUEST_ID_HEADER } from '../logging/request-id.middleware.js';

/** A request whose body this reader kept as bytes (`req.body`), for a signature over them. */
export type RawBodyRequest = IncomingMessage & { body?: unknown };

/** Writes the API error shape straight to the response (middleware runs before Nest's filter). */
export function writeApiError(res: ServerResponse, exception: HttpException): void {
  const { status, ...error } = toApiError(exception);
  const requestId = String(res.getHeader(REQUEST_ID_HEADER) ?? '');
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: { ...error, requestId } }));
}

const pathOf = (url: string | undefined) => (url ?? '').split('?')[0]!.replace(/\/+$/, '');

/**
 * For the POST routes in `paths` only, reads the body as raw bytes into `req.body` (a Buffer),
 * before the JSON parser, which then leaves it alone: a signed webhook is checked over the
 * exact bytes the sender signed, and parsed only after. At most `limit` bytes: a declared or
 * streamed body over it answers 413 without being kept; a compressed body answers 415 (the
 * signature is over what was sent, and an inflated body escapes the limit). Nothing of the
 * body is logged.
 */
export function rawBodyFor(paths: readonly string[], limit: number) {
  return (req: RawBodyRequest, res: ServerResponse, next: () => void): void => {
    if (req.method !== 'POST' || !paths.includes(pathOf(req.url))) return next();
    const refuse = (exception: HttpException) => {
      // Stop reading what is left; the connection closes after the answer.
      res.setHeader('connection', 'close');
      writeApiError(res, exception);
      req.resume();
    };
    const encoding = (req.headers['content-encoding'] ?? 'identity').toLowerCase();
    if (encoding !== 'identity') return refuse(new HttpException('Unsupported encoding', HttpStatus.UNSUPPORTED_MEDIA_TYPE));
    if (Number(req.headers['content-length']) > limit) return refuse(new HttpException('Too large', HttpStatus.PAYLOAD_TOO_LARGE));

    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        chunks.length = 0;
        refuse(new HttpException('Too large', HttpStatus.PAYLOAD_TOO_LARGE));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      req.body = Buffer.concat(chunks, size);
      next();
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      chunks.length = 0;
      if (!res.headersSent && !res.writableEnded) refuse(new HttpException('Bad request', HttpStatus.BAD_REQUEST));
    });
  };
}
