import { DevPhoneCodeSender } from './dev-phone-code-sender.js';
import { PhoneDeliveryError } from './phone-code-sender.js';
import { maskPhone } from './phone-mask.js';
import { createPhoneCodeSender } from './phone-messages.module.js';
import { WhatsAppCloudCodeSender } from './whatsapp-cloud-code-sender.js';

const META = {
  WHATSAPP_ACCESS_TOKEN: 'test-only-token',
  WHATSAPP_PHONE_NUMBER_ID: '1234567890',
  WHATSAPP_TEMPLATE_NAME: 'binah_code',
};

describe('maskPhone', () => {
  it('shows the country, the first digit and the last two, as on the boards', () => {
    expect(maskPhone('+237699124021')).toBe('+237 6•• •• •• 21');
    expect(maskPhone('+237222234567')).toBe('+237 2•• •• •• 67');
  });

  it('never echoes something that is not a Cameroon E.164', () => {
    expect(maskPhone('+33612345678')).toBe('•••');
    expect(maskPhone('')).toBe('•••');
  });
});

describe('DevPhoneCodeSender', () => {
  it('writes the masked number, the code and the fake message id beside the logger, never the full number', async () => {
    const lines: string[] = [];
    const sent = await new DevPhoneCodeSender({ NODE_ENV: 'development' }, (l) => lines.push(l)).sendCode(
      '+237699124021',
      '471905',
      'fr',
    );
    expect(lines[0]).toBe('[code] +237 6•• •• •• 21 → 471905\n');
    expect(lines.join('')).not.toContain('699124021');
    expect(sent.providerMessageId).toMatch(/^wamid\.dev-code-[0-9a-f-]{36}$/);
    // Then the fake message id, for the webhook's dev script (story 03-06).
    expect(lines[1]).toContain(`--wamid ${sent.providerMessageId}`);
    expect(lines).toHaveLength(2);
  });

  it('plays the refusals in development: …0000 has no WhatsApp, …9999 is a provider down', async () => {
    const sender = new DevPhoneCodeSender({ NODE_ENV: 'test' }, () => {});
    await expect(sender.sendCode('+237699990000', '111111', 'fr')).rejects.toMatchObject({ code: 'NOT_ON_WHATSAPP' });
    await expect(sender.sendCode('+237699999999', '111111', 'fr')).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });

  it('refuses production, and an unset NODE_ENV (which counts as production)', () => {
    expect(() => new DevPhoneCodeSender({ NODE_ENV: 'production' })).toThrow(/development only/);
    expect(() => new DevPhoneCodeSender({})).toThrow(/development only/);
  });
});

describe('createPhoneCodeSender', () => {
  it('Cloud API when the three variables are set; the dev sender without them in development and tests', () => {
    expect(createPhoneCodeSender({ NODE_ENV: 'production', ...META })).toBeInstanceOf(WhatsAppCloudCodeSender);
    expect(createPhoneCodeSender({ NODE_ENV: 'development', ...META })).toBeInstanceOf(WhatsAppCloudCodeSender);
    expect(createPhoneCodeSender({ NODE_ENV: 'development' })).toBeInstanceOf(DevPhoneCodeSender);
    expect(
      createPhoneCodeSender({ NODE_ENV: 'test', WHATSAPP_ACCESS_TOKEN: ' ', WHATSAPP_PHONE_NUMBER_ID: '', WHATSAPP_TEMPLATE_NAME: '' }),
    ).toBeInstanceOf(DevPhoneCodeSender);
  });

  it('production without them refuses to start, naming every missing variable', () => {
    for (const env of [{ NODE_ENV: 'production' }, {}]) {
      const error = (() => {
        try {
          createPhoneCodeSender(env);
        } catch (e) {
          return e as Error;
        }
      })();
      expect(error?.message).toMatch(/WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_NAME/);
    }
  });

  it('a half-configured Cloud API is refused everywhere, never silently the dev sender', () => {
    const { WHATSAPP_TEMPLATE_NAME: _omitted, ...partial } = META;
    expect(() => createPhoneCodeSender({ NODE_ENV: 'development', ...partial })).toThrow(/WHATSAPP_TEMPLATE_NAME/);
    expect(() => createPhoneCodeSender({ NODE_ENV: 'production', ...partial })).toThrow(/WHATSAPP_TEMPLATE_NAME/);
    // The message names the variables, never a value.
    expect(() => createPhoneCodeSender({ NODE_ENV: 'production', ...partial })).not.toThrow(/test-only-token/);
  });
});

describe('PhoneDeliveryError', () => {
  it('carries a constant code; its message holds neither number nor code', () => {
    const error = new PhoneDeliveryError('NOT_ON_WHATSAPP', 131026);
    expect(error.message).toBe('Phone code delivery failed: NOT_ON_WHATSAPP');
    expect(error).toMatchObject({ code: 'NOT_ON_WHATSAPP', providerCode: 131026 });
  });
});
