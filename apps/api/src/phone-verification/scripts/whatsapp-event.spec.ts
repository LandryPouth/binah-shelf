import { DEV_PHONE_NUMBER_ID } from '../whatsapp-webhook/config.js';
import { fixtureBody, parseArgs } from './whatsapp-event.js';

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
});
