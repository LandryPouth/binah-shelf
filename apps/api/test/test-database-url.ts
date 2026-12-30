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

/**
 * The database of one parallel group of the suite: group 1 keeps the URL of `testDatabaseUrl()`,
 * group n gets `<name>_g<n>_test`, so two runs given different databases never meet.
 */
export function groupDatabaseUrl(given: string, group: number): string {
  if (group === 1) return given;
  const url = new URL(given);
  url.pathname = url.pathname.replace(/_test$/, `_g${group}_test`);
  return url.toString();
}
