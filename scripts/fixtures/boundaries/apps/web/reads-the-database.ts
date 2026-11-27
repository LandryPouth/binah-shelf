// Fixture for scripts/lint-deps.test.mjs: apps/web must never reach the database.
import { PrismaClient } from '@prisma/client';

export const client = new PrismaClient();
