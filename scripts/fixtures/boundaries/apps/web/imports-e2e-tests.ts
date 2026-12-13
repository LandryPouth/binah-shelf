// Fixture (story 14-07): an app importing the E2E bench would reach its database through it.
import { bench } from '../../packages/e2e-tests/prepares-its-database';

export const leak = bench;
