import { createHmac } from 'node:crypto';
import { readSocialConfig } from './social.config.js';
import { oauthProviders, SocialProviderError, type SocialFetch } from './social-providers.js';

const creds = { clientId: 'client-id', clientSecret: 'client-secret' };
const redirectUri = 'https://binah.example/api/v1/auth/social/google/callback';

/** Answers the token and profile endpoints; records each call. Never the network. */
function fakeFetch(profile: unknown, token: unknown = { access_token: 'provider-access' }) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const fetch: SocialFetch = (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const body = url.pathname.endsWith('/token') || url.pathname.endsWith('/oauth/access_token') ? token : profile;
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  };
  return { fetch, calls };
}

describe('readSocialConfig', () => {
  it('lists only the providers with both keys', () => {
    expect(readSocialConfig({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })).toEqual({
      google: { clientId: 'a', clientSecret: 'b' },
    });
    expect(readSocialConfig({})).toEqual({});
    expect(readSocialConfig({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' })).toEqual({});
  });

  it('refuses half a configuration, naming the missing key', () => {
    expect(() => readSocialConfig({ FACEBOOK_APP_ID: 'a' })).toThrow(/FACEBOOK_APP_SECRET/);
  });
});

describe('Google', () => {
  it('sends the reader to Google with state and an S256 PKCE challenge', () => {
    const google = oauthProviders({ google: creds }, fakeFetch({}).fetch).google!;
    const url = new URL(google.authorizationUrl({ state: 'st', codeChallenge: 'ch', redirectUri }));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'client-id',
      redirect_uri: redirectUri,
      response_type: 'code',
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    });
    expect(url.searchParams.get('scope')).toBe('openid email profile');
  });

  it('exchanges the code with the verifier and reads a verified email, lowercased', async () => {
    const { fetch, calls } = fakeFetch({ sub: '1234', email: 'Aicha@Example.com', email_verified: true, name: ' Aïcha ' });
    const google = oauthProviders({ google: creds }, fetch).google!;
    const profile = await google.profile({ code: 'the-code', codeVerifier: 'the-verifier', redirectUri });
    expect(profile).toEqual({
      providerUserId: '1234',
      email: 'aicha@example.com',
      emailVerified: true,
      // Verified, but Google is not the authority for example.com: no direct link.
      emailAuthoritative: false,
      name: 'Aïcha',
    });
    const form = new URLSearchParams(calls[0]!.init!.body as string);
    expect(form.get('code_verifier')).toBe('the-verifier');
    expect(form.get('client_secret')).toBe('client-secret');
    expect(calls[1]!.init!.headers).toMatchObject({ authorization: 'Bearer provider-access' });
  });

  it('an unverified email is reported as such', async () => {
    const google = oauthProviders({ google: creds }, fakeFetch({ sub: '1', email: 'a@example.com', email_verified: false }).fetch).google!;
    expect((await google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).emailVerified).toBe(false);
  });

  it.each([
    ['a verified Gmail address', { email: 'Aicha@Gmail.com', email_verified: true }, true],
    ['an unverified Gmail address', { email: 'aicha@gmail.com', email_verified: false }, false],
    ['a Workspace address of its hd', { email: 'a@ecole.cm', email_verified: true, hd: 'Ecole.cm' }, true],
    ['an hd naming another domain', { email: 'a@ecole.cm', email_verified: true, hd: 'autre.cm' }, false],
    ['a verified address elsewhere, no hd', { email: 'a@ecole.cm', email_verified: true }, false],
    ['a look-alike of Gmail', { email: 'a@gmail.com.evil.cm', email_verified: true }, false],
    ['a verified Googlemail address (the same Gmail accounts)', { email: 'a@GoogleMail.com', email_verified: true }, true],
    ['a quoted local part holding a Gmail domain', { email: '"a@gmail.com@b"@x.example', email_verified: true }, false],
  ])('Google is the authority for %s: %s', async (_label, body, authoritative) => {
    const google = oauthProviders({ google: creds }, fakeFetch({ sub: '1', ...body }).fetch).google!;
    expect((await google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).emailAuthoritative).toBe(authoritative);
  });

  it.each([
    ['no id', { email: 'a@example.com', email_verified: true }],
    ['an id that is not a string', { sub: 42 }],
    ['an absurdly long id', { sub: 'x'.repeat(300) }],
    ['not an object', 'hello'],
  ])('a profile with %s is a provider error', async (_label, body) => {
    const google = oauthProviders({ google: creds }, fakeFetch(body).fetch).google!;
    await expect(google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).rejects.toBeInstanceOf(SocialProviderError);
  });

  it('a malformed or non-ASCII email is dropped, never stored', async () => {
    for (const email of ['not-an-email', 'é@example.com', `${'a'.repeat(250)}@example.com`, 42]) {
      const google = oauthProviders({ google: creds }, fakeFetch({ sub: '1', email, email_verified: true }).fetch).google!;
      expect(await google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).toMatchObject({ email: null, emailVerified: false });
    }
  });

  it('a refused exchange is a provider error', async () => {
    const fetch: SocialFetch = () => Promise.resolve(new Response('{"error":"invalid_grant"}', { status: 400 }));
    const google = oauthProviders({ google: creds }, fetch).google!;
    await expect(google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).rejects.toBeInstanceOf(SocialProviderError);
  });

  it('a network failure is a provider error', async () => {
    const fetch: SocialFetch = () => Promise.reject(new TypeError('fetch failed'));
    const google = oauthProviders({ google: creds }, fetch).google!;
    await expect(google.profile({ code: 'c', codeVerifier: 'v', redirectUri })).rejects.toBeInstanceOf(SocialProviderError);
  });
});

describe('Facebook', () => {
  it('sends the reader to the Facebook dialog with state and PKCE', () => {
    const facebook = oauthProviders({ facebook: creds }, fakeFetch({}).fetch).facebook!;
    const url = new URL(facebook.authorizationUrl({ state: 'st', codeChallenge: 'ch', redirectUri }));
    expect(url.hostname).toBe('www.facebook.com');
    expect(url.pathname).toMatch(/^\/v\d+\.0\/dialog\/oauth$/);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ state: 'st', code_challenge: 'ch', code_challenge_method: 'S256' });
  });

  it('never calls a Facebook email verified, and proves the app on the profile call', async () => {
    const { fetch, calls } = fakeFetch({ id: '99', email: 'b@example.com', name: 'Bello' });
    const facebook = oauthProviders({ facebook: creds }, fetch).facebook!;
    const profile = await facebook.profile({ code: 'c', codeVerifier: 'v', redirectUri });
    expect(profile).toEqual({ providerUserId: '99', email: 'b@example.com', emailVerified: false, emailAuthoritative: false, name: 'Bello' });
    expect(calls[0]!.url.searchParams.get('code_verifier')).toBe('v');
    const proof = createHmac('sha256', 'client-secret').update('provider-access').digest('hex');
    expect(calls[1]!.url.searchParams.get('appsecret_proof')).toBe(proof);
    // The access token travels in a header, never in the address (logs, proxies).
    expect(calls[1]!.url.searchParams.has('access_token')).toBe(false);
  });

  it('a profile without email (a phone sign-up) has none', async () => {
    const facebook = oauthProviders({ facebook: creds }, fakeFetch({ id: '7', name: 'X' }).fetch).facebook!;
    expect((await facebook.profile({ code: 'c', codeVerifier: 'v', redirectUri })).email).toBeNull();
  });
});
