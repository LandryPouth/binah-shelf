import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  MailDeliveryError,
  type MailMessage,
  MailSender,
} from '../../src/common/mail/mail-sender.js';

/** Captures account emails instead of sending them; can fail the next sends like Resend down. */
export class FakeMailSender extends MailSender {
  readonly sent: MailMessage[] = [];
  failing = false;

  send(message: MailMessage): Promise<void> {
    if (this.failing) return Promise.reject(new MailDeliveryError('RESEND_INTERNAL_SERVER_ERROR', 500));
    this.sent.push(message);
    return Promise.resolve();
  }

  to(address: string): MailMessage[] {
    return this.sent.filter((m) => m.to === address);
  }
}

/** The token of a link `…/<locale>/<path>?token=…`: every emailed link carries the language prefix (story 12-02). */
export function tokenOf(message: MailMessage | undefined, path: string, locale: 'fr' | 'en' = 'fr'): string {
  if (!message) throw new Error('no email');
  const url = new URL(message.link);
  expect(url.pathname).toBe(`/${locale}${path}`);
  const token = url.searchParams.get('token');
  if (!token) throw new Error('no token in the link');
  return token;
}

export function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
}

/** The `name=value` pairs a response sets, ready to send back as a `Cookie` header. */
export function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((c) => c.split(';')[0])
    .join('; ');
}

/** The refresh cookie alone, as the browser sends it to `/api/v1/auth`. */
export function refreshCookie(res: request.Response): string {
  return setCookies(res).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
}

export const emailWith = (prefix: string) => (label: string) =>
  `${prefix}${label}-${randomUUID().slice(0, 8)}@example.com`;

/** A distinct documentation address (RFC 5737) per call: each test gets its own IP bucket. */
let ipCounter = 0;
export const nextIp = () => `192.0.2.${(ipCounter = (ipCounter % 250) + 1)}`;
