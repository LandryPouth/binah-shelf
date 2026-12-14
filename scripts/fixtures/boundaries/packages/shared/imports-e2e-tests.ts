// Fixture (story 14-07): a shared package importing the E2E bench, refused like an app.
import { bench } from '../e2e-tests/prepares-its-database';

export const leak = bench;
