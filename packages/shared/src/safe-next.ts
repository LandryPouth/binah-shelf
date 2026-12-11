/**
 * Where to go after signing in: a path of this site only. Anything else (an absolute
 * URL, `//host`, a backslash trick, a control character, the sign-in pages themselves)
 * falls back to `/`. A repeated parameter counts by its first value.
 *
 * The one rule of the web (`apps/web/lib/safe-next.ts`) and of the API, which cannot load
 * this package at run time and keeps a copy (`safeNextPath`) held equal by
 * `apps/api/src/identity/social/social-cookies.spec.ts` over `SAFE_NEXT_CASES`.
 */
export function safeNext(next: unknown): string {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  if (typeof value !== 'string' || value.length > 2048) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  // Control characters (a newline in a header, a NUL): only printable characters pass.
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '/';
  }
  // The sign-in addresses, in either language too (`/en/login`, story 12-01).
  const path = value.split(/[?#]/)[0]!.replace(/^\/(fr|en)(?=\/|$)/, '') || '/';
  if (path === '/login' || path === '/signup') return '/';
  return value;
}

/** Inputs both copies of the rule must answer alike (the API's parity test reads them). */
export const SAFE_NEXT_CASES: readonly unknown[] = [
  '/cart',
  '/search?q=amal',
  '/books/le-ventre#avis',
  ['/shelf', '/cart'],
  'https://evil.example',
  '//evil.example',
  '/\\evil.example',
  'javascript:alert(1)',
  'evil.example',
  '/\u0000x',
  '/a\nb',
  '/\u007f',
  '/login',
  '/login?next=/cart',
  '/signup#x',
  '/en/login?next=/en/cart',
  '/fr/signup',
  '/en',
  '/en/account?tab=1',
  '/english',
  `/${'a'.repeat(2047)}`,
  `/${'a'.repeat(2048)}`,
  '',
  undefined,
  null,
  42,
];
