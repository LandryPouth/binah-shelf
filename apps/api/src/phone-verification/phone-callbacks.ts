import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { maskPhone } from '../common/phone-messages/phone-mask.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CallbackRequestDto } from './phone-callbacks.dto.js';
import { PHONE_CALLBACK_REQUESTED } from './phone-verification.service.js';

/** The journal line of « Fait »: the team called back. */
export const PHONE_CALLBACK_DONE = 'PHONE_CALLBACK_DONE';
/** The guichet lists at most this many callbacks. */
export const CALLBACK_QUEUE_MAX = 200;

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'CALLBACK_NOT_FOUND', 'Cette demande de rappel est introuvable.');

type OpenRow = { id: string; userId: string; phone: string | null; createdAt: Date; name: string };

/**
 * The callback requests of story 03-02 as the guichet handles them (story 03-04). A request is
 * open while no later line of its account closes it: « Fait » (`PHONE_CALLBACK_DONE`, naming the
 * admin), or a newer request (another number the same day replaces it). A deleted account's
 * request is never listed. Both are journal lines: no table of their own (Decisions).
 */
@Injectable()
export class PhoneCallbacks {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async open(): Promise<CallbackRequestDto[]> {
    const rows = await this.prisma.$queryRaw<OpenRow[]>`
      SELECT r.id, r."subjectId" AS "userId", r.after->>'phone' AS phone, r."createdAt", u.name
      FROM "AuditEntry" r
      JOIN "User" u ON u.id = r."subjectId" AND u."deletedAt" IS NULL
      WHERE r.action = ${PHONE_CALLBACK_REQUESTED} AND r."subjectType" = 'User'
        AND NOT EXISTS (
          SELECT 1 FROM "AuditEntry" n
          WHERE n."subjectType" = 'User' AND n."subjectId" = r."subjectId" AND n.id <> r.id
            AND n.action IN (${PHONE_CALLBACK_REQUESTED}, ${PHONE_CALLBACK_DONE})
            AND n."createdAt" >= r."createdAt")
      ORDER BY r."createdAt" ASC, r.id ASC
      LIMIT ${CALLBACK_QUEUE_MAX}`;
    return rows
      .filter((row): row is OpenRow & { phone: string } => Boolean(row.phone))
      .map((row) => ({
        id: row.id,
        requestedAt: row.createdAt.toISOString(),
        name: row.name,
        phoneMasked: maskPhone(row.phone),
        phone: row.phone,
      }));
  }

  /**
   * « Fait »: closes the request `id` with a line naming the admin, under the account's callback
   * lock (the one `requestCallback` takes), so two « Fait » at once journal one line. 404
   * `CALLBACK_NOT_FOUND` for an unknown id, 409 `CALLBACK_CLOSED` once done or replaced.
   */
  async markDone(id: string, admin: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const request = await tx.auditEntry.findFirst({
        where: { id, action: PHONE_CALLBACK_REQUESTED, subjectType: 'User' },
        select: { subjectId: true, createdAt: true },
      });
      if (!request) throw notFound();
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-callback:${request.subjectId}`}))`;
      const closed = await tx.auditEntry.findFirst({
        where: {
          subjectType: 'User',
          subjectId: request.subjectId,
          id: { not: id },
          action: { in: [PHONE_CALLBACK_REQUESTED, PHONE_CALLBACK_DONE] },
          createdAt: { gte: request.createdAt },
        },
        select: { id: true },
      });
      if (closed)
        throw new ApiError(HttpStatus.CONFLICT, 'CALLBACK_CLOSED', 'Ce rappel est déjà traité, ou remplacé par une demande plus récente.');
      await this.audit.record(tx, {
        actorId: admin.id,
        action: PHONE_CALLBACK_DONE,
        subjectType: 'User',
        subjectId: request.subjectId,
        after: { requestId: id },
      });
    });
  }
}
