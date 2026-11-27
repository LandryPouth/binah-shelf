// Fixture: must make lint:deps fail (web-no-database) — any SQL driver, not only Prisma.
import postgres from 'postgres';

export const sql = postgres;
