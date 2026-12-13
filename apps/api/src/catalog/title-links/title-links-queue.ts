import type { Prisma } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/**
 * Queues the edition `editionId` for the title lookup (story 15-05), in the seller's transaction,
 * when it has an ISBN and was never queued: `UNKNOWN` with no date, taken by the job at its next
 * run. Nothing is called in the seller's request. An edition already looked up keeps its state.
 */
export async function queueTitleLinks(tx: Tx, editionId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE "BookEdition" SET "titleLinksStatus" = 'UNKNOWN', "titleLinksCheckedAt" = NULL, "titleLinksAttempts" = 0
    WHERE "id" = ${editionId}::uuid AND "isbn" IS NOT NULL AND "titleLinksStatus" IS NULL`;
}
