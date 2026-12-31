import { z } from 'zod';

// Before the first schema: zod otherwise tries `new Function` once to compile its checks, which the
// site's Content-Security-Policy refuses and reports on every page (story 13-02). Schemas behave the same.
z.config({ jitless: true });

/** The account rules the API enforces and the forms check first (story 02-01). */
export const ACCOUNT_RULES = {
  passwordMin: 8,
  /** Bounds the hashing work a request can ask for. */
  passwordMax: 128,
  nameMax: 80,
  emailMax: 254,
} as const;

const email = z.string().trim().toLowerCase().max(ACCOUNT_RULES.emailMax).pipe(z.email());
const password = z.string().min(ACCOUNT_RULES.passwordMin).max(ACCOUNT_RULES.passwordMax);

/** Sign-in form: the server decides, this only spares a round trip. */
export const loginSchema = z.object({ email, password: z.string().min(1).max(ACCOUNT_RULES.passwordMax) });
/** Sign-up form, same rules as `POST /v1/auth/register`. */
export const signupSchema = z.object({
  name: z.string().trim().min(1).max(ACCOUNT_RULES.nameMax),
  email,
  password,
});

/** « Mot de passe oublié », same rule as `POST /v1/auth/password/forgot`. */
export const forgotPasswordSchema = z.object({ email });

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
