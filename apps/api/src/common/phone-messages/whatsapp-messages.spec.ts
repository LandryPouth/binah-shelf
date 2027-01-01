import { devOutbox } from './dev-outbox.js';
import { DevWhatsAppMessageSender } from './dev-whatsapp-message-sender.js';
import { createWhatsAppMessageSender } from './phone-messages.module.js';
import { WhatsAppCloudMessageSender } from './whatsapp-cloud-message-sender.js';
import { NotConfiguredWhatsAppMessageSender, WhatsAppSendError } from './whatsapp-message-sender.js';

const META = {
  WHATSAPP_ACCESS_TOKEN: 'test-only-token',
  WHATSAPP_PHONE_NUMBER_ID: '1234567890',
  WHATSAPP_TEMPLATE_NAME: 'binah_code',
  WHATSAPP_TEMPLATE_REQUEST_ANSWERED: 'binah_request_answered',
  WHATSAPP_TEMPLATE_REQUEST_FOUND: 'binah_request_found',
  WHATSAPP_TEMPLATE_SHELF_PRICE_DROP: 'binah_shelf_price_drop',
  WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK: 'binah_shelf_back_in_stock',
  WHATSAPP_TEMPLATE_ORDER_ACCEPTED: 'binah_order_accepted',
  WHATSAPP_TEMPLATE_ORDER_READY: 'binah_order_ready',
  WHATSAPP_TEMPLATE_ORDER_HANDED_OVER: 'binah_order_handed_over',
  WHATSAPP_TEMPLATE_DISPUTE_OPENED: 'binah_dispute_opened',
  WHATSAPP_TEMPLATE_DISPUTE_ANSWERED: 'binah_dispute_answered',
  WHATSAPP_TEMPLATE_DISPUTE_DECIDED: 'binah_dispute_decided',
  WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING: 'binah_payout_number_changing',
  WHATSAPP_TEMPLATE_PAYOUT_SENT: 'binah_payout_sent',
  WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED: 'binah_payout_number_refused',
  WHATSAPP_TEMPLATE_REFUND_SENT: 'binah_refund_sent',
};

const created = (env: NodeJS.ProcessEnv, warn: (m: string) => void = () => {}) => createWhatsAppMessageSender(env, warn);

function errorOf(fn: () => unknown): Error | undefined {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  return undefined;
}

describe('message sender by environment (story 11-01)', () => {
  it('Cloud API when the connection and every message template are set, in any environment', () => {
    expect(created({ NODE_ENV: 'production', ...META })).toBeInstanceOf(WhatsAppCloudMessageSender);
    expect(created({ NODE_ENV: 'development', ...META })).toBeInstanceOf(WhatsAppCloudMessageSender);
  });

  it('none of the message templates in development and tests: the dev sender, even with the code sender set up', () => {
    expect(created({ NODE_ENV: 'development' })).toBeInstanceOf(DevWhatsAppMessageSender);
    expect(created({ NODE_ENV: 'test', WHATSAPP_TEMPLATE_REQUEST_ANSWERED: ' ' })).toBeInstanceOf(DevWhatsAppMessageSender);
    const { WHATSAPP_TEMPLATE_REQUEST_ANSWERED: _none, WHATSAPP_TEMPLATE_REQUEST_FOUND: _found, WHATSAPP_TEMPLATE_SHELF_PRICE_DROP: _drop, WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK: _back, WHATSAPP_TEMPLATE_ORDER_ACCEPTED: _accepted, WHATSAPP_TEMPLATE_ORDER_READY: _ready, WHATSAPP_TEMPLATE_ORDER_HANDED_OVER: _handed, WHATSAPP_TEMPLATE_DISPUTE_OPENED: _opened, WHATSAPP_TEMPLATE_DISPUTE_ANSWERED: _answered, WHATSAPP_TEMPLATE_DISPUTE_DECIDED: _decided, WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING: _payout, WHATSAPP_TEMPLATE_PAYOUT_SENT: _sent, WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED: _refused, WHATSAPP_TEMPLATE_REFUND_SENT: _refund, ...codeOnly } = META;
    expect(created({ NODE_ENV: 'development', ...codeOnly })).toBeInstanceOf(DevWhatsAppMessageSender);
  });

  it('production without them never picks the dev sender: every send is skipped, with one warning at start', () => {
    const { WHATSAPP_TEMPLATE_REQUEST_ANSWERED: _none, WHATSAPP_TEMPLATE_REQUEST_FOUND: _found, WHATSAPP_TEMPLATE_SHELF_PRICE_DROP: _drop, WHATSAPP_TEMPLATE_SHELF_BACK_IN_STOCK: _back, WHATSAPP_TEMPLATE_ORDER_ACCEPTED: _accepted, WHATSAPP_TEMPLATE_ORDER_READY: _ready, WHATSAPP_TEMPLATE_ORDER_HANDED_OVER: _handed, WHATSAPP_TEMPLATE_DISPUTE_OPENED: _opened, WHATSAPP_TEMPLATE_DISPUTE_ANSWERED: _answered, WHATSAPP_TEMPLATE_DISPUTE_DECIDED: _decided, WHATSAPP_TEMPLATE_PAYOUT_NUMBER_CHANGING: _payout, WHATSAPP_TEMPLATE_PAYOUT_SENT: _sent, WHATSAPP_TEMPLATE_PAYOUT_NUMBER_REFUSED: _refused, WHATSAPP_TEMPLATE_REFUND_SENT: _refund, ...codeOnly } = META;
    for (const env of [{ NODE_ENV: 'production' }, {}, { NODE_ENV: 'production', ...codeOnly }]) {
      const warnings: string[] = [];
      const sender = created(env, (m) => warnings.push(m));
      expect(sender).toBeInstanceOf(NotConfiguredWhatsAppMessageSender);
      expect(sender).not.toBeInstanceOf(DevWhatsAppMessageSender);
      expect(sender.configured).toBe(false);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/WHATSAPP_TEMPLATE_REQUEST_ANSWERED/);
    }
  });

  it('half set refuses to start, naming the missing variables and never a value', () => {
    // A template without the connection.
    const error = errorOf(() => created({ NODE_ENV: 'development', WHATSAPP_TEMPLATE_REQUEST_ANSWERED: 'binah_request_answered' }));
    expect(error?.message).toMatch(/WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID/);
    expect(error?.message).not.toMatch(/binah_request_answered/);
    // A connection with half of it.
    const { WHATSAPP_PHONE_NUMBER_ID: _id, ...partial } = META;
    const other = errorOf(() => created({ NODE_ENV: 'production', ...partial }));
    expect(other?.message).toMatch(/WHATSAPP_PHONE_NUMBER_ID/);
    expect(other?.message).not.toMatch(/test-only-token/);
  });
});

describe('DevWhatsAppMessageSender', () => {
  it('writes the masked number, the template, its language and its parameters, and answers a wamid.dev id', async () => {
    const lines: string[] = [];
    const sent = await new DevWhatsAppMessageSender({ NODE_ENV: 'development' }, (l) => lines.push(l)).send(
      '+237677123412',
      'request_answered',
      'en',
      ['Page 237', '5,500 FCFA'],
    );
    expect(lines).toEqual(['[whatsapp] +237 6•• •• •• 12 · request_answered · en · Page 237 · 5,500 FCFA\n']);
    expect(lines.join('')).not.toContain('677123412');
    expect(sent.providerMessageId).toMatch(/^wamid\.dev-msg-[0-9a-f-]{36}$/);
  });

  it('a text reply (story 11-02): written with its language, kept in the dev outbox under a wamid.dev-msg id', async () => {
    const lines: string[] = [];
    const sent = await new DevWhatsAppMessageSender({ NODE_ENV: 'development' }, (l) => lines.push(l)).sendText('+237677123412', 'Répondez START', 'fr');
    expect(lines).toEqual(['[whatsapp] +237 6•• •• •• 12 · text · fr · Répondez START\n']);
    expect(sent.providerMessageId).toMatch(/^wamid\.dev-msg-[0-9a-f-]{36}$/);
    expect(devOutbox.find(sent.providerMessageId!)).toMatchObject({ template: 'text', language: 'fr', params: ['Répondez START'], phoneMasked: '+237 6•• •• •• 12' });
  });

  it('refuses production, and an unset NODE_ENV', () => {
    expect(() => new DevWhatsAppMessageSender({ NODE_ENV: 'production' })).toThrow(/development only/);
    expect(() => new DevWhatsAppMessageSender({})).toThrow(/development only/);
  });
});

describe('WhatsAppCloudMessageSender', () => {
  const config = { accessToken: 'test-only-token', phoneNumberId: '42', templates: { request_answered: 'binah_request_answered', request_found: 'binah_request_found', shelf_price_drop: 'binah_shelf_price_drop', shelf_back_in_stock: 'binah_shelf_back_in_stock', order_accepted: 'binah_order_accepted', order_ready: 'binah_order_ready', order_handed_over: 'binah_order_handed_over', dispute_opened: 'binah_dispute_opened', dispute_answered: 'binah_dispute_answered', dispute_decided: 'binah_dispute_decided', payout_number_changing: 'binah_payout_number_changing', payout_sent: 'binah_payout_sent', payout_number_refused: 'binah_payout_number_refused', refund_sent: 'binah_refund_sent' } };

  it('sends the kind’s template in the recipient’s language with its parameters, and keeps a well-formed wamid', async () => {
    let body: unknown;
    const fake = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.ABC123' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const sent = await new WhatsAppCloudMessageSender(config, fake).send('+237677123412', 'request_answered', 'en', ['Page 237', '5,500 FCFA']);
    expect(sent.providerMessageId).toBe('wamid.ABC123');
    expect(body).toMatchObject({
      to: '+237677123412',
      template: {
        name: 'binah_request_answered',
        language: { code: 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Page 237' }, { type: 'text', text: '5,500 FCFA' }] }],
      },
    });
  });

  it('a text reply (story 11-02) is a plain text message, no template', async () => {
    let body: unknown;
    const fake = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.ABC124' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const sent = await new WhatsAppCloudMessageSender(config, fake).sendText('+237677123412', 'Reply START', 'en');
    expect(sent.providerMessageId).toBe('wamid.ABC124');
    expect(body).toEqual({ messaging_product: 'whatsapp', recipient_type: 'individual', to: '+237677123412', type: 'text', text: { body: 'Reply START' } });
  });

  it('a refusal or an outage is a WhatsAppSendError holding Meta’s code only', async () => {
    const answer = (status: number) =>
      (async () => new Response(JSON.stringify({ error: { code: 131026, message: 'secret +237677123412' } }), { status })) as unknown as typeof fetch;
    const refused = await new WhatsAppCloudMessageSender(config, answer(400)).send('+237677123412', 'request_answered', 'fr', []).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(WhatsAppSendError);
    expect(refused).toMatchObject({ reason: 'PROVIDER_REFUSED', providerCode: 131026 });
    expect((refused as Error).message).not.toContain('677123412');
    const down = await new WhatsAppCloudMessageSender(config, answer(503)).send('+237677123412', 'request_answered', 'fr', []).catch((e: unknown) => e);
    expect(down).toMatchObject({ reason: 'PROVIDER_UNAVAILABLE' });
  });
});
