import { randomBytes } from 'node:crypto';
import { handoverCodeSecret } from './handover.config.js';

describe('HANDOVER_CODE_SECRET (story 09-01)', () => {
  const strong = randomBytes(24).toString('hex');

  it('is read when set, in any environment', () => {
    expect(handoverCodeSecret({ NODE_ENV: 'production', HANDOVER_CODE_SECRET: ` ${strong} ` })).toBe(strong);
    expect(handoverCodeSecret({ NODE_ENV: 'development', HANDOVER_CODE_SECRET: strong })).toBe(strong);
  });

  it('without it in development and tests: one random key for the whole process', () => {
    const dev = handoverCodeSecret({ NODE_ENV: 'development' });
    expect(dev.length).toBeGreaterThanOrEqual(32);
    expect(handoverCodeSecret({ NODE_ENV: 'test', HANDOVER_CODE_SECRET: '  ' })).toBe(dev);
  });

  it('refuses to start in production without it, naming the variable', () => {
    expect(() => handoverCodeSecret({ NODE_ENV: 'production' })).toThrow(/HANDOVER_CODE_SECRET/);
    expect(() => handoverCodeSecret({})).toThrow(/HANDOVER_CODE_SECRET/);
  });

  it('refuses a short value, never repeating it', () => {
    const short = randomBytes(6).toString('hex');
    expect(() => handoverCodeSecret({ NODE_ENV: 'production', HANDOVER_CODE_SECRET: short })).toThrow(/at least 32/);
    expect(() => handoverCodeSecret({ NODE_ENV: 'production', HANDOVER_CODE_SECRET: short })).not.toThrow(new RegExp(short));
  });
});
