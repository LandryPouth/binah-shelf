import type { Breadcrumb, ErrorEvent } from '@sentry/node';
import {
  scrubBreadcrumb as apiScrubBreadcrumb,
  scrubEvent as apiScrubEvent,
  scrubReportText,
  scrubSpan as apiScrubSpan,
} from './scrub.js';

// A variable specifier: the API's build never compiles packages/shared. The web's scrubber lives
// there; both run the same cases below, so the API and the web remove the same values.
const specifier = '@binah/shared';
type LooseCase =
  | 'doubleSpacedPhone'
  | 'underscoredPhone'
  | 'encodedEmail'
  | 'fullWidthPhone'
  | 'bearer'
  | 'jwt'
  | 'fragmentToken'
  | 'shortIpv4'
  | 'ipv6'
  | 'keyValuePassword'
  | 'jsonPassword'
  | 'basicAuth'
  | 'providerKey'
  | 'tokenScheme'
  | 'apiKeyScheme'
  | 'quotedPassword'
  | 'suffixedSecret'
  | 'passwordHash'
  | 'tokenValue'
  | 'cookieLine'
  | 'session';
type SpanCase = { op: string; description: string; data: Record<string, string> };
const shared = (await import(specifier)) as {
  ERROR_SCRUB_CASES: Record<'email' | 'phone' | 'nationalPhone' | 'cookie' | 'token' | 'authBody' | 'clickedName', string> & {
    clickBreadcrumb: { category: string; message: string };
    bracketedClickBreadcrumb: { category: string; message: string };
    consoleBreadcrumb: Breadcrumb;
    interactionSpan: { op: string; description: string; data: Record<string, string>; span_id: string; trace_id: string };
    looseText: Record<LooseCase, string>;
    inpSpan: SpanCase;
    pageloadSpan: SpanCase;
    pageFrameException: NonNullable<ErrorEvent['exception']>;
    pageTransaction: string;
    stringThrowEvent: ErrorEvent;
    looseData: Record<string, string>;
    transactionTag: string;
  };
  LOOSE_TEXT_SECRETS: Record<LooseCase, string>;
  scrubErrorEvent: (event: ErrorEvent) => ErrorEvent;
  scrubErrorBreadcrumb: (breadcrumb: Breadcrumb) => Breadcrumb;
  scrubErrorSpan: <T extends object>(span: T) => T;
  scrubErrorText: (text: string) => string;
};
const SCRUB_CASES = shared.ERROR_SCRUB_CASES;

const SCRUBBERS = [
  { side: 'api', scrubEvent: apiScrubEvent, scrubBreadcrumb: apiScrubBreadcrumb, scrubSpan: apiScrubSpan },
  {
    side: 'web (packages/shared)',
    scrubEvent: shared.scrubErrorEvent,
    scrubBreadcrumb: shared.scrubErrorBreadcrumb,
    scrubSpan: shared.scrubErrorSpan,
  },
];

const event = (overrides: Partial<ErrorEvent> = {}): ErrorEvent =>
  ({ ...overrides }) as ErrorEvent;

/** Every value of the event, as one string: a scrubbed value must not appear anywhere. */
const everything = (value: unknown): string => JSON.stringify(value);

describe.each(SCRUBBERS)('$side scrubber', ({ scrubEvent, scrubBreadcrumb, scrubSpan }) => {
describe('scrubEvent', () => {
  it('removes the personal values of the shared cases from every part of an event', () => {
    const scrubbed = scrubEvent(
      event({
        // Our reporter's event: its message and exception text go through the patterns.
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
        tags: { source: 'http', requestId: 'req-1', state: 'csrf-state' },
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
        tags: { source: 'http' },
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
describe('the forms a first review found passing', () => {
  it('a click on a button labelled with a name keeps the element, never its attributes', () => {
    const scrubbed = scrubBreadcrumb({ ...SCRUB_CASES.clickBreadcrumb });
    expect(scrubbed?.message).not.toContain(SCRUB_CASES.clickedName);
    expect(scrubbed?.message).toBe('button.inline-flex.h-11.rounded-button');
  });

  it.each(Object.keys(shared.LOOSE_TEXT_SECRETS) as LooseCase[])('free text: %s is scrubbed', (name) => {
    // Our reporter's event (`source` tag): its message is kept, through the text patterns.
    const scrubbed = scrubEvent(
      event({ tags: { source: 'http' }, message: `failed for ${SCRUB_CASES.looseText[name]}` }),
    );
    expect(scrubbed.message).not.toContain(shared.LOOSE_TEXT_SECRETS[name]);
  });

  it("an exception the SDK captured by itself loses its message; our reporter's keeps it", () => {
    const foreign = scrubEvent(
      event({ exception: { values: [{ type: 'PrismaClientValidationError', value: 'Argument name: "Aicha Ndongo"' }] } }),
    );
    expect(everything(foreign)).not.toContain('Aicha');
    expect(foreign.exception?.values?.[0]?.type).toBe('PrismaClientValidationError');
    const ours = scrubEvent(
      event({ tags: { source: 'http' }, exception: { values: [{ type: 'NotFoundException', value: 'Book not found' }] } }),
    );
    expect(ours.exception?.values?.[0]?.value).toBe('Book not found');
  });

  it('tags, contexts and extra are allowlists; compound key names are secrets', () => {
    const scrubbed = scrubEvent(
      event({
        tags: { source: 'cron', job: '7', shopOwner: 'Aicha Ndongo' },
        contexts: { runtime: { name: 'node', version: 'v24' }, customer: { name: 'Aicha Ndongo' } },
        extra: { anything: 'Aicha Ndongo' },
        request: {
          url: 'https://api.binah.test/v1/x',
          headers: {
            referer: 'https://binah.test/search?q=Aicha+Ndongo',
            'x-api-key': 'k-secret',
            'x-hub-signature-256': 'sha256=sig-secret',
            'x-vercel-ip-latitude': '3.86',
          },
        },
        breadcrumbs: [{ category: 'console', data: { phoneNumber: '699', userEmail: 'u', session: 's-secret', jwt: 'j-secret' } }],
      }),
    );
    const text = everything(scrubbed);
    for (const value of ['Aicha', 'k-secret', 'sig-secret', '3.86', 's-secret', 'j-secret']) expect(text).not.toContain(value);
    expect(scrubbed.tags).toMatchObject({ source: 'cron', job: '7' });
    expect(scrubbed.contexts?.runtime).toEqual({ name: 'node', version: 'v24' });
    expect(scrubbed.request?.headers?.referer).toBe('https://binah.test/search');
  });
});

describe('the forms a second review found passing', () => {
  it('a label holding `]` or ` > ` leaves no tail behind', () => {
    const scrubbed = scrubBreadcrumb({ ...SCRUB_CASES.bracketedClickBreadcrumb });
    expect(scrubbed?.message).not.toContain('Aicha');
    expect(scrubbed?.message).not.toContain('Ndongo');
    expect(scrubbed?.message).toBe('main > button.x > ?');
  });

  it('a console breadcrumb keeps its level, never the logged message or arguments', () => {
    const scrubbed = scrubBreadcrumb({ ...SCRUB_CASES.consoleBreadcrumb });
    expect(everything(scrubbed)).not.toContain('Aicha');
    expect(scrubbed).toMatchObject({ category: 'console', level: 'error' });
    expect(scrubbed).not.toHaveProperty('message');
    expect(scrubbed).not.toHaveProperty('data');
  });

  it("breadcrumbs already on the event (scope.addBreadcrumb) are scrubbed like the others", () => {
    const scrubbed = scrubEvent(
      event({
        breadcrumbs: [
          { ...SCRUB_CASES.consoleBreadcrumb },
          { ...SCRUB_CASES.clickBreadcrumb },
          { category: 'fetch', data: { url: 'https://api.binah.test/v1/x?q=Aicha+Ndongo', body: 'Aicha' } },
        ],
      }),
    );
    expect(everything(scrubbed)).not.toContain('Aicha');
  });

  it('an interaction span loses its element attributes, queries and contact details; its ids stay', () => {
    const scrubbed = scrubSpan({ ...SCRUB_CASES.interactionSpan, data: { ...SCRUB_CASES.interactionSpan.data } });
    const text = everything(scrubbed);
    expect(text).not.toContain('Aicha');
    expect(text).not.toContain('aicha@example.cm');
    expect(scrubbed.description).toBe('body > main > button.x');
    expect(scrubbed.data).not.toHaveProperty('http.query');
    expect(scrubbed.data).not.toHaveProperty('http.fragment');
    expect(scrubbed.data['url.full']).toBe('https://binah.test/orders');
    expect(scrubbed.span_id).toBe(SCRUB_CASES.interactionSpan.span_id);
    expect(scrubbed.trace_id).toBe(SCRUB_CASES.interactionSpan.trace_id);
  });

  it('a server span name keeps its path, never its query', () => {
    const scrubbed = scrubSpan({ op: 'http.server', description: 'GET /v1/orders?reader=aicha@example.cm' });
    expect(scrubbed.description).toBe('GET /v1/orders');
  });

  it('client-address headers are dropped', () => {
    const scrubbed = scrubEvent(
      event({
        request: {
          url: 'https://api.binah.test/v1/x',
          headers: {
            forwarded: 'for=41.202.219.75;proto=https',
            'x-client-ip': '41.202.219.75',
            'x-cluster-client-ip': '41.202.219.75',
            'fastly-client-ip': '41.202.219.75',
            'user-agent': 'kept',
          },
        },
      }),
    );
    expect(everything(scrubbed)).not.toContain('41.202.219.75');
    expect(scrubbed.request?.headers).toEqual({ 'user-agent': 'kept' });
  });

  describe('the forms a third review found passing', () => {
    it('an INP span keeps its target element, never the element attributes', () => {
      const scrubbed = scrubSpan({ ...SCRUB_CASES.inpSpan, data: { ...SCRUB_CASES.inpSpan.data } });
      expect(everything(scrubbed)).not.toContain('Aicha');
      expect(scrubbed.data['browser.web_vital.inp.target']).toBe('body > main > button.x');
    });

    it('a pageload span keeps its LCP element and layout-shift sources, never their attributes', () => {
      const scrubbed = scrubSpan({ ...SCRUB_CASES.pageloadSpan, data: { ...SCRUB_CASES.pageloadSpan.data } });
      expect(everything(scrubbed)).not.toContain('Aicha');
      expect(scrubbed.data['lcp.element']).toBe('body > main > img.cover');
      expect(scrubbed.data['cls.source.1']).toBe('div.row');
    });

    it("a transaction's root span (contexts.trace.data) loses the same attributes", () => {
      const scrubbed = scrubEvent(
        event({
          contexts: {
            trace: {
              op: 'pageload',
              span_id: '0123456789abcdef',
              trace_id: '0123456789abcdef0123456789abcdef',
              data: { ...SCRUB_CASES.pageloadSpan.data },
            },
          },
        }),
      );
      expect(everything(scrubbed)).not.toContain('Aicha');
      expect(scrubbed.contexts?.trace?.data?.['lcp.element']).toBe('body > main > img.cover');
    });

    it('a selector-shaped value under any key loses its attributes, in a breadcrumb too', () => {
      const crumb = scrubBreadcrumb({
        category: 'ui.click',
        data: { target: 'section > a.link[title="Librairie de Aicha Ndongo"]' },
      });
      expect(everything(crumb)).not.toContain('Aicha');
      expect(crumb.data?.target).toBe('section > a.link');
    });

    it("a frame built from the page's address, and the transaction name, lose their query", () => {
      const scrubbed = scrubEvent(
        event({
          exception: structuredClone(SCRUB_CASES.pageFrameException),
          transaction: SCRUB_CASES.pageTransaction,
        }),
      );
      expect(everything(scrubbed)).not.toContain('Aicha');
      const frame = scrubbed.exception?.values?.[0]?.stacktrace?.frames?.[0];
      expect(frame?.filename).toBe('https://binah.test/fr/search');
      expect(frame?.abs_path).toBe('https://binah.test/fr/search');
      expect(scrubbed.transaction).toBe('/fr/search');
    });
  });

  describe('the forms a fourth review found passing', () => {
    it("a string thrown and caught by the SDK leaves without its text, in message, logentry and breadcrumb", () => {
      const scrubbed = scrubEvent(structuredClone(SCRUB_CASES.stringThrowEvent));
      expect(everything(scrubbed)).not.toContain('Aicha');
      expect(everything(scrubbed)).not.toContain('Bastos');
      expect(scrubbed.message).toBe('[redacted]');
      expect(scrubbed.logentry).toEqual({ message: '[redacted]' });
      expect(scrubbed.exception?.values?.[0]?.type).toBe('Error');
      expect(scrubbed.breadcrumbs?.[0]).toEqual({ category: 'sentry.event', level: 'error' });
    });

    it("our reporter's message stays, through the text patterns", () => {
      const scrubbed = scrubEvent(event({ tags: { source: 'cron' }, message: `job failed for ${SCRUB_CASES.email}` }));
      expect(scrubbed.message).toBe('job failed for [email]');
    });

    it('an unquoted selector and a relative URL with a query lose their names, in span and breadcrumb data', () => {
      const span = scrubSpan({ op: 'ui.interaction.click', description: 'x', data: { ...SCRUB_CASES.looseData } });
      const crumb = scrubBreadcrumb({ category: 'fetch', data: { ...SCRUB_CASES.looseData } });
      for (const scrubbed of [span.data, crumb.data]) {
        expect(everything(scrubbed)).not.toContain('Aicha');
        expect(scrubbed?.['browser.target']).toBe('div.row');
        expect(scrubbed?.['http.target']).toBe('v1/search');
      }
    });

    it('the allowlisted transaction tag loses its query', () => {
      const scrubbed = scrubEvent(event({ tags: { transaction: SCRUB_CASES.transactionTag } }));
      expect(scrubbed.tags?.transaction).toBe('/fr/search');
    });

    it('a span the scrubber cannot read leaves redacted, never as it came', () => {
      const data = {};
      Object.defineProperty(data, 'note', {
        enumerable: true,
        get() {
          throw new Error('unreadable');
        },
      });
      const scrubbed = scrubSpan({
        op: 'ui.interaction.click',
        description: 'button.x[aria-label="Rappel de Aicha Ndongo fait"]',
        span_id: '0123456789abcdef',
        trace_id: '0123456789abcdef0123456789abcdef',
        data,
      });
      expect(scrubbed).toEqual({
        description: '[redacted]',
        data: {},
        op: 'ui.interaction.click',
        span_id: '0123456789abcdef',
        trace_id: '0123456789abcdef0123456789abcdef',
      });
    });
  });
});
});

describe('both scrubbers give the same text, not only the same removals', () => {
  const corpus = [
    ...Object.values(shared.ERROR_SCRUB_CASES).filter((value): value is string => typeof value === 'string'),
    ...Object.values(shared.ERROR_SCRUB_CASES.looseText),
    'book 9782070368228 order 3f2a1c9e-8a7b-4c6d-9e0f-1a2b3c4d5e6f',
    'postgres://user:pw@db.internal:5432/binah',
    '/login?next=%2Freset%3Fcode%3Dabc&state=xyz',
    'call +237 699 12 34 56 or aicha@example.cm',
    'TypeError at handler (/app/dist/main.js:12:5)',
  ];
  it.each(corpus)('%s', (text) => {
    expect(scrubReportText(text)).toBe(shared.scrubErrorText(text));
  });
});
