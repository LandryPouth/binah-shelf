import { scrubBreadcrumb, scrubEvent } from './scrub.js';
import { SENTRY_DATA_COLLECTION, sentryNodeOptions } from './sentry-options.js';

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
      beforeSend: scrubEvent,
      beforeSendTransaction: scrubEvent,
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
});
