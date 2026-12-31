import type { OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';

export const DEEP_CHECK_TIMEOUT_MS = 1_000;

/**
 * « Does the database answer? » for `/v1/health?deep=1` (story 13-05). Anyone may call it, so it
 * holds one connection of its own, never one of the app's: calls made while a query runs share its
 * answer, and each call is answered within the timeout even when the database hangs. The driver
 * drops a connection whose query timed out, so a later call opens a fresh one.
 */
export class DatabaseProbe implements OnModuleDestroy {
  private readonly pool: pg.Pool;
  private running: Promise<boolean> | null = null;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: DEEP_CHECK_TIMEOUT_MS,
      query_timeout: DEEP_CHECK_TIMEOUT_MS,
    });
    // An idle connection the server closes must not stop the process.
    this.pool.on('error', () => {});
  }

  async isUp(): Promise<boolean> {
    this.running ??= this.pool
      .query('SELECT 1')
      .then(
        () => true,
        () => false,
      )
      .finally(() => {
        this.running = null;
      });
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<boolean>((resolve) => {
      timer = setTimeout(resolve, DEEP_CHECK_TIMEOUT_MS, false);
    });
    try {
      return await Promise.race([this.running, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
