import type { Breadcrumb, ErrorEvent } from '@sentry/node';
import { scrubBreadcrumb as apiScrubBreadcrumb, scrubEvent as apiScrubEvent } from './scrub.js';

// A variable specifier: the API's build never compiles packages/shared. The web's scrubber lives
// there; both run the same cases below, so the API and the web remove the same values.
const specifier = '@binah/shared';
const shared = (await import(specifier)) as {
  ERROR_SCRUB_CASES: Record<'email' | 'phone' | 'nationalPhone' | 'cookie' | 'token' | 'authBody', string>;
  scrubErrorEvent: (event: ErrorEvent) => ErrorEvent;
  scrubErrorBreadcrumb: (breadcrumb: Breadcrumb) => Breadcrumb;
};
const SCRUB_CASES = shared.ERROR_SCRUB_CASES;

const SCRUBBERS = [
  { side: 'api', scrubEvent: apiScrubEvent, scrubBreadcrumb: apiScrubBreadcrumb },
  { side: 'web (packages/shared)', scrubEvent: shared.scrubErrorEvent, scrubBreadcrumb: shared.scrubErrorBreadcrumb },
];

const event = (overrides: Partial<ErrorEvent> = {}): ErrorEvent =>
  ({ ...overrides }) as ErrorEvent;

/** Every value of the event, as one string: a scrubbed value must not appear anywhere. */
const everything = (value: unknown): string => JSON.stringify(value);

describe.each(SCRUBBERS)('$side scrubber', ({ scrubEvent, scrubBreadcrumb }) => {
describe('scrubEvent', () => {
  it('removes the personal values of the shared cases from every part of an event', () => {
    const scrubbed = scrubEvent(
      event({
        message: `order for ${SCRUB_CASES.email} at ${SCRUB_CASES.phone} or ${SCRUB_CASES.nationalPhone}`,
        exception: {
          values: [
            {
              type: 'Error',
              value: `no user ${SCRUB_CASES.email}, phone ${SCRUB_CASES.phone}`,
            },
          ],
        },
        request: {
          url: `https://api.binah.test/v1/orders?token=${SCRUB_CASES.token}`,
          query_string: `token=${SCRUB_CASES.token}`,
          headers: {
            Cookie: SCRUB_CASES.cookie,
            authorization: 'Bearer secret-jwt',
            'x-binah-edge': 'edge-proof-secret',
            'x-binah-client-ip': '41.202.219.70',
            'x-forwarded-for': '41.202.219.70',
            'user-agent': 'kept',
          },
          cookies: { access: 'secret-jwt' },
          data: { email: SCRUB_CASES.email, password: 'hunter22' },
        },
        user: { id: 'u-1', email: SCRUB_CASES.email, ip_address: '41.202.219.70' },
        extra: { note: `call ${SCRUB_CASES.phone}`, token: 'abc', nested: { password: 'p' } },
        tags: { requestId: 'req-1', state: 'csrf-state' },
        breadcrumbs: [{ category: 'console', message: `mail ${SCRUB_CASES.email}` }],
      }),
    );

    const text = everything(scrubbed);
    for (const secret of [
      SCRUB_CASES.email,
      SCRUB_CASES.phone,
      SCRUB_CASES.nationalPhone,
      SCRUB_CASES.token,
      'secret-jwt',
      'edge-proof-secret',
      '41.202.219.70',
      'hunter22',
      'csrf-state',
      'access=',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(scrubbed.request?.url).toBe('https://api.binah.test/v1/orders');
    expect(scrubbed.request?.headers?.['user-agent']).toBe('kept');
    expect(scrubbed.user).toEqual({ id: 'u-1' });
    // The request id joins the event to the logs: it stays.
    expect(scrubbed.tags?.requestId).toBe('req-1');
  });

  it('drops the body of a sign-in and of a webhook call', () => {
    for (const url of [
      'https://api.binah.test/v1/auth/login',
      'https://api.binah.test/webhooks/whatsapp',
    ]) {
      const scrubbed = scrubEvent(
        event({ request: { url, data: SCRUB_CASES.authBody } }),
      );
      expect(scrubbed.request?.data).toBeUndefined();
      expect(everything(scrubbed)).not.toContain('hunter22');
    }
  });

  it('drops every request body, not only the sign-in ones', () => {
    const scrubbed = scrubEvent(
      event({
        request: { url: 'https://api.binah.test/v1/cart', data: '{"note":"x"}' },
      }),
    );
    expect(scrubbed.request?.data).toBeUndefined();
  });

  it('keeps an ISBN and our ids, which are not phones', () => {
    const scrubbed = scrubEvent(
      event({
        message: 'book 9782070368228 order 3f2a1c9e-8a7b-4c6d-9e0f-1a2b3c4d5e6f',
      }),
    );
    expect(scrubbed.message).toContain('9782070368228');
    expect(scrubbed.message).toContain('3f2a1c9e-8a7b-4c6d-9e0f-1a2b3c4d5e6f');
  });

  it('does not throw on an empty event', () => {
    expect(() => scrubEvent(event())).not.toThrow();
  });
});

describe('scrubBreadcrumb', () => {
  it('drops request bodies and query strings of fetch and http breadcrumbs', () => {
    const scrubbed = scrubBreadcrumb({
      category: 'http',
      message: `POST /v1/auth/login for ${SCRUB_CASES.email}`,
      data: {
        url: `/v1/auth/reset?token=${SCRUB_CASES.token}`,
        body: SCRUB_CASES.authBody,
        request_body_size: 42,
      },
    });
    const text = everything(scrubbed);
    expect(text).not.toContain(SCRUB_CASES.token);
    expect(text).not.toContain(SCRUB_CASES.email);
    expect(text).not.toContain('hunter22');
    expect(scrubbed?.data?.url).toBe('/v1/auth/reset');
  });

  it('strips the query string of navigations', () => {
    const scrubbed = scrubBreadcrumb({
      category: 'navigation',
      data: { from: '/login?next=%2Faccount', to: `/reset?code=${SCRUB_CASES.token}` },
    } satisfies Breadcrumb);
    expect(scrubbed?.data).toEqual({ from: '/login', to: '/reset' });
  });
});
});
