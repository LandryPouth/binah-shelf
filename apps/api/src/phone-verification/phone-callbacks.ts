import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { maskPhone } from '../common/phone-messages/phone-mask.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockCallbacks, openRequests, PHONE_CALLBACK_DONE, PHONE_CALLBACK_REQUESTED } from './callback-journal.js';
import type { CallbackRequestDto } from './phone-callbacks.dto.js';

export { PHONE_CALLBACK_DONE } from './callback-journal.js';
/** The guichet lists at most this many callbacks. */
export const CALLBACK_QUEUE_MAX = 200;
/** An account has at most one open request (`requestCallback` replaces it): a bound, not a page. */
const ONE_ACCOUNT_MAX = 10;

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'CALLBACK_NOT_FOUND', 'Cette demande de rappel est introuvable.');

/**
 * The callback requests of story 03-02 as the guichet handles them (story 03-04): the open ones
 * (callback-journal.ts says what closes one) and « Fait ». Journal lines only, no table.
 */
@Injectable()
export class PhoneCallbacks {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async open(): Promise<CallbackRequestDto[]> {
    const rows = await openRequests(this.prisma, null, CALLBACK_QUEUE_MAX);
    return rows.map((row) => ({
      id: row.id,
      requestedAt: row.createdAt.toISOString(),
      name: row.name,
      phoneMasked: maskPhone(row.phone),
      phone: row.phone,
    }));
  }

  /**
   * « Fait »: closes the request `id` with a line naming the admin and the request, under the
   * account's callback lock (the one `requestCallback` takes), so two « Fait » at once journal one
   * line. 404 `CALLBACK_NOT_FOUND` for an unknown id, 409 `CALLBACK_CLOSED` once done or replaced.
   */
  async markDone(id: string, admin: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.requestOf(tx, id);
      await lockCallbacks(tx, userId);
      const open = await openRequests(tx, userId, ONE_ACCOUNT_MAX);
      if (!open.some((request) => request.id === id))
        throw new ApiError(HttpStatus.CONFLICT, 'CALLBACK_CLOSED', 'Ce rappel est déjà traité, ou remplacé par une demande plus récente.');
      await this.audit.record(tx, {
        actorId: admin.id,
        action: PHONE_CALLBACK_DONE,
        subjectType: 'User',
        subjectId: userId,
        after: { requestId: id },
      });
    });
  }

  /** The account a request `id` is about; 404 when no request has that id. */
  private async requestOf(tx: Prisma.TransactionClient, id: string): Promise<string> {
    const request = await tx.auditEntry.findFirst({
      where: { id, action: PHONE_CALLBACK_REQUESTED, subjectType: 'User' },
      select: { subjectId: true },
    });
    if (!request) throw notFound();
    return request.subjectId;
  }
}
