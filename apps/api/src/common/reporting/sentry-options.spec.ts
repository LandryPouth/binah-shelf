import * as Sentry from '@sentry/node';
import { scrubBreadcrumb, scrubEvent } from './scrub.js';
import {
  SCRUB_STATIC_SPAN,
  SENTRY_DATA_COLLECTION,
  sentryNodeOptions,
} from './sentry-options.js';

describe('the API Sentry options (story 14-01)', () => {
  it('none without SENTRY_DSN: Sentry is never started', () => {
    expect(sentryNodeOptions({})).toBeNull();
    expect(sentryNodeOptions({ SENTRY_DSN: '' })).toBeNull();
  });

  it('none with a DSN outside production unless an environment is named (a DSN left in a local .env)', () => {
    const dsn = 'https://key@o0.ingest.sentry.io/0';
    expect(sentryNodeOptions({ SENTRY_DSN: dsn })).toBeNull();
    expect(sentryNodeOptions({ SENTRY_DSN: dsn, NODE_ENV: 'development' })).toBeNull();
    expect(sentryNodeOptions({ SENTRY_DSN: dsn, NODE_ENV: 'test' })).toBeNull();
    expect(sentryNodeOptions({ SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: 'staging' })?.environment).toBe('staging');
  });

  it('with a DSN: the SDK collects nothing about the person or the request, the scrubbers wired, tracing off', () => {
    const options = sentryNodeOptions({
      SENTRY_DSN: 'https://key@o0.ingest.sentry.io/0',
      NODE_ENV: 'production',
      RENDER_GIT_COMMIT: 'abc123',
    });
    expect(options).toMatchObject({
      environment: 'production',
      release: 'abc123',
      traceLifecycle: 'static',
      beforeSend: scrubEvent,
      beforeSendTransaction: scrubEvent,
      beforeSendSpan: SCRUB_STATIC_SPAN,
      beforeBreadcrumb: scrubBreadcrumb,
    });
    expect(options?.dataCollection).toEqual(SENTRY_DATA_COLLECTION);
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    });
    expect(options?.tracesSampler?.({ name: 'GET /v1/orders', inheritOrSampleWith: () => 0 } as never)).toBe(0);
  });

  it('SENTRY_ENVIRONMENT wins over NODE_ENV', () => {
    expect(
      sentryNodeOptions({ SENTRY_DSN: 'https://k@o0.ingest.sentry.io/0', SENTRY_ENVIRONMENT: 'preview', NODE_ENV: 'production' })
        ?.environment,
    ).toBe('preview');
  });

  it('with tracing on, a real client sends spans only through the scrubber, and warns about nothing', async () => {
    // Review round 2: Sentry 11 streams spans by default and a streamed span skips
    // `beforeSendTransaction`. A real client with a fake transport proves what leaves.
    vi.stubEnv('SENTRY_TRACES_SAMPLE_RATE', '1');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bodies: string[] = [];
    const options = sentryNodeOptions({
      SENTRY_DSN: 'https://key@o0.ingest.sentry.io/0',
      NODE_ENV: 'production',
    });
    if (!options) throw new Error('options expected with a DSN in production');
    const client = new Sentry.NodeClient({
      ...options,
      debug: false,
      integrations: [],
      stackParser: Sentry.defaultStackParser,
      transport: (transportOptions) =>
        Sentry.createTransport(transportOptions, (request) => {
          bodies.push(
            typeof request.body === 'string'
              ? request.body
              : new TextDecoder().decode(request.body),
          );
          return Promise.resolve({ statusCode: 200 });
        }),
    });
    const previous = Sentry.getCurrentScope().getClient();
    try {
      Sentry.setCurrentClient(client);
      client.init();
      // Review round 3: a selector in a span attribute (the web vitals' form) loses its attributes.
      Sentry.startSpan(
        {
          name: 'GET /v1/orders?reader=aicha@example.cm',
          op: 'http.server',
          attributes: { 'lcp.element': 'body > main > img.cover[alt="Photo de Aicha Ndongo"]' },
        },
        () => {
        Sentry.startSpan(
          {
            name: 'main > button.x[aria-label="Rappel de Aicha Ndongo fait"]',
            op: 'ui.interaction.click',
            attributes: {
              'user.email': 'aicha@example.cm',
              note: 'rappeler aicha@example.cm',
              'url.full': 'https://binah.test/orders?q=Aicha+Ndongo',
            },
          },
          () => undefined,
        );
        },
      );
      await client.flush(2000);
    } finally {
      await client.close(0);
      Sentry.setCurrentClient(previous as Sentry.NodeClient);
      vi.unstubAllEnvs();
    }
    const sent = bodies.join('\n');
    expect(sent).toContain('ui.interaction.click');
    expect(sent).toContain('img.cover');
    expect(sent).not.toContain('Aicha');
    expect(sent).not.toContain('aicha@example.cm');
    expect(sent).not.toContain('aicha%40example.cm');
    const lifecycleWarnings = warn.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && /traceLifecycle|beforeSendSpan/.test(arg)),
    );
    expect(lifecycleWarnings).toEqual([]);
    warn.mockRestore();
  });
});
