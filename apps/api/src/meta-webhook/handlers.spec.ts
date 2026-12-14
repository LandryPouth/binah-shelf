import { MetaWebhookHandlers, type StatusOwner } from './handlers.js';

const owner = (): StatusOwner => ({ owns: () => Promise.resolve(false), apply: () => Promise.resolve('APPLIED') });

describe('the webhook handler registry (story 11-02)', () => {
  it('keeps each owner and each inbound handler, in order', () => {
    const handlers = new MetaWebhookHandlers();
    const codes = owner();
    const messages = owner();
    const inbound = () => Promise.resolve({ handled: false });
    handlers.onStatus('codes', codes, { devIdPrefix: 'wamid.dev-code-' });
    handlers.onStatus('messages', messages, { devIdPrefix: 'wamid.dev-msg-' });
    handlers.onInbound(inbound);
    expect(handlers.statusOwners()).toEqual([codes, messages]);
    expect(handlers.inboundHandlers()).toEqual([inbound]);
  });

  it('refuses to start when two owners’ dev prefixes overlap, either way round', () => {
    const handlers = new MetaWebhookHandlers();
    handlers.onStatus('codes', owner(), { devIdPrefix: 'wamid.dev-code-' });
    expect(() => handlers.onStatus('wide', owner(), { devIdPrefix: 'wamid.dev-' })).toThrow(/share the dev id prefix/);
    expect(() => handlers.onStatus('narrow', owner(), { devIdPrefix: 'wamid.dev-code-x' })).toThrow(/share the dev id prefix/);
    expect(handlers.statusOwners()).toHaveLength(1);
  });

  it('refuses one name twice', () => {
    const handlers = new MetaWebhookHandlers();
    handlers.onStatus('codes', owner(), { devIdPrefix: 'wamid.dev-code-' });
    expect(() => handlers.onStatus('codes', owner(), { devIdPrefix: 'wamid.dev-other-' })).toThrow(/registered twice/);
  });
});
