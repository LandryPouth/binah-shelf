import { DevMailSender } from './dev-mail-sender.js';
import { createMailSender } from './mail.module.js';
import { MailDeliveryError } from './mail-sender.js';
import { ResendMailSender } from './resend-mail-sender.js';
import { composeMail } from './templates.js';

const message = composeMail('aicha@example.com', 'fr', { key: 'passwordReset', link: 'http://localhost:3300/fr/reset-password?token=abc123' });

describe('DevMailSender', () => {
  it('writes the language, the subject and the link to the dev log, never the address', async () => {
    const lines: string[] = [];
    await new DevMailSender({ NODE_ENV: 'development' }, (l) => lines.push(l)).send(message);
    expect(lines).toEqual([
      '[mail] (fr) Choisir un nouveau mot de passe → http://localhost:3300/fr/reset-password?token=abc123\n',
    ]);
    expect(lines.join('')).not.toContain('aicha@example.com');
  });

  it('refuses production, and an unset NODE_ENV (which counts as production)', () => {
    expect(() => new DevMailSender({ NODE_ENV: 'production' })).toThrow(/development only/);
    expect(() => new DevMailSender({})).toThrow(/development only/);
  });
});

describe('createMailSender', () => {
  it('Resend when the key is set; the dev sink without it in development and tests', () => {
    expect(
      createMailSender({ NODE_ENV: 'production', RESEND_API_KEY: 're_x', EMAIL_FROM: 'Binah Shelf <bonjour@example.com>' }),
    ).toBeInstanceOf(ResendMailSender);
    expect(createMailSender({ NODE_ENV: 'development' })).toBeInstanceOf(DevMailSender);
    expect(createMailSender({ NODE_ENV: 'test', RESEND_API_KEY: '  ' })).toBeInstanceOf(DevMailSender);
  });

  it('production refuses to start without EMAIL_FROM: no fallback to the sandbox sender', () => {
    expect(() => createMailSender({ NODE_ENV: 'production', RESEND_API_KEY: 're_x' })).toThrow(/EMAIL_FROM is missing/);
    expect(() => createMailSender({ RESEND_API_KEY: 're_x', EMAIL_FROM: ' ' })).toThrow(/EMAIL_FROM is missing/);
    expect(
      createMailSender({ NODE_ENV: 'production', RESEND_API_KEY: 're_x', EMAIL_FROM: 'Binah Shelf <bonjour@example.com>' }),
    ).toBeInstanceOf(ResendMailSender);
    // Development may still try a key with Resend's sandbox sender.
    expect(createMailSender({ NODE_ENV: 'development', RESEND_API_KEY: 're_x' })).toBeInstanceOf(ResendMailSender);
  });

  it('production refuses to start without a key', () => {
    expect(() => createMailSender({ NODE_ENV: 'production' })).toThrow(/RESEND_API_KEY is missing/);
    expect(() => createMailSender({})).toThrow(/RESEND_API_KEY is missing/);
  });
});

describe('ResendMailSender', () => {
  it('posts the email to Resend with the key and the sender', async () => {
    const calls: [string, RequestInit][] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ id: 'e1' }), { status: 200 });
    }) as unknown as typeof fetch;
    await new ResendMailSender('re_key', 'Binah Shelf <onboarding@resend.dev>', fake).send(message);
    const [url, init] = calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_key');
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Binah Shelf <onboarding@resend.dev>',
      to: ['aicha@example.com'],
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  });

  it('a refusal becomes a code constant, never the provider message', async () => {
    const refused = (async () =>
      new Response(JSON.stringify({ name: 'validation_error', message: 'aicha@example.com is not allowed' }), {
        status: 403,
      })) as unknown as typeof fetch;
    const error = await new ResendMailSender('k', 'f', refused).send(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailDeliveryError);
    expect(error).toMatchObject({ code: 'RESEND_VALIDATION_ERROR', status: 403 });
    expect(String((error as Error).message)).not.toContain('aicha');

    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(new ResendMailSender('k', 'f', down).send(message)).rejects.toMatchObject({ code: 'MAIL_UNREACHABLE' });
    const odd = (async () => new Response('<html>', { status: 502 })) as unknown as typeof fetch;
    await expect(new ResendMailSender('k', 'f', odd).send(message)).rejects.toMatchObject({ code: 'RESEND_ERROR' });
  });
});

describe('composeMail', () => {
  it('plain text and HTML: the brand, one line, one button; the HTML escapes its values', () => {
    expect(message.text).toBe(
      'Binah Shelf\n\nVous avez demandé à changer votre mot de passe Binah Shelf. Ce lien est valable 30 minutes. Si ce n’est pas vous, ignorez cet email.\n\nChoisir un mot de passe : http://localhost:3300/fr/reset-password?token=abc123\n',
    );
    expect(message.html).toContain('>Binah Shelf<');
    expect(message.html.match(/<a /g)).toHaveLength(1);
    const odd = composeMail('a@b.c', 'fr', { key: 'shopRefused', params: { shop: '<script>', note: '<b>' }, link: 'http://x/?a=1&b="2"' });
    expect(odd.html).toContain('&lt;script&gt;');
    expect(odd.html).toContain('« &lt;b&gt; »');
    expect(odd.html).not.toContain('<script>');
    expect(odd.html).toContain('href="http://x/?a=1&amp;b=&quot;2&quot;"');
  });
});
