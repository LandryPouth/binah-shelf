import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { SessionStore } from '../../src/identity/session.store.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * The refresh-token store on the real test database, against the library's own
 * contract: one conditional write per use, revocation that covers later tokens, and
 * parallel refreshes of one token revoking its family.
 */
describe('SessionStore (refresh tokens in Postgres)', () => {
  const prisma = new PrismaService();
  const userIds = new Set<string>();

  afterAll(async () => {
    await prisma.session.deleteMany({
      where: { userId: { in: [...userIds] } },
    });
    await prisma.$disconnect();
  });

  const cases = authenticationStoreContract(
    () => {
      const store = new SessionStore(prisma, new AuthenticationStorage());
      const save = store.saveRefreshToken.bind(store);
      store.saveRefreshToken = async (record) => {
        userIds.add(record.userId);
        return save(record);
      };
      return { refreshTokens: store };
    },
    { contracts: ['refreshTokens'], concurrent: true },
  );

  for (const c of cases) it(c.name, () => c.run(), 30_000);
});
