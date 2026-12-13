import { DEV_PHONE_NUMBER_ID } from '../config.js';
import { fixtureBody, outcomeOf, parseArgs } from './whatsapp-event.js';

const WAMID = 'wamid.dev-0f2b7c1e-1111-4222-8333-944455556666';

describe('whatsapp:event (dev script)', () => {
  it('reads the fixture, the message id and the local API', () => {
    const args = parseArgs(['--', 'failed-not-on-whatsapp', '--wamid', WAMID], { PORT: '4150' }, 1_700_000_000_000);
    expect(args).toMatchObject({ fixture: 'failed-not-on-whatsapp', wamid: WAMID, timestamp: 1_700_000_000 });
    expect(args.url.href).toBe('http://localhost:4150/webhooks/whatsapp');
  });

  it('refuses a deployed API, a malformed message id or fixture name', () => {
    expect(() => parseArgs(['delivered', '--wamid', WAMID, '--url', 'https://api.example.com'], {})).toThrow(/local API only/);
    expect(() => parseArgs(['delivered', '--wamid', 'nope'], {})).toThrow(/--wamid/);
    expect(() => parseArgs(['../secret', '--wamid', WAMID], {})).toThrow(/usage/);
  });

  it('fills every fixture for the dev phone number id, except the foreign one', () => {
    for (const name of ['delivered', 'read', 'failed-not-on-whatsapp', 'failed-other', 'user-message', 'foreign-phone-number']) {
      const body = fixtureBody(name, WAMID, 1_700_000_000);
      expect(body).not.toContain('{{');
      const parsed = JSON.parse(body) as { entry: { changes: { value: { metadata: { phone_number_id: string } } }[] }[] };
      const id = parsed.entry[0]!.changes[0]!.value.metadata.phone_number_id;
      expect(id === DEV_PHONE_NUMBER_ID).toBe(name !== 'foreign-phone-number');
    }
  });

  it('uses the API’s own phone number id when WHATSAPP_PHONE_NUMBER_ID is set (never for the foreign fixture)', () => {
    const idOf = (body: string) =>
      (JSON.parse(body) as { entry: { changes: { value: { metadata: { phone_number_id: string } } }[] }[] }).entry[0]!.changes[0]!.value.metadata.phone_number_id;
    expect(idOf(fixtureBody('delivered', WAMID, 1, '555000111'))).toBe('555000111');
    expect(idOf(fixtureBody('foreign-phone-number', WAMID, 1, '555000111'))).not.toBe('555000111');
  });

  it('a status the webhook did not apply is a failure, named; the ignored fixtures expect nothing applied', () => {
    const tally = (applied: number, extra: object = {}) => ({ applied, duplicates: 0, skipped: 0, invalid: 0, foreign: 0, retry: 0, ...extra });
    expect(outcomeOf('delivered', 200, tally(1))).toEqual({ ok: true, line: 'whatsapp:event delivered → 200, applied' });
    expect(outcomeOf('delivered', 200, tally(0, { foreign: 1 }))).toEqual({
      ok: false,
      line: 'whatsapp:event delivered → 200 but not applied (another phone number id: set WHATSAPP_PHONE_NUMBER_ID as the API reads it)',
    });
    expect(outcomeOf('read', 200, tally(0, { skipped: 1 })).ok).toBe(false);
    expect(outcomeOf('read', 200, tally(0, { duplicates: 1 })).line).toContain('already received');
    expect(outcomeOf('user-message', 200, tally(0)).ok).toBe(true);
    expect(outcomeOf('foreign-phone-number', 200, tally(0, { foreign: 1 })).ok).toBe(true);
    expect(outcomeOf('delivered', 401, null)).toEqual({ ok: false, line: 'whatsapp:event delivered → 401' });
  });

  it('inbound: a reply from a number, with its text; refuses a malformed number or an empty text', () => {
    const args = parseArgs(['--', 'inbound', '--from', '+237690000001', '--text', 'STOP'], {}, 1_700_000_000_000);
    expect(args).toMatchObject({ fixture: 'inbound', wamid: '', inbound: { fromE164: '+237690000001', text: 'STOP' }, timestamp: 1_700_000_000 });
    expect(() => parseArgs(['inbound', '--from', '690000001', '--text', 'STOP'], {})).toThrow(/--from/);
    expect(() => parseArgs(['inbound', '--from', '+237690000001'], {})).toThrow(/--text/);
    const tally = { applied: 0, duplicates: 0, skipped: 1, invalid: 0, foreign: 0, retry: 0 };
    expect(outcomeOf('inbound', 200, tally)).toMatchObject({ ok: false, line: expect.stringContaining('not STOP, ARRÊT or START') });
    expect(outcomeOf('inbound', 200, { ...tally, applied: 1, skipped: 0 }).ok).toBe(true);
  });
});
