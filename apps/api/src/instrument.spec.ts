import * as Sentry from '@sentry/node';
import { afterEach, describe, expect, it, vi } from 'vitest';

// `instrument.ts` is the API's first import: it decides whether Sentry starts at all. `init` is
// spied (never run) so a positive case proves the test can see a start.
vi.mock('@sentry/node', async (original) => ({
  ...(await original<typeof import('@sentry/node')>()),
  init: vi.fn(),
}));

const DSN = 'https://key@o0.ingest.sentry.io/0';

async function loadInstrument(env: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.resetModules();
  await import('./instrument.js');
}

describe('instrument.ts (story 14-01)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(Sentry.init).mockClear();
  });

  it('starts nothing without SENTRY_DSN, even in production', async () => {
    await loadInstrument({ SENTRY_DSN: '', NODE_ENV: 'production' });
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('starts nothing with a DSN outside production and without a named environment', async () => {
    await loadInstrument({ SENTRY_DSN: DSN, NODE_ENV: 'development', SENTRY_ENVIRONMENT: '' });
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('starts with a DSN and a named environment, with the scrubbing options', async () => {
    await loadInstrument({ SENTRY_DSN: DSN, NODE_ENV: 'development', SENTRY_ENVIRONMENT: 'staging' });
    expect(Sentry.init).toHaveBeenCalledOnce();
    expect(vi.mocked(Sentry.init).mock.calls[0]?.[0]).toMatchObject({
      dsn: DSN,
      environment: 'staging',
      traceLifecycle: 'static',
    });
  });
});
