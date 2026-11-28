import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/test-database-url.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    env: {
      // Test-only signing secret (never a real one); the API refuses to start without JWT_SECRET.
      JWT_SECRET: 'test-only-secret-of-at-least-thirty-two-bytes!!',
      DATABASE_URL: testDatabaseUrl(),
      // One proxy in front, as behind the web rewrite: tests name their client with X-Forwarded-For.
      TRUST_PROXY_HOPS: '1',
      // The suite signs in many times from one address within a minute.
      LOGIN_IP_LIMIT: '1000',
    },
    fileParallelism: false,
  },
});
