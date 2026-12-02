// Builds the API's OpenAPI document without serving it: `apps/api/dist/openapi/export.js`,
// run the way CI runs it (no apps/api/.env, whatever NODE_ENV says). Used by api:check.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXPORT = join(ROOT, 'apps/api/dist/openapi/export.js');

/**
 * Runs the built export into `out`, with `base` as the environment; returns the spawn result.
 * The export builds the Nest app without querying the database or signing a token: it only needs a
 * URL to construct the client and a secret the identity module accepts at startup (CI has no
 * apps/api/.env). Outside development the API also wants the mail settings at startup (story 02-04);
 * the export never sends an email.
 */
export function exportOpenApi(out, base = process.env) {
  const env = {
    ...base,
    OPENAPI_OUT: out,
    DATABASE_URL: base.DATABASE_URL || 'postgresql://openapi@127.0.0.1:1/none',
    JWT_SECRET: base.JWT_SECRET || 'openapi-export-only-never-signs-a-token',
    FRONTEND_URL: base.FRONTEND_URL || 'http://localhost:3000',
    RESEND_API_KEY: base.RESEND_API_KEY || 'openapi-export-never-sends',
    EMAIL_FROM: base.EMAIL_FROM || 'Binah Shelf <openapi-export@example.com>',
  };
  // A directory of its own: Nest's ConfigModule reads `.env` from the working directory, and a
  // developer's apps/api/.env would hide what CI (which has none) sees.
  const cwd = mkdtempSync(join(tmpdir(), 'openapi-export-cwd-'));
  try {
    return spawnSync(process.execPath, [EXPORT], { cwd, encoding: 'utf8', env });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
