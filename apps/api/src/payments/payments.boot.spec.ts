import type { Provider } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EscrowRelease } from './escrow-release.service.js';
import { PaymentsModule } from './payments.module.js';
import { HOLDER_NAMES } from './provider/holder-names.js';
import { PaymentProviderModule } from './provider/payment-provider.module.js';
import { PAYMENT_PROVIDER } from './provider/payment-provider.js';

/** The environment's provider, declared in its own module since story 08-09, which the payments import. */
const paymentProvider = (Reflect.getMetadata('providers', PaymentProviderModule) as Provider[]).find((p) => typeof p === 'object' && p.provide === PAYMENT_PROVIDER)!;

/**
 * Story 08-01, criterion 7: the API refuses to START in production with the simulated provider or
 * without the token. The module's own provider is built as Nest builds it at start, so it fails
 * there, naming the variable; read later (on the first « Payer »), it would let the API start.
 */
describe('the payment provider is read when the API starts (story 08-01)', () => {
  const names = ['NODE_ENV', 'PAYMENT_PROVIDER', 'MMGATE_API_TOKEN', 'MMGATE_BASE_URL'] as const;
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));

  function env(values: Partial<Record<(typeof names)[number], string>>) {
    for (const name of names) {
      const value = values[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  afterEach(() => env(saved));

  const build = () => Test.createTestingModule({ providers: [paymentProvider] }).compile();

  it('the payments import the module that declares it', () => {
    expect(Reflect.getMetadata('imports', PaymentsModule)).toContain(PaymentProviderModule);
  });

  it('production with the simulated provider refuses to build, naming PAYMENT_PROVIDER', async () => {
    env({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'simulated', MMGATE_API_TOKEN: 'test-only-token' });
    await expect(build()).rejects.toThrow(/PAYMENT_PROVIDER/);
  });

  it('production without the token refuses to build, naming MMGATE_API_TOKEN', async () => {
    env({ NODE_ENV: 'production' });
    await expect(build()).rejects.toThrow(/MMGATE_API_TOKEN/);
  });

  it('production with a token builds MMGate; development, the simulated one', async () => {
    env({ NODE_ENV: 'production', MMGATE_API_TOKEN: 'test-only-token' });
    expect((await build()).get(PAYMENT_PROVIDER)).toMatchObject({ name: 'mmgate' });
    env({ NODE_ENV: 'development' });
    expect((await build()).get(PAYMENT_PROVIDER)).toMatchObject({ name: 'simulated' });
  });
});

/** Story 08-05, criterion 5: the holder check's provider is built at start too, after the payment one. */
describe('the holder check is read when the API starts (story 08-05)', () => {
  const names = ['NODE_ENV', 'PAYMENT_PROVIDER', 'MMGATE_API_TOKEN', 'MMGATE_V1_USER', 'MMGATE_V1_PASSWORD'] as const;
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const restore = (values: Partial<Record<(typeof names)[number], string>>) => {
    for (const name of names) {
      const value = values[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
  afterEach(() => restore(saved));

  const providers = [paymentProvider, ...(Reflect.getMetadata('providers', PaymentsModule) as Provider[]).filter((p) => typeof p === 'object' && p.provide === HOLDER_NAMES)];
  const build = () => Test.createTestingModule({ providers }).compile();

  it('production with mmgate and no v1 account refuses to build, naming both variables', async () => {
    restore({ NODE_ENV: 'production', MMGATE_API_TOKEN: 'test-only-token' });
    await expect(build()).rejects.toThrow(/MMGATE_V1_USER.*MMGATE_V1_PASSWORD/);
  });

  it('with the two, it builds', async () => {
    restore({ NODE_ENV: 'production', MMGATE_API_TOKEN: 'test-only-token', MMGATE_V1_USER: 'test-only-user', MMGATE_V1_PASSWORD: 'test-only-password' });
    expect((await build()).get(HOLDER_NAMES)).toBeDefined();
  });
});

/** Story 08-13: a release below 24 h would leave a dispute with no money, so the API does not start on it. */
describe('the release of the escrow reads its settings when the API starts (story 08-13)', () => {
  const saved = process.env.ESCROW_RELEASE_HOURS;
  afterEach(() => {
    if (saved === undefined) delete process.env.ESCROW_RELEASE_HOURS;
    else process.env.ESCROW_RELEASE_HOURS = saved;
  });
  const job = (Reflect.getMetadata('providers', PaymentsModule) as Provider[]).find((p) => p === EscrowRelease);
  const build = () =>
    Test.createTestingModule({ providers: [job!] })
      .useMocker(() => ({}))
      .compile();

  it('ESCROW_RELEASE_HOURS=23 refuses to build, naming it; 24 builds', async () => {
    process.env.ESCROW_RELEASE_HOURS = '23';
    await expect(build()).rejects.toThrow(/ESCROW_RELEASE_HOURS/);
    process.env.ESCROW_RELEASE_HOURS = '24';
    expect((await build()).get(EscrowRelease)).toBeInstanceOf(EscrowRelease);
  });
});
