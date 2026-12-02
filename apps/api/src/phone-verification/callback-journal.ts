import { Prisma } from '../generated/prisma/client.js';

/**
 * The callback requests' journal (stories 03-02, 03-04): no table, only AuditEntry lines about
 * the account (`subjectType` `User`). A request is open until a line closes it by name:
 * « Fait » (`PHONE_CALLBACK_DONE`, `after.requestId`), written by an admin or by the platform
 * when the account verifies a number; or a newer request of the account (`before.requestId`
 * when it replaces an open one). A request strictly older than another of the account is
 * closed too: the lines written before the ids were named (décidé par l'humain le 02/12).
 */
export const PHONE_CALLBACK_REQUESTED = 'PHONE_CALLBACK_REQUESTED';
export const PHONE_CALLBACK_DONE = 'PHONE_CALLBACK_DONE';

/** Serialises an account's requests and closings: `requestCallback`, « Fait », a verified number. */
export function lockCallbacks(tx: Prisma.TransactionClient, userId: string): Promise<number> {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-callback:${userId}`}))`;
}

export type OpenRequest = { id: string; userId: string; phone: string; createdAt: Date; name: string };

/**
 * The open requests with a number, oldest first, of one account (`userId`) or of every live
 * account (`null`); a deleted account's are never listed. `limit` counts listed rows only.
 */
export function openRequests(tx: Prisma.TransactionClient, userId: string | null, limit: number): Promise<OpenRequest[]> {
  const ofAccount = userId === null ? Prisma.empty : Prisma.sql`AND r."subjectId" = ${userId}::uuid`;
  return tx.$queryRaw<OpenRequest[]>`
    SELECT r.id, r."subjectId" AS "userId", r.after->>'phone' AS phone, r."createdAt", u.name
    FROM "AuditEntry" r
    JOIN "User" u ON u.id = r."subjectId" AND u."deletedAt" IS NULL
    WHERE r.action = ${PHONE_CALLBACK_REQUESTED} AND r."subjectType" = 'User' ${ofAccount}
      AND r.after->>'phone' IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "AuditEntry" n
        WHERE n."subjectType" = 'User' AND n."subjectId" = r."subjectId" AND n.id <> r.id
          AND (
            (n.action = ${PHONE_CALLBACK_DONE} AND n.after->>'requestId' = r.id::text)
            OR (n.action = ${PHONE_CALLBACK_REQUESTED} AND (n.before->>'requestId' = r.id::text OR n."createdAt" > r."createdAt"))))
    ORDER BY r."createdAt" ASC, r.id ASC
    LIMIT ${limit}`;
}
