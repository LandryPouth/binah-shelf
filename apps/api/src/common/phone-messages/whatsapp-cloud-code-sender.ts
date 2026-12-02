import {
  type PhoneDeliveryCode,
  PhoneCodeSender,
  PhoneDeliveryError,
  type SentCode,
} from './phone-code-sender.js';

/** The Graph API version the payload below was checked against (story 03-02, 01/12/2026). */
export const GRAPH_API_VERSION = 'v23.0';
const DEFAULT_TIMEOUT_MS = 10_000;

export interface WhatsAppCloudConfig {
  accessToken: string;
  phoneNumberId: string;
  /** The approved authentication template, with a copy-code button. */
  templateName: string;
  timeoutMs?: number;
}

/**
 * Meta's synchronous refusals (Cloud API error codes, checked 01/12/2026). The asynchronous
 * ones (delivery failed later) arrive by webhook in story 03-06. Anything unlisted is
 * PROVIDER_REFUSED: our configuration or account, not the reader's number.
 */
const META_CODES: Record<number, PhoneDeliveryCode> = {
  131026: 'NOT_ON_WHATSAPP', // message undeliverable: not a WhatsApp user, terms not accepted…
  131030: 'INVALID_NUMBER', // recipient not in the test number's allowed list
  131021: 'INVALID_NUMBER', // recipient is the sender
  131000: 'PROVIDER_UNAVAILABLE', // unknown error, retry
  131016: 'PROVIDER_UNAVAILABLE', // service unavailable
  130429: 'PROVIDER_UNAVAILABLE', // throughput reached
  131056: 'PROVIDER_UNAVAILABLE', // too many messages to this recipient, wait
};

/** A `wamid` as Meta returns it; anything else is dropped (the answer is untrusted). */
const WAMID = /^wamid\.[A-Za-z0-9_=+/-]{1,200}$/;

/**
 * Sends the code through WhatsApp Cloud API (`POST /{phone-number-id}/messages`), with
 * `fetch`: one call does not justify an SDK. The authentication template carries the code in
 * its body and in its copy-code button (Meta's « copy code » payload). Meta's answer is
 * untrusted: only its numeric error code and a well-formed message id are kept, never its text.
 */
export class WhatsAppCloudCodeSender extends PhoneCodeSender {
  constructor(
    private readonly config: WhatsAppCloudConfig,
    private readonly send_: typeof fetch = fetch,
  ) {
    super();
  }

  async sendCode(phoneE164: string, code: string, locale: 'fr'): Promise<SentCode> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(this.config.phoneNumberId)}/messages`;
    let res: Response;
    try {
      res = await this.send_(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phoneE164,
          type: 'template',
          template: {
            name: this.config.templateName,
            language: { code: locale },
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
            ],
          },
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      // Our own timeout: the request may have reached Meta, which may deliver it. Any other
      // failure (DNS, refused connection) never reached it.
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new PhoneDeliveryError(timedOut ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE');
    }
    const body = (await res.json().catch(() => null)) as unknown;
    if (res.ok) return { providerMessageId: messageId(body) };
    if (res.status >= 500) throw new PhoneDeliveryError('PROVIDER_UNAVAILABLE', metaCode(body));
    const providerCode = metaCode(body);
    throw new PhoneDeliveryError(
      (providerCode !== undefined && META_CODES[providerCode]) || 'PROVIDER_REFUSED',
      providerCode,
    );
  }
}

function metaCode(body: unknown): number | undefined {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'number' && Number.isInteger(code) ? code : undefined;
}

function messageId(body: unknown): string | null {
  const id = (body as { messages?: { id?: unknown }[] } | null)?.messages?.[0]?.id;
  return typeof id === 'string' && WAMID.test(id) ? id : null;
}
