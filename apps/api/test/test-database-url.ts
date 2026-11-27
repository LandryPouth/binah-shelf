import 'dotenv/config';

/**
 * The database the integration tests use: `TEST_DATABASE_URL` when set, otherwise
 * `DATABASE_URL` pointed at a database whose name ends in `_test`, so tests never
 * write into the development database.
 */
export function testDatabaseUrl(): string {
  const raw = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is missing: copy apps/api/.env.example to apps/api/.env');
  const url = new URL(raw);
  const name = url.pathname.slice(1) || 'binah';
  if (!name.endsWith('_test')) url.pathname = `/${name}_test`;
  return url.toString();
}
