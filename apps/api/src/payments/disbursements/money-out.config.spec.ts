import type { Provider } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { productionProblems } from '../../common/config/env.js';
import { PaymentsModule } from '../payments.module.js';
import { PAYMENT_PROVIDER } from '../provider/payment-provider.js';
import { MONEY_OUT_CONFIG, moneyOutConfig } from './money-out.config.js';
import { PaymentProviderModule } from '../provider/payment-provider.module.js';
import { DisbursementDoorsModule } from './disbursement-doors.module.js';

/**
 * Story 08-14, criterion 17: money leaves only where it is said to. Unset, `MONEY_OUT` is on in
 * development and tests with the simulated provider only; production never sends on its own.
 */
describe('MONEY_OUT and MONEY_OUT_DAILY_MAX_XAF', () => {
  const enabled = (env: NodeJS.ProcessEnv, provider: 'simulated' | 'mmgate' = 'simulated') => moneyOutConfig(provider, env).enabled;

  it('unset or blank: on in development and tests with the simulated provider, off in every other case', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(enabled({ NODE_ENV })).toBe(true);
      expect(enabled({ NODE_ENV, MONEY_OUT: '  ' })).toBe(true);
      expect(enabled({ NODE_ENV }, 'mmgate')).toBe(false);
    }
    for (const env of [{}, { NODE_ENV: 'production' }, { NODE_ENV: 'staging' }]) for (const provider of ['simulated', 'mmgate'] as const) expect(enabled(env, provider)).toBe(false);
  });

  it('said: on or off, wherever', () => {
    for (const NODE_ENV of ['production', 'development']) {
      expect(enabled({ NODE_ENV, MONEY_OUT: 'on' }, 'mmgate')).toBe(true);
      expect(enabled({ NODE_ENV, MONEY_OUT: 'off' })).toBe(false);
    }
  });

  it('anything else is refused, naming the variable', () => {
    for (const MONEY_OUT of ['yes', 'ON', 'true', '1']) expect(() => enabled({ NODE_ENV: 'test', MONEY_OUT })).toThrow(/^MONEY_OUT must be on or off$/);
  });

  it('1 000 000 F a day unless another whole number', () => {
    const daily = (value?: string) => moneyOutConfig('simulated', { NODE_ENV: 'test', ...(value === undefined ? {} : { MONEY_OUT_DAILY_MAX_XAF: value }) }).dailyMaxXaf;
    expect(daily()).toBe(1_000_000);
    expect(daily('')).toBe(1_000_000);
    expect(daily('40000')).toBe(40_000);
    expect(daily('1')).toBe(1);
    for (const value of ['1.5', '-1', '1e6', 'a lot', '1 000']) expect(() => daily(value)).toThrow(/^MONEY_OUT_DAILY_MAX_XAF must be a whole number/);
  });

  it('0 is refused: it would hold every row, and the pause is MONEY_OUT=off (review round 4, P3-6)', () => {
    for (const MONEY_OUT of ['on', 'off'])
      for (const value of ['0', '000']) expect(() => moneyOutConfig('simulated', { NODE_ENV: 'test', MONEY_OUT, MONEY_OUT_DAILY_MAX_XAF: value })).toThrow(/^MONEY_OUT_DAILY_MAX_XAF must be above 0: MONEY_OUT=off is the pause$/);
  });

  it('never above the 1 000 000 F written in the code: one zero too many is refused', () => {
    const daily = (value: string) => () => moneyOutConfig('simulated', { NODE_ENV: 'test', MONEY_OUT_DAILY_MAX_XAF: value });
    expect(daily('1000000')().dailyMaxXaf).toBe(1_000_000);
    for (const value of ['1000001', '10000000', '999999999999']) expect(daily(value), value).toThrow(/^MONEY_OUT_DAILY_MAX_XAF must be at most 1000000$/);
  });

  it('a production start with MONEY_OUT=on needs SENTRY_DSN: nobody would be told', () => {
    const named = (env: NodeJS.ProcessEnv) => productionProblems({ NODE_ENV: 'production', ...env }, []);
    expect(named({ MONEY_OUT: 'on' })).toEqual(['SENTRY_DSN is missing (MONEY_OUT is on)']);
    expect(named({ MONEY_OUT: 'on', SENTRY_DSN: 'https://key@example.test/1' })).toEqual([]);
    expect(named({ MONEY_OUT: 'off' })).toEqual([]);
    expect(named({})).toEqual([]);
  });

  it('is read when the API starts: a wrong value stops it, naming the variable', async () => {
    const saved = { MONEY_OUT: process.env.MONEY_OUT, PAYMENT_PROVIDER: process.env.PAYMENT_PROVIDER };
    // The provider has its own module (08-09), the switch the doors' one (08-19); the payments import it.
    expect(Reflect.getMetadata('imports', PaymentsModule)).toContain(DisbursementDoorsModule);
    const providers = [PaymentProviderModule, DisbursementDoorsModule]
      .flatMap((module) => Reflect.getMetadata('providers', module) as Provider[])
      .filter((p) => typeof p === 'object' && (p.provide === PAYMENT_PROVIDER || p.provide === MONEY_OUT_CONFIG));
    expect(providers).toHaveLength(2);
    try {
      process.env.MONEY_OUT = 'yes';
      process.env.PAYMENT_PROVIDER = 'simulated';
      await expect(Test.createTestingModule({ providers }).compile()).rejects.toThrow(/MONEY_OUT/);
      delete process.env.MONEY_OUT;
      expect((await Test.createTestingModule({ providers }).compile()).get(MONEY_OUT_CONFIG)).toEqual({ enabled: true, dailyMaxXaf: 1_000_000 });
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});
