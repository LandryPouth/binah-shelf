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

/** What `page` reads: the codes of a kind, one subject, and where the previous page stopped. */
export interface AuditPageQuery {
  actions?: readonly string[];
  subjectType?: string;
  subjectId?: string;
  /** The last line of the previous page: the next one starts strictly after it. */
  before?: { createdAt: Date; id: string };
  limit: number;
}

/** One line of the journal with its subject's type, as the owner's « Journal » reads it (story 10-02). */
export interface AuditPageLine extends AuditLine {
  subjectType: string;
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

  /**
   * The owner's « Journal » (story 10-02): newest first, ties by id, a keyset on `(createdAt, id)`
   * so a line written while he reads never shifts a page. Reads only.
   */
  async page(query: AuditPageQuery): Promise<AuditPageLine[]> {
    const { before } = query;
    return this.prisma.auditEntry.findMany({
      where: {
        ...(query.actions && { action: { in: [...query.actions] } }),
        ...(query.subjectType && { subjectType: query.subjectType }),
        ...(query.subjectId && { subjectId: query.subjectId }),
        ...(before && { OR: [{ createdAt: { lt: before.createdAt } }, { createdAt: before.createdAt, id: { lt: before.id } }] }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
      select: { id: true, actorId: true, action: true, subjectType: true, subjectId: true, reason: true, before: true, after: true, createdAt: true },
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

  /**
   * Records `entry` inside `tx` unless the same actor already has a line of this action on this
   * subject (story 11-05: « Signaler », one line per shop and request). Answers whether it wrote one.
   * The caller serializes concurrent calls (a lock it holds), as the check and the write are two statements.
   */
  /**
   * Of `subjectIds`, the ones `actorId` already has a line of `action` on (story 11-05: the requests
   * a shop reported, so « Signaler » stays « Signalée » after a reload).
   */
  async recordedBy(actorId: string, action: AuditRecord['action'], subjectType: string, subjectIds: readonly string[]): Promise<Set<string>> {
    if (subjectIds.length === 0) return new Set();
    const rows = await this.prisma.auditEntry.findMany({ where: { actorId, action, subjectType, subjectId: { in: [...subjectIds] } }, select: { subjectId: true }, distinct: ['subjectId'] });
    return new Set(rows.map((row) => row.subjectId));
  }

  async recordOnce(tx: Prisma.TransactionClient, entry: AuditRecord): Promise<boolean> {
    const already = await tx.auditEntry.count({ where: { action: entry.action, subjectType: entry.subjectType, subjectId: entry.subjectId, actorId: entry.actorId } });
    if (already > 0) return false;
    await this.record(tx, entry);
    return true;
  }
}
