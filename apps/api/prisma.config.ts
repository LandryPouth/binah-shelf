import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// `prisma generate` runs at install time, before any `.env` exists: it needs no
// database, so the URL is only required by the commands that connect.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
