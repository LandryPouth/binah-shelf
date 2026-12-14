import { DEV_PHONE_NUMBER_ID, whatsAppWebhookConfig } from './config.js';

const CLOUD = {
  WHATSAPP_ACCESS_TOKEN: 'test-only-token',
  WHATSAPP_PHONE_NUMBER_ID: '1234567890',
  WHATSAPP_TEMPLATE_NAME: 'binah_code',
};
const HOOK = { WHATSAPP_APP_SECRET: 'test-only-app-secret', WHATSAPP_VERIFY_TOKEN: 'test-only-verify-token' };

function startupError(env: NodeJS.ProcessEnv): Error | undefined {
  try {
    whatsAppWebhookConfig(env);
  } catch (error) {
    return error as Error;
  }
}

describe('whatsAppWebhookConfig', () => {
  it('Cloud API sender with both variables: on, for its phone number id', () => {
    expect(whatsAppWebhookConfig({ NODE_ENV: 'production', ...CLOUD, ...HOOK })).toEqual({
      appSecret: HOOK.WHATSAPP_APP_SECRET,
      verifyToken: HOOK.WHATSAPP_VERIFY_TOKEN,
      phoneNumberId: '1234567890',
    });
  });

  it('production with the Cloud API sender and no app secret refuses to start, naming the variable, never a value', () => {
    for (const env of [
      { NODE_ENV: 'production', ...CLOUD, WHATSAPP_VERIFY_TOKEN: HOOK.WHATSAPP_VERIFY_TOKEN },
      { ...CLOUD, WHATSAPP_VERIFY_TOKEN: HOOK.WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET: '  ' }, // no NODE_ENV counts as production
    ]) {
      const error = startupError(env);
      expect(error?.message).toMatch(/^WHATSAPP_APP_SECRET missing/);
      expect(error?.message).not.toContain('test-only');
    }
    expect(startupError({ NODE_ENV: 'production', ...CLOUD })?.message).toMatch(/WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN missing/);
    expect(startupError({ NODE_ENV: 'production', ...CLOUD, WHATSAPP_APP_SECRET: 'x' })?.message).toMatch(/^WHATSAPP_VERIFY_TOKEN missing/);
  });

  it('development with the Cloud API sender and no webhook variables: off, not a refusal', () => {
    expect(whatsAppWebhookConfig({ NODE_ENV: 'development', ...CLOUD })).toBeNull();
  });

  it('no Cloud API sender: off without an app secret (404), on with one in development and tests only', () => {
    expect(whatsAppWebhookConfig({ NODE_ENV: 'test' })).toBeNull();
    expect(whatsAppWebhookConfig({ NODE_ENV: 'development', WHATSAPP_VERIFY_TOKEN: 'x' })).toBeNull();
    expect(whatsAppWebhookConfig({ NODE_ENV: 'development', WHATSAPP_APP_SECRET: HOOK.WHATSAPP_APP_SECRET })).toEqual({
      appSecret: HOOK.WHATSAPP_APP_SECRET,
      verifyToken: null,
      phoneNumberId: DEV_PHONE_NUMBER_ID,
    });
    expect(whatsAppWebhookConfig({ NODE_ENV: 'production', ...HOOK })).toBeNull();
  });

  it('the OpenAPI export (NODE_ENV forced to development, no .env) builds without any WhatsApp variable', () => {
    expect(startupError({ NODE_ENV: 'development' })).toBeUndefined();
  });
});
