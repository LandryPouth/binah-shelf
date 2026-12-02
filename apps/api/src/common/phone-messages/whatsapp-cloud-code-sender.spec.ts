import { PhoneDeliveryError } from './phone-code-sender.js';
import { GRAPH_API_VERSION, WhatsAppCloudCodeSender } from './whatsapp-cloud-code-sender.js';

const CONFIG = { accessToken: 'test-only-token', phoneNumberId: '1234567890', templateName: 'binah_code' };

type Call = [string, RequestInit];

/** A stubbed Graph API: records each call, answers `status` with `body`. */
function graph(status: number, body: unknown) {
  const calls: Call[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, send };
}

const refusal = (code: number) => ({ error: { message: 'Recipient +237699124021 …', type: 'OAuthException', code } });

describe('WhatsAppCloudCodeSender', () => {
  it('posts the authentication template with the code in the body and the copy-code button', async () => {
    const { calls, send } = graph(200, {
      messaging_product: 'whatsapp',
      contacts: [{ input: '+237699124021', wa_id: '237699124021' }],
      messages: [{ id: 'wamid.HBgLMjM3Njk5MTI0MDIxFQIAERgSQ0ZBQjI3' }],
    });
    const sent = await new WhatsAppCloudCodeSender(CONFIG, send).sendCode('+237699124021', '471905', 'fr');
    expect(sent).toEqual({ providerMessageId: 'wamid.HBgLMjM3Njk5MTI0MDIxFQIAERgSQ0ZBQjI3' });

    const [url, init] = calls[0]!;
    expect(url).toBe(`https://graph.facebook.com/${GRAPH_API_VERSION}/1234567890/messages`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer test-only-token');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '+237699124021',
      type: 'template',
      template: {
        name: 'binah_code',
        language: { code: 'fr' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: '471905' }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '471905' }] },
        ],
      },
    });
  });

  it('an odd message id from Meta is not kept', async () => {
    for (const messages of [[{ id: '<script>' }], [], undefined, [{ id: 'wamid.' + 'x'.repeat(300) }]]) {
      const { send } = graph(200, { messages });
      expect(await new WhatsAppCloudCodeSender(CONFIG, send).sendCode('+237699124021', '471905', 'fr')).toEqual({
        providerMessageId: null,
      });
    }
  });

  it.each([
    [131026, 'NOT_ON_WHATSAPP'],
    [131030, 'INVALID_NUMBER'],
    [131021, 'INVALID_NUMBER'],
    [131000, 'PROVIDER_UNAVAILABLE'],
    [131016, 'PROVIDER_UNAVAILABLE'],
    [130429, 'PROVIDER_UNAVAILABLE'],
    [131056, 'PROVIDER_UNAVAILABLE'],
    [190, 'PROVIDER_REFUSED'],
    [132001, 'PROVIDER_REFUSED'],
    [368, 'PROVIDER_REFUSED'],
    [100, 'PROVIDER_REFUSED'],
  ])("Meta's error %i maps to %s, never Meta's message", async (metaCode, constant) => {
    const { send } = graph(400, refusal(metaCode));
    const error = await new WhatsAppCloudCodeSender(CONFIG, send).sendCode('+237699124021', '471905', 'fr').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PhoneDeliveryError);
    expect(error).toMatchObject({ code: constant, providerCode: metaCode });
    expect(String((error as Error).message)).not.toMatch(/699124021|471905|Recipient/);
  });

  it('a 5xx, a non-JSON answer or a network failure is PROVIDER_UNAVAILABLE; a timeout is PROVIDER_TIMEOUT (review 1)', async () => {
    const down = graph(503, '<html>');
    await expect(new WhatsAppCloudCodeSender(CONFIG, down.send).sendCode('+237699124021', '1', 'fr')).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
    const unreachable = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(new WhatsAppCloudCodeSender(CONFIG, unreachable).sendCode('+237699124021', '1', 'fr')).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
    // A Graph API that never answers: the request is aborted by its own timeout. Meta may
    // still deliver it, so it is told apart (the code counts against the limits).
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    await expect(
      new WhatsAppCloudCodeSender({ ...CONFIG, timeoutMs: 20 }, hanging).sendCode('+237699124021', '1', 'fr'),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
  });

  it('a 4xx with no recognisable error is PROVIDER_REFUSED', async () => {
    const odd = graph(400, { nope: true });
    await expect(new WhatsAppCloudCodeSender(CONFIG, odd.send).sendCode('+237699124021', '1', 'fr')).rejects.toMatchObject({
      code: 'PROVIDER_REFUSED',
      providerCode: undefined,
    });
  });
});
