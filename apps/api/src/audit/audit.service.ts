import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * The actor of a line no person wrote: the platform itself (a deleted account's application
 * refused, a callback closed by a verified number). The nil UUID: no account ever has it.
 */
export const SYSTEM_ACTOR_ID = '00000000-0000-0000-0000-000000000000';

/** One line of the journal (rule D1). `action` is a stable code (`SHOP_APPROVED`). */
export interface AuditRecord {
  actorId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  reason?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** One line of the journal, as read back. */
export interface AuditLine {
  id: string;
  actorId: string;
  action: string;
  subjectId: string;
  reason: string | null;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
  createdAt: Date;
}

/**
 * Writes the journal, always inside the transaction of the change it records: the line
 * exists if and only if the change committed. Append-only. Read back by the guichet (story
 * 03-04): a subject's history, only through `admin` routes.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The lines of `actions` about the subjects `subjectIds` of `subjectType`, oldest first (ties
   * by id, so a fold over them is stable). `tx` reads inside a transaction.
   */
  async history(
    subjectType: string,
    subjectIds: string[],
    actions: readonly string[],
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<AuditLine[]> {
    if (subjectIds.length === 0) return [];
    return tx.auditEntry.findMany({
      where: { subjectType, subjectId: { in: subjectIds }, action: { in: [...actions] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, actorId: true, action: true, subjectId: true, reason: true, before: true, after: true, createdAt: true },
    });
  }

  async record(tx: Prisma.TransactionClient, entry: AuditRecord): Promise<void> {
    await tx.auditEntry.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        subjectType: entry.subjectType,
        subjectId: entry.subjectId,
        reason: entry.reason ?? null,
        ...(entry.before === undefined ? {} : { before: entry.before }),
        ...(entry.after === undefined ? {} : { after: entry.after }),
      },
    });
  }
}
