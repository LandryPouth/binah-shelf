import { describe, expect, it, vi } from 'vitest';
import { forgotPasswordSchema, loginSchema, signupSchema } from './accounts.ts';

describe('account rules', () => {
  it('trims and lower-cases the email', () => {
    expect(loginSchema.parse({ email: '  Aicha@Example.COM ', password: 'x' }).email).toBe('aicha@example.com');
  });

  it('wants a password of 8 to 128 characters at sign-up, and a name of 1 to 80', () => {
    const base = { name: 'Aïcha', email: 'a@example.com', password: 'lecture8' };
    expect(signupSchema.safeParse(base).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, password: '7lettre' }).error?.issues[0]?.path).toEqual(['password']);
    expect(signupSchema.safeParse({ ...base, password: 'x'.repeat(129) }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, name: '   ' }).error?.issues[0]?.path).toEqual(['name']);
    expect(signupSchema.safeParse({ ...base, name: 'é'.repeat(81) }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, email: 'pas-un-email' }).error?.issues[0]?.path).toEqual(['email']);
  });

  it('« mot de passe oublié » wants a valid address, normalised like sign-in', () => {
    expect(forgotPasswordSchema.parse({ email: ' A@Example.com ' }).email).toBe('a@example.com');
    expect(forgotPasswordSchema.safeParse({ email: 'pas-un-email' }).success).toBe(false);
  });
});

describe('under a strict Content-Security-Policy (story 13-02)', () => {
  it('checks a form without ever compiling code (no `new Function`, which the policy refuses)', async () => {
    const real = globalThis.Function;
    let compiled = 0;
    vi.resetModules();
    globalThis.Function = new Proxy(real, {
      construct: (target, args) => (compiled++, Reflect.construct(target, args) as object),
      apply: (target, self, args) => (compiled++, Reflect.apply(target, self, args) as unknown),
    });
    try {
      const fresh = await import('./accounts.ts');
      expect(fresh.loginSchema.safeParse({ email: 'awa@example.cm', password: 'x' }).success).toBe(true);
      expect(fresh.loginSchema.safeParse({ email: 'awa', password: '' }).success).toBe(false);
    } finally {
      globalThis.Function = real;
    }
    expect(compiled).toBe(0);
  });
});
