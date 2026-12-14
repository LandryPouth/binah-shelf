import 'reflect-metadata';
import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { Test } from '@nestjs/testing';
import { IdentityModule } from '../identity.module.js';
import { SECOND_FACTOR_KEY, secondFactorKeyProvider } from './second-factor.tokens.js';

describe('the API does not start in production without SECOND_FACTOR_KEY (story 10-07, AC8; review 6)', () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, SECOND_FACTOR_KEY: process.env.SECOND_FACTOR_KEY };
  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it('IdentityModule wires the key through the eager provider', () => {
    const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, IdentityModule) as unknown[];
    expect(providers).toContain(secondFactorKeyProvider);
  });

  it('compiling the provider in production without the key throws, so the module never starts', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SECOND_FACTOR_KEY;
    await expect(Test.createTestingModule({ providers: [secondFactorKeyProvider] }).compile()).rejects.toThrow(/SECOND_FACTOR_KEY/);
  });

  it('with a 32-byte key it compiles and provides that key', async () => {
    process.env.NODE_ENV = 'production';
    process.env.SECOND_FACTOR_KEY = Buffer.alloc(32, 9).toString('base64');
    const moduleRef = await Test.createTestingModule({ providers: [secondFactorKeyProvider] }).compile();
    expect(moduleRef.get<Buffer>(SECOND_FACTOR_KEY).equals(Buffer.alloc(32, 9))).toBe(true);
  });
});
