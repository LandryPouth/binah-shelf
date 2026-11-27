// Fixture: a shared package that opens a database connection. Reaching it from
// apps/web must fail lint:deps, as a direct import of the driver does.
import pg from 'pg';

export const pool = new pg.Pool();
