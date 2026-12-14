import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { firstNameAndInitial } from '../common/first-name-and-initial.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ListingReportOutcome } from '../generated/prisma/enums.js';
import {
  accountAuthors,
  lockActiveAccount,
  type SessionUser,
} from '../identity/public/index.js';
import {
  ListingModerationService,
  reportableCopy,
  reportedCopies,
} from '../listings/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReportReason } from './report-rules.js';
import type {
  ReportedCopyDto,
  ReportedCopyListDto,
  ReportsClosedDto,
} from './reports.dto.js';

/** The journal's code of « Ignorer » (10-02 shows it under « Modération »); « Retirer » writes 10-04's `LISTING_REMOVED`. */
export const REPORT_DISMISSED = 'REPORT_DISMISSED';
/** « Retirer » on a copy already REMOVED: its reports closed `REMOVED`, the typed reason kept. */
export const REPORT_CLOSED_REMOVED = 'REPORT_CLOSED_REMOVED';
/** Copies with open reports the guichet lists at most (the oldest first): far above a solo owner's day. */
export const REPORTED_COPIES_SHOWN = 200;

const listingNotFound = () =>
  new ApiError(
    HttpStatus.NOT_FOUND,
    'LISTING_NOT_FOUND',
    'Cet exemplaire est introuvable.',
  );
const reportNotFound = () =>
  new ApiError(
    HttpStatus.NOT_FOUND,
    'REPORT_NOT_FOUND',
    'Aucun signalement ouvert sur cet exemplaire : la liste est à jour.',
  );

type OpenReport = {
  listingId: string;
  reporterId: string | null;
  reason: ReportReason;
  note: string | null;
  createdAt: Date;
};

/**
 * « Signaler » a copy (story 10-05): a signed-in reader reports a copy on sale; the owner finds one
 * « Signalement » row per copy on « À traiter » and either removes the copy (10-04's removal, its
 * reports closed `REMOVED` in the same transaction) or dismisses them (`DISMISSED`, one journal
 * line). Owns `ListingReport` (`report-writes.spec.ts`). The daily cap is the route's per-account
 * limit (`perUserReport`). The reader is never told the outcome, the seller never who reported.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly removal: ListingModerationService,
  ) {}

  /**
   * Saves the reader's report of `listingId`, or answers their open one (`created: false`): the
   * partial unique index on open reports makes two at once one row. The copy must be on sale in an
   * approved shop (else 404, the same for every case) and not the reader's own shop's (409). A
   * deleted account (between the session check and now) gets 401.
   */
  async report(
    user: SessionUser,
    listingId: string,
    reason: ReportReason,
    note: string | null,
  ): Promise<{ id: string; created: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, user.id)))
        throw new ApiError(
          HttpStatus.UNAUTHORIZED,
          'UNAUTHENTICATED',
          'Vous devez être connecté.',
        );
      const copy = await reportableCopy(tx, listingId);
      if (!copy) throw listingNotFound();
      if (copy.ownerId === user.id)
        throw new ApiError(
          HttpStatus.CONFLICT,
          'OWN_LISTING',
          'C’est votre propre exemplaire : vous ne pouvez pas le signaler.',
        );
      const [inserted] = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        INSERT INTO "ListingReport" ("id", "listingId", "reporterId", "reason", "note")
        VALUES (gen_random_uuid(), ${listingId}::uuid, ${user.id}::uuid, ${reason}::"ListingReportReason", ${note})
        ON CONFLICT ("listingId", "reporterId") WHERE "closedAt" IS NULL DO NOTHING
        RETURNING "id"`);
      if (inserted) return { id: inserted.id, created: true };
      const open = await tx.listingReport.findFirstOrThrow({
        where: { listingId, reporterId: user.id, closedAt: null },
        select: { id: true },
      });
      return { id: open.id, created: false };
    });
  }

  /** « À traiter »'s « Signalement » rows: one per copy with open reports, the oldest first. */
  async queue(): Promise<ReportedCopyListDto> {
    const copies = await this.prisma.$queryRaw<
      { listingId: string; since: Date }[]
    >(Prisma.sql`
      SELECT "listingId", min("createdAt") AS "since" FROM "ListingReport" WHERE "closedAt" IS NULL
      GROUP BY "listingId" ORDER BY min("createdAt"), "listingId" LIMIT ${REPORTED_COPIES_SHOWN}`);
    if (copies.length === 0) return { items: [], total: 0 };
    const ids = copies.map((row) => row.listingId);
    const [reports, facts] = await Promise.all([
      this.prisma.listingReport.findMany({
        where: { listingId: { in: ids }, closedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          listingId: true,
          reporterId: true,
          reason: true,
          note: true,
          createdAt: true,
        },
      }) as Promise<OpenReport[]>,
      reportedCopies(this.prisma, ids),
    ]);
    const authors = await accountAuthors(
      this.prisma,
      reports.flatMap((row) => (row.reporterId ? [row.reporterId] : [])),
    );
    const items: ReportedCopyDto[] = [];
    for (const { listingId } of copies) {
      const copy = facts.get(listingId);
      const own = reports.filter((row) => row.listingId === listingId);
      // A copy deleted meanwhile takes its reports with it (cascade): nothing left to show.
      if (!copy || own.length === 0) continue;
      const counts = new Map<ReportReason, number>();
      for (const row of own)
        counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
      items.push({
        listingId,
        status: copy.status,
        title: copy.title,
        author: copy.author,
        bookSlug: copy.bookSlug,
        shopName: copy.shopName,
        shopSlug: copy.shopSlug,
        condition: copy.condition,
        priceXaf: copy.priceXaf,
        photoUrl: copy.photoUrl,
        photos: copy.photos,
        count: own.length,
        // The most given first; equal counts keep the overlay's order of the reasons.
        reasons: [...counts]
          .map(([reason, count]) => ({ reason, count }))
          .sort((a, b) => b.count - a.count),
        notes: own.flatMap((row) => {
          if (!row.note) return [];
          const author = row.reporterId
            ? authors.get(row.reporterId)
            : undefined;
          return [
            {
              reason: row.reason,
              note: row.note,
              reporter:
                author && !author.deleted
                  ? firstNameAndInitial(author.name)
                  : null,
            },
          ];
        }),
        since: own[0]!.createdAt.toISOString(),
        lastAt: own[own.length - 1]!.createdAt.toISOString(),
      });
    }
    return { items, total: await this.count() };
  }

  /** Copies with open reports, all counted (the morning sentence and the chip), past the 200 rows shown. */
  private async count(): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(DISTINCT "listingId")::int AS "n" FROM "ListingReport" WHERE "closedAt" IS NULL`);
    return row?.n ?? 0;
  }

  /**
   * « Retirer »: the copy REMOVED through 10-04 (its journal line `LISTING_REMOVED` with `reason`)
   * and every open report of it closed `REMOVED`, in one transaction, the copy's row locked first.
   * Copy already REMOVED: its reports closed, one `REPORT_CLOSED_REMOVED` line with `reason`.
   * No open report left (closed meanwhile): 404 `REPORT_NOT_FOUND`, and the copy is left as it is.
   */
  async remove(
    listingId: string,
    admin: SessionUser,
    reason: string,
  ): Promise<ReportsClosedDto> {
    let closed = 0;
    await this.removal.remove(listingId, admin.id, reason, async (tx, before) => {
      closed = await this.close(tx, listingId, admin.id, 'REMOVED');
      // Already REMOVED (10-04's « Catalogue »): 10-04 writes no line, so the closure and its reason get their own.
      if (before === 'REMOVED')
        await this.audit.record(tx, {
          actorId: admin.id,
          action: REPORT_CLOSED_REMOVED,
          subjectType: 'Listing',
          subjectId: listingId,
          reason,
          after: { reports: closed },
        });
    });
    return { listingId, outcome: 'REMOVED', closed };
  }

  /** « Ignorer »: every open report of the copy closed `DISMISSED`, one `REPORT_DISMISSED` line; the copy stays as it is. */
  async dismiss(
    listingId: string,
    admin: SessionUser,
  ): Promise<ReportsClosedDto> {
    return this.prisma.$transaction(async (tx) => {
      const closed = await this.close(tx, listingId, admin.id, 'DISMISSED');
      await this.audit.record(tx, {
        actorId: admin.id,
        action: REPORT_DISMISSED,
        subjectType: 'Listing',
        subjectId: listingId,
        after: { reports: closed },
      });
      return { listingId, outcome: 'DISMISSED' as const, closed };
    });
  }

  /** The account deletion's hook: its reports stay, without reporter (nor closer). */
  async forgetAccount(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.listingReport.updateMany({
      where: { reporterId: userId },
      data: { reporterId: null },
    });
    await tx.listingReport.updateMany({
      where: { closedById: userId },
      data: { closedById: null },
    });
  }

  /** Closes the copy's open reports with `outcome`; none open: 404 `REPORT_NOT_FOUND` (its transaction rolls back). */
  private async close(
    tx: Prisma.TransactionClient,
    listingId: string,
    adminId: string,
    outcome: ListingReportOutcome,
  ): Promise<number> {
    const { count } = await tx.listingReport.updateMany({
      where: { listingId, closedAt: null },
      data: { closedAt: new Date(), closedById: adminId, outcome },
    });
    if (count === 0) throw reportNotFound();
    return count;
  }
}
