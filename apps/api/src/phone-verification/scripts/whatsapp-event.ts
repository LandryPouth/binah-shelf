import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WAMID } from '../../common/phone-messages/whatsapp-cloud-code-sender.js';
import { signMetaBody } from '../whatsapp-webhook/signature.js';

/** The fixtures Meta's statuses are copied from (`test/fixtures/whatsapp/<name>.json`). */
export const FIXTURES_DIR = new URL('../../../test/fixtures/whatsapp/', import.meta.url);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface EventArgs {
  fixture: string;
  wamid: string;
  /** Unix seconds; now by default. */
  timestamp: number;
  url: URL;
}

/**
 * `<fixture> --wamid <id> [--timestamp <unix seconds>] [--url http://localhost:<port>]`. Only a
 * local API: this signs with the dev app secret, never towards a deployed server.
 */
export function parseArgs(argv: readonly string[], env: NodeJS.ProcessEnv, now = Date.now()): EventArgs {
  const args = argv.filter((a) => a !== '--');
  const flag = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? undefined : args[i + 1];
  };
  const fixture = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  if (!fixture || !/^[a-z0-9-]+$/.test(fixture)) throw new Error('usage: whatsapp:event -- <fixture> --wamid <id> [--timestamp <s>] [--url <local API>]');
  const wamid = flag('wamid') ?? '';
  if (!WAMID.test(wamid)) throw new Error('--wamid: the id the dev sender printed (`[wamid] wamid.dev-…`)');
  const timestamp = flag('timestamp') === undefined ? Math.floor(now / 1000) : Number(flag('timestamp'));
  if (!Number.isInteger(timestamp) || timestamp < 0) throw new Error('--timestamp: Unix seconds');
  const url = new URL(flag('url') ?? `http://localhost:${env.PORT ?? 8000}`);
  if (!LOCAL_HOSTS.has(url.hostname)) throw new Error('--url: a local API only (localhost)');
  return { fixture, wamid, timestamp, url: new URL('/webhooks/whatsapp', url) };
}

/** The fixture with its placeholders filled: the exact bytes that are signed and sent. */
export function fixtureBody(fixture: string, wamid: string, timestamp: number): string {
  return readFileSync(new URL(`${fixture}.json`, FIXTURES_DIR), 'utf8')
    .replaceAll('{{WAMID}}', wamid)
    .replaceAll('{{TIMESTAMP}}', String(timestamp));
}

/** Signs a fixture with `WHATSAPP_APP_SECRET` (apps/api/.env) and posts it to the local API, as Meta would. */
async function main(): Promise<void> {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) throw new Error('WHATSAPP_APP_SECRET is missing in apps/api/.env (any dev value; the API reads the same one)');
  const { fixture, wamid, timestamp, url } = parseArgs(process.argv.slice(2), process.env);
  const body = fixtureBody(fixture, wamid, timestamp);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signMetaBody(body, secret) },
    body,
  });
  process.stdout.write(`whatsapp:event ${fixture} → ${res.status}\n`);
  if (!res.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
