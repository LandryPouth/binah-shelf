// Fixture: apps/web reaching a database driver through a shared package.
import { pool } from '../../packages/shared/opens-a-connection';

export const leak = pool;
