import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WAMID } from '../../common/phone-messages/meta-constants.js';
import { DEV_PHONE_NUMBER_ID } from '../config.js';
import { devEventBody } from '../dev-player.js';
import { signMetaBody } from '../signature.js';
import type { WebhookTally } from '../meta-webhook.service.js';

/** The fixtures Meta's statuses are copied from (`test/fixtures/whatsapp/<name>.json`). */
export const FIXTURES_DIR = new URL('../../../test/fixtures/whatsapp/', import.meta.url);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface EventArgs {
  fixture: string;
  /** Empty for `inbound`, which makes its own message id. */
  wamid: string;
  /** `inbound` only: the sender's number (E.164) and the text. */
  inbound?: { fromE164: string; text: string };
  /** Unix seconds; now by default. */
  timestamp: number;
  url: URL;
}

const E164 = /^\+[1-9][0-9]{5,14}$/;

/**
 * `<fixture> --wamid <id> [--timestamp <unix seconds>] [--url http://localhost:<port>]`, or
 * `inbound --from +2376… --text STOP [--timestamp …] [--url …]` (a reply, as Meta would send it).
 * Only a local API: this signs with the dev app secret, never towards a deployed server.
 */
export function parseArgs(argv: readonly string[], env: NodeJS.ProcessEnv, now = Date.now()): EventArgs {
  const args = argv.filter((a) => a !== '--');
  const flag = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? undefined : args[i + 1];
  };
  const fixture = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  if (!fixture || !/^[a-z0-9-]+$/.test(fixture))
    throw new Error('usage: whatsapp:event -- <fixture> --wamid <id> | inbound --from <+237…> --text <text> [--timestamp <s>] [--url <local API>]');
  let inbound: EventArgs['inbound'];
  const wamid = fixture === 'inbound' ? '' : (flag('wamid') ?? '');
  if (fixture === 'inbound') {
    const fromE164 = flag('from') ?? '';
    const text = (flag('text') ?? '').trim();
    if (!E164.test(fromE164)) throw new Error('--from: the sender\'s number in E.164 (+2376…)');
    if (!text) throw new Error('--text: the reply (STOP, ARRÊT, START…)');
    inbound = { fromE164, text };
  } else if (!WAMID.test(wamid)) throw new Error('--wamid: the id the dev sender printed (`[wamid] wamid.dev-…`)');
  const timestamp = flag('timestamp') === undefined ? Math.floor(now / 1000) : Number(flag('timestamp'));
  if (!Number.isInteger(timestamp) || timestamp < 0) throw new Error('--timestamp: Unix seconds');
  const url = new URL(flag('url') ?? `http://localhost:${env.PORT ?? 8000}`);
  if (!LOCAL_HOSTS.has(url.hostname)) throw new Error('--url: a local API only (localhost)');
  return { fixture, wamid, ...(inbound ? { inbound } : {}), timestamp, url: new URL('/webhooks/whatsapp', url) };
}

/** Fixtures the webhook must leave alone: nothing applied is their success. */
const IGNORED_FIXTURES = new Set(['foreign-phone-number', 'user-message']);

/**
 * The fixture with its placeholders filled: the exact bytes that are signed and sent. With
 * `phoneNumberId` (the API's `WHATSAPP_PHONE_NUMBER_ID`), our fixtures carry it instead of the
 * dev id, so the webhook reads them; the foreign fixture keeps its other id.
 */
export function fixtureBody(fixture: string, wamid: string, timestamp: number, phoneNumberId?: string): string {
  const body = readFileSync(new URL(`${fixture}.json`, FIXTURES_DIR), 'utf8')
    .replaceAll('{{WAMID}}', wamid)
    .replaceAll('{{TIMESTAMP}}', String(timestamp));
  return phoneNumberId ? body.replaceAll(`"${DEV_PHONE_NUMBER_ID}"`, JSON.stringify(phoneNumberId)) : body;
}

/**
 * What to tell the developer: a 200 whose status changed nothing is not a success (another phone
 * number id, an unknown message id, not forward, stale), except for the fixtures meant to be ignored.
 */
export function outcomeOf(fixture: string, httpStatus: number, tally: WebhookTally | null): { ok: boolean; line: string } {
  const head = `whatsapp:event ${fixture} → ${httpStatus}`;
  if (httpStatus !== 200 || !tally) return { ok: false, line: head };
  if (IGNORED_FIXTURES.has(fixture)) return { ok: tally.applied === 0, line: `${head}, ignored as expected` };
  if (tally.applied > 0) return { ok: true, line: `${head}, applied` };
  if (tally.duplicates > 0) return { ok: true, line: `${head}, already received (a replay changes nothing)` };
  if (fixture === 'inbound') return { ok: false, line: `${head} but not applied (not STOP, ARRÊT or START, or older than the number's last word)` };
  if (tally.foreign > 0)
    return { ok: false, line: `${head} but not applied (another phone number id: set WHATSAPP_PHONE_NUMBER_ID as the API reads it)` };
  return { ok: false, line: `${head} but not applied (unknown message id, not forward, or too old)` };
}

/** Signs a fixture with `WHATSAPP_APP_SECRET` (apps/api/.env) and posts it to the local API, as Meta would. */
async function main(): Promise<void> {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) throw new Error('WHATSAPP_APP_SECRET is missing in apps/api/.env (any dev value; the API reads the same one)');
  const { fixture, wamid, inbound, timestamp, url } = parseArgs(process.argv.slice(2), process.env);
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || undefined;
  const body = inbound
    ? devEventBody({ kind: 'inbound', ...inbound }, phoneNumberId ?? DEV_PHONE_NUMBER_ID, timestamp, `wamid.dev-in-${randomUUID()}`)
    : fixtureBody(fixture, wamid, timestamp, phoneNumberId);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signMetaBody(body, secret) },
    body,
  });
  const tally = (await res.json().catch(() => null)) as WebhookTally | null;
  const { ok, line } = outcomeOf(fixture, res.status, tally);
  (ok ? process.stdout : process.stderr).write(`${line}\n`);
  if (!ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
