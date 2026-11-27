import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  it('refuses to start without DATABASE_URL, with a message saying what to do', () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(() => new PrismaService()).toThrow(/DATABASE_URL is missing: copy apps\/api\/\.env\.example/);
    } finally {
      process.env.DATABASE_URL = saved;
    }
  });
});
