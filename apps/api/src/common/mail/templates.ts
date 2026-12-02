import type { MailMessage } from './mail-sender.js';

/** What an account email says: a subject, one line, one button. */
export interface MailContent {
  subject: string;
  line: string;
  button: string;
  link: string;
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

/** Plain text plus a simple HTML version: the brand's name, one line, one button. */
export function composeMail(to: string, { subject, line, button, link }: MailContent): MailMessage {
  const text = `Binah Shelf\n\n${line}\n\n${button} : ${link}\n`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:32px 16px;background:${PAPER};font-family:Helvetica,Arial,sans-serif;color:${INK}">
<div style="max-width:480px;margin:0 auto">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">Binah Shelf</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 24px">${escapeHtml(line)}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:${ACCENT};color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:600;padding:12px 20px;border-radius:10px">${escapeHtml(button)}</a>
</div></body></html>`;
  return { to, subject, text, html, link };
}

/**
 * The web page an email's button opens: `path` on the first origin of `FRONTEND_URL` (the one
 * identity's emailed links use too), `http://localhost:3000` when unset in development.
 */
export function webLink(path: string, env: NodeJS.ProcessEnv = process.env): string {
  const first = (env.FRONTEND_URL ?? '').split(',').map((origin) => origin.trim()).find(Boolean);
  return new URL(path, first || 'http://localhost:3000').toString();
}
