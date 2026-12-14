// Fixture (story 14-07): the E2E bench opens its own database — the one package allowed to.
import pg from 'pg';

export const bench = pg;
