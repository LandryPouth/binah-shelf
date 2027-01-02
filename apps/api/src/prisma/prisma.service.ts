import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { CRON_LOCK } from '../common/cron-lock.js';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Each scheduled job keeps one connection for its lock (cron-lock.ts) while it queries on another,
 * and at :00 and :30 most of them start together. With the default of 10, the locks took them all
 * and every query of the instance waited until a lock timed out (story 13-07, P2028 on the
 * preview): one per job, plus those 10 for the requests and the jobs' own queries.
 */
const POOL_SIZE = Object.keys(CRON_LOCK).length + 10;

/** The single database client of the API. It connects lazily on the first query. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is missing: copy apps/api/.env.example to apps/api/.env');
    }
    super({ adapter: new PrismaPg({ connectionString, max: POOL_SIZE }) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
