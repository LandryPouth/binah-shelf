import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261230000000_terms_acceptance (story 13-03): `User.termsAcceptedAt` and
 * `termsVersion`, over accounts that exist already, then its rollback. Everything runs in one
 * transaction on the test database, rolled back at the end: the DDL is transactional.
 */
const MIGRATION = '20261230000000_terms_acceptance';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const up = () => readFileSync(`${PRISMA_DIR}migrations/${MIGRATION}/migration.sql`, 'utf8');
const down = () => readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');

describe(`migration ${MIGRATION}`, () => {
  let db: pg.Client;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: testDatabaseUrl() });
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  const columns = async () =>
    (
      await db.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'User' AND column_name LIKE 'terms%' ORDER BY column_name`,
      )
    ).rows.map((row: { column_name: string }) => row.column_name);

  it('rolls back, then applies over an existing account: not accepted, and never half an acceptance', async () => {
    const id = randomUUID();
    await db.query('BEGIN');
    try {
      await db.query(down());
      expect(await columns()).toEqual([]);
      await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ($1, 'Aïcha', $2, now())`, [
        id,
        `terms-migration-${id}@example.test`,
      ]);

      await db.query(up());

      expect(await columns()).toEqual(['termsAcceptedAt', 'termsVersion']);
      const row = await db.query(`SELECT "termsAcceptedAt", "termsVersion" FROM "User" WHERE id = $1`, [id]);
      expect(row.rows[0]).toEqual({ termsAcceptedAt: null, termsVersion: null });
      for (const half of [`"termsVersion" = '1'`, `"termsAcceptedAt" = now()`]) {
        await db.query('SAVEPOINT half');
        await expect(db.query(`UPDATE "User" SET ${half} WHERE id = $1`, [id])).rejects.toThrow(/User_terms_acceptance_whole/);
        await db.query('ROLLBACK TO SAVEPOINT half');
      }
      await db.query(`UPDATE "User" SET "termsVersion" = '1', "termsAcceptedAt" = now() WHERE id = $1`, [id]);
    } finally {
      await db.query('ROLLBACK');
    }
    expect(await columns()).toEqual(['termsAcceptedAt', 'termsVersion']);
  });
});
