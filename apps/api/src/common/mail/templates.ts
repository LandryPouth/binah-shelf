import { IntlMessageFormat } from 'intl-messageformat';
import type { MailMessage } from './mail-sender.js';
import en from './messages/en.json' with { type: 'json' };
import fr from './messages/fr.json' with { type: 'json' };

/** The languages an email is written in: the site's (story 12-01). */
export const MAIL_LOCALES = ['fr', 'en'] as const;
export type MailLocale = (typeof MAIL_LOCALES)[number];

/** Every email, by key: its subject, one line and one button, in each language (ICU, `messages/*.json`). */
export const MAIL_CATALOGUES: Record<MailLocale, typeof fr> = { fr, en };
export type MailKey = keyof typeof fr;

/** What an email says once rendered: a subject, one line, one button. */
export interface MailContent {
  subject: string;
  line: string;
  button: string;
  link: string;
}

/** An email to compose: its catalogue key, its ICU parameters, and the one link of its button. */
export interface MailRequest {
  key: MailKey;
  /** Numbers for a plural (story 08-09's counts). */
  params?: Record<string, string | number>;
  link: string;
}

/**
 * The language an email goes out in (story 12-02, R4): the recipient's account language; for a
 * recipient without one, the language of the request that caused the email (its `Accept-Language`,
 * read by the caller); otherwise French.
 */
export function recipientLocale(accountLocale: MailLocale | null | undefined, requestLocale?: MailLocale | null): MailLocale {
  return accountLocale ?? requestLocale ?? 'fr';
}

/** The brand colours of the email (tokens `ink`, `accent`, `paper` of docs/design/tokens.md): an email cannot read CSS variables. */
const INK = '#11151B';
const ACCENT = '#2563A6';
const PAPER = '#F7F8FA';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** One message of the catalogue in `locale`: plain text, parameters as given (escaped later, in the HTML only). */
function say(locale: MailLocale, key: MailKey, part: 'subject' | 'line' | 'button', params: Record<string, string | number>): string {
  return String(new IntlMessageFormat(MAIL_CATALOGUES[locale][key][part], locale, undefined, { ignoreTag: true }).format(params));
}

/** The email `key` in `locale`, its parameters filled in: what `composeMail` lays out. */
export function mailContent(locale: MailLocale, { key, params = {}, link }: MailRequest): MailContent {
  return { subject: say(locale, key, 'subject', params), line: say(locale, key, 'line', params), button: say(locale, key, 'button', params), link };
}

/**
 * Plain text plus a simple HTML version: the brand's name, one line, one button, in the recipient's
 * language (`<html lang>` too). A message is kept as a key and parameters until here (docs/conventions.md,
 * « Messages to a user »): never a sentence written in advance.
 */
export function composeMail(to: string, locale: MailLocale, request: MailRequest): MailMessage {
  return layoutMail(to, locale, mailContent(locale, request));
}

/**
 * The layout of `composeMail` for an email whose content is already said in `locale` (the shop
 * owner's new-order email of story 14-05 builds its own lines in both languages).
 */
export function layoutMail(to: string, locale: MailLocale, { subject, line, button, link }: MailContent): MailMessage {
  const text = `Binah Shelf\n\n${line}\n\n${button}${locale === 'fr' ? ' : ' : ': '}${link}\n`;
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:32px 16px;background:${PAPER};font-family:Helvetica,Arial,sans-serif;color:${INK}">
<div style="max-width:480px;margin:0 auto">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Binah Shelf</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 24px">${escapeHtml(line)}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:${ACCENT};color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:600;padding:12px 20px;border-radius:10px">${escapeHtml(button)}</a>
</div></body></html>`;
  return { to, subject, text, html, link, locale };
}

/**
 * The one builder of a link sent to a user (story 12-02, R5; emails now, epic 11's WhatsApp messages
 * later): `path` under the recipient's language prefix (`/en/reset-password?token=…`; owner, 2026-12-11:
 * no unprefixed URL), on `origin`, else the first origin of `FRONTEND_URL`, else `http://localhost:3000`
 * in development.
 */
export function webLink(
  path: string,
  locale: MailLocale,
  { query, origin, env = process.env }: { query?: Record<string, string>; origin?: string; env?: NodeJS.ProcessEnv } = {},
): string {
  const first = origin ?? (env.FRONTEND_URL ?? '').split(',').map((value) => value.trim()).find(Boolean);
  const url = new URL(`/${locale}${path === '/' ? '' : path}`, first || 'http://localhost:3000');
  for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
  return url.toString();
}
