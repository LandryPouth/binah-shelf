import type { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * The account's live sessions hold the admin's second factor, as a correct code would leave them
 * (story 10-07): for tests of the guichet's own behaviour. `second-factor.e2e-spec.ts` tests the codes.
 */
export async function proveSecondFactor(prisma: PrismaService, userId: string): Promise<void> {
  await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { secondFactorAt: new Date() } });
}
