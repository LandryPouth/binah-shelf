import { groupDatabaseUrl, testDatabaseUrl } from './test-database-url.js';

// Runs before each test file, in the worker that runs it. A worker is a group: Vitest numbers the
// workers alive at the same time from 1 to maxWorkers, so two files never share a database at once.
const url = groupDatabaseUrl(testDatabaseUrl(), Number(process.env.VITEST_POOL_ID));
process.env.DATABASE_URL = url;
process.env.TEST_DATABASE_URL = url;
