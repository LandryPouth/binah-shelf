import { WAMID } from './meta-constants.js';
import { GRAPH_API_VERSION } from './whatsapp-cloud-code-sender.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate, WhatsAppSendError } from './whatsapp-message-sender.js';

const DEFAULT_TIMEOUT_MS = 10_000;

export interface WhatsAppCloudMessageConfig {
  accessToken: string;
  phoneNumberId: string;
  /** The approved Meta template name of each kind; one name holds its French and English versions. */
  templates: Readonly<Record<WhatsAppMessageTemplate, string>>;
  timeoutMs?: number;
}

/**
 * Sends a template message through WhatsApp Cloud API (`POST /{phone-number-id}/messages`, story
 * 11-01), with the same variables as epic 03's code sender plus one template name per kind. The
 * template's language is the recipient's. Meta's answer is untrusted: only its numeric error
 * code and a well-formed message id are kept, never its text.
 */
export class WhatsAppCloudMessageSender extends WhatsAppMessageSender {
  constructor(
    private readonly config: WhatsAppCloudMessageConfig,
    private readonly send_: typeof fetch = fetch,
  ) {
    super();
  }

  send(phoneE164: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    return this.post({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phoneE164,
      type: 'template',
      template: {
        name: this.config.templates[template],
        language: { code: language },
        components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
      },
    });
  }

  /** A plain text, allowed by Meta only within 24 h of the person's own message (story 11-02's « STOP » reply). */
  sendText(phoneE164: string, text: string, _language: WhatsAppLanguage): Promise<SentMessage> {
    return this.post({ messaging_product: 'whatsapp', recipient_type: 'individual', to: phoneE164, type: 'text', text: { body: text } });
  }

  private async post(message: Record<string, unknown>): Promise<SentMessage> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(this.config.phoneNumberId)}/messages`;
    let res: Response;
    try {
      res = await this.send_(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.config.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new WhatsAppSendError(timedOut ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE');
    }
    const body = (await res.json().catch(() => null)) as unknown;
    if (res.ok) return { providerMessageId: messageId(body) };
    throw new WhatsAppSendError(res.status >= 500 ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_REFUSED', metaCode(body));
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
