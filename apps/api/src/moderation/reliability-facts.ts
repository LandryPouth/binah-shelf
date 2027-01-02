import { Prisma } from '../generated/prisma/client.js';

/*
 * What `reputation` reads of the reports (story 18-01). Reads only.
 */

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One removal the owner made from « Signalement » for a misleading copy: its reports closed together. */
export type MisleadingRemoval = { originId: string; listingId: string; closedAt: Date };

/**
 * The reports closed `REMOVED` since `since`, grouped by copy and closing, at least one of them a
 * misleading condition or another copy's photos; `originId` is the group's smallest report id. Oldest
 * first, `limit` after `after`. A removal made from « Catalogue » closes no report: never here.
 */
export async function misleadingRemovals(db: Db, since: Date, after: MisleadingRemoval | undefined, limit: number): Promise<MisleadingRemoval[]> {
  return db.$queryRaw<MisleadingRemoval[]>(Prisma.sql`
    SELECT (array_agg("id" ORDER BY "id"))[1] AS "originId", "listingId", "closedAt"
    FROM "ListingReport"
    WHERE "outcome" = 'REMOVED'::"ListingReportOutcome" AND "closedAt" >= ${since}
      ${after ? Prisma.sql`AND ("closedAt", "listingId") > (${after.closedAt}, ${after.listingId}::uuid)` : Prisma.empty}
    GROUP BY "listingId", "closedAt"
    HAVING bool_or("reason" IN ('MISLEADING_CONDITION'::"ListingReportReason", 'OTHER_COPY_PHOTOS'::"ListingReportReason"))
    ORDER BY "closedAt", "listingId"
    LIMIT ${limit}`);
}
