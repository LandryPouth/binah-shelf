import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { HttpException } from '@nestjs/common';
import { API_ERROR_CODES } from './error-codes.js';
import { toApiError } from './api-error.js';

const SRC = join(import.meta.dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

/** `new ApiError(status, 'CODE', …)`, across lines; a code passed as a variable is reported apart. */
function thrownCodes(): { codes: Set<string>; variables: string[] } {
  const codes = new Set<string>();
  const variables: string[] = [];
  for (const file of sources(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/new ApiError\(\s*[^,]+,\s*([^,]+),/g)) {
      const argument = (match[1] ?? '').trim();
      const literal = /^['"]([A-Z][A-Z0-9_]*)['"]$/.exec(argument)?.[1];
      if (literal) codes.add(literal);
      else variables.push(`${relative(SRC, file)}: ${argument}`);
    }
  }
  return { codes, variables };
}

describe('API error codes (story 12-02, R3)', () => {
  it('list every code thrown in src', () => {
    const { codes } = thrownCodes();
    expect(codes.size).toBeGreaterThan(50);
    const missing = [...codes].filter((code) => !(API_ERROR_CODES as readonly string[]).includes(code));
    expect(missing).toEqual([]);
  });

  it('a code passed as a variable is one of the listed codes, typed at its source', () => {
    // identity's `invalid(code)` takes the union 'RESET_TOKEN_INVALID' | 'CONFIRM_TOKEN_INVALID'.
    expect(thrownCodes().variables).toEqual(['identity/account-emails.service.ts: code']);
    expect(API_ERROR_CODES).toEqual(expect.arrayContaining(['RESET_TOKEN_INVALID', 'CONFIRM_TOKEN_INVALID']));
  });

  it('list the default code of every status and the internal one', () => {
    for (const status of [400, 401, 403, 404, 405, 409, 413, 415, 422, 429, 500, 503]) {
      const { code } = toApiError(new HttpException('x', status));
      expect([status, (API_ERROR_CODES as readonly string[]).includes(code)]).toEqual([status, true]);
    }
    expect(toApiError(new Error('boom')).code).toBe('INTERNAL');
  });

  it('hold each code once, in the order of the alphabet', () => {
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length);
    expect([...API_ERROR_CODES]).toEqual([...API_ERROR_CODES].sort());
  });

  it('match the list the web reads (packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as { API_ERROR_CODES: readonly string[] };
    expect([...shared.API_ERROR_CODES]).toEqual([...API_ERROR_CODES]);
  }, 20_000);
});
