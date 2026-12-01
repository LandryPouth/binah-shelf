import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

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

/**
 * Writes the journal, always inside the transaction of the change it records: the line
 * exists if and only if the change committed. Append-only; no route reads it yet (story
 * 03-04 shows it on the guichet).
 */
@Injectable()
export class AuditService {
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
