import { describe, expect, it } from 'vitest';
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
