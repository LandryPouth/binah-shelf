/** The sign-in services Binah Shelf offers (story 02-05). */
export const SOCIAL_PROVIDERS = ['google', 'facebook'] as const;
export type SocialProviderName = (typeof SOCIAL_PROVIDERS)[number];

export interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

/** Only the configured services: no keys, no button and a 404 on its routes. */
export type SocialConfig = Partial<Record<SocialProviderName, ProviderCredentials>>;

const KEYS: Record<SocialProviderName, [id: string, secret: string]> = {
  google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  facebook: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
};

export const isSocialProvider = (value: unknown): value is SocialProviderName =>
  (SOCIAL_PROVIDERS as readonly unknown[]).includes(value);

/** Read once at startup. One key of a pair without the other is a mistake: refused. */
export function readSocialConfig(env: NodeJS.ProcessEnv = process.env): SocialConfig {
  const config: SocialConfig = {};
  for (const provider of SOCIAL_PROVIDERS) {
    const [idKey, secretKey] = KEYS[provider];
    const clientId = env[idKey]?.trim() ?? '';
    const clientSecret = env[secretKey]?.trim() ?? '';
    if (!clientId && !clientSecret) continue;
    if (!clientId || !clientSecret)
      throw new Error(`${clientId ? secretKey : idKey} is missing: set both ${idKey} and ${secretKey} in apps/api/.env, or neither`);
    config[provider] = { clientId, clientSecret };
  }
  return config;
}
