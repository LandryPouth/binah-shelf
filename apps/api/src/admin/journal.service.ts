import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { accountAuthors, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopLabels } from '../shops/public/index.js';
import type { JournalPageDto, JournalQueryDto } from './journal.dto.js';
import { actionsOf, JOURNAL_PAGE_MAX } from './journal-kinds.js';
import { cursorOf, presentLine, readCursor } from './journal.presenter.js';

/**
 * The owner's « Journal » (story 10-02): the audit table read back, a page at a time, with who
 * and what each line is about named in one read per page (never one per line). Reads only.
 */
@Injectable()
export class JournalService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  async page(viewer: SessionUser, query: JournalQueryDto): Promise<JournalPageDto> {
    const before = query.cursor === undefined ? undefined : readCursor(query.cursor);
    if (before === null) throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Ce curseur de page n’est pas valide.');
    // One more than shown: whether an older page exists, without a count.
    const lines = await this.audit.page({
      ...(query.kind && { actions: actionsOf(query.kind) }),
      ...(query.subject && { subjectId: query.subject }),
      ...(before && { before }),
      limit: JOURNAL_PAGE_MAX + 1,
    });
    const shown = lines.slice(0, JOURNAL_PAGE_MAX);
    const accountIds = [...shown.map((line) => line.actorId), ...shown.filter((line) => line.subjectType === 'User').map((line) => line.subjectId)];
    const [accounts, shops] = await Promise.all([
      accountAuthors(this.prisma, accountIds),
      shopLabels(this.prisma, shown.filter((line) => line.subjectType === 'Store').map((line) => line.subjectId)),
    ]);
    const names = { viewerId: viewer.id, systemId: SYSTEM_ACTOR_ID, accounts, shops };
    const last = shown.at(-1);
    return { items: shown.map((line) => presentLine(line, names)), nextCursor: lines.length > JOURNAL_PAGE_MAX && last ? cursorOf(last) : null };
  }
}
