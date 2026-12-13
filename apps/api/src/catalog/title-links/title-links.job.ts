import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../../common/cron-lock.js';
import { ApiError } from '../../common/errors/api-error.js';
import { checkPlainText } from '../../common/text-guard/text-guard.js';
import type { TitleLinksStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { createAlias } from '../title-aliases/title-aliases.js';
import { type SureLink, TITLE_MAX } from './sure-links.js';
import { TITLE_LINK_SOURCES, type TitleLinkSource } from './title-link-source.js';

/** The job's name in the scheduler, so a test can see it is registered (and stop it). */
export const TITLE_LINKS_JOB = 'title-links';
/** A lookup with no sure link is looked up again after this long. */
export const TITLE_LINKS_RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Editions looked up per run, every 2 minutes: 3 Open Library requests each at most, so at most
 * 15 of the process's 15 a minute over 2 minutes, half of it, and the sellers' cover lookups keep
 * the rest. What is left waits for the next run.
 */
export const TITLE_LINKS_BATCH = 5;
const TIMEOUT_MS = 4 * 60_000;
const MIN_HOLD_MS = 30_000;
/** No edition is started this close to the lock's bound. */
const DEADLINE_MARGIN_MS = 60_000;

type DueEdition = { id: string; isbn: string; bookId: string; language: string | null };

/** What one run did, for its log line and the tests. */
export type TitleLinksRun = { looked: number; found: number; none: number; unknown: number };

/**
 * The titles found in the open sources (story 15-05). Every 2 minutes, one instance at a time
 * (story 14-04's lock), the editions due are looked up by ISBN-13: queued ones (`UNKNOWN`, by a
 * seller's create or edit, or a lookup that could not end), and `NONE` ones 30 days after their
 * lookup; `FOUND` never again. Each sure link becomes an alias through 15-03's `createAlias`
 * (published at once, full weight, its catalogue match run), unless the 14-02 guard refuses its
 * title or the admin removed it once (15-03's tombstone). Without `OPEN_LIBRARY_CONTACT`, nothing
 * runs and nothing is sent.
 */
@Injectable()
export class TitleLinksJob implements OnModuleInit {
  private readonly logger = new Logger(TitleLinksJob.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(TITLE_LINK_SOURCES) private readonly sources: TitleLinkSource[],
  ) {}

  /** Every source identified: without the contact, none may be asked. */
  get configured(): boolean {
    return this.sources.length > 0 && this.sources.every((source) => source.configured);
  }

  onModuleInit(): void {
    if (!this.configured) this.logger.warn('OPEN_LIBRARY_CONTACT unset: book titles in other languages are not looked up');
  }

  @Cron('*/2 * * * *', { name: TITLE_LINKS_JOB })
  async run(): Promise<void> {
    if (!this.configured) return;
    const deadline = Date.now() + TIMEOUT_MS - DEADLINE_MARGIN_MS;
    await withCronLock(
      this.prisma,
      CRON_LOCK.TITLE_LINKS,
      async () => {
        const run = await this.runOnce(new Date(), TITLE_LINKS_BATCH, deadline);
        if (run.looked > 0) this.logger.log(`Title links: ${run.looked} editions looked up, ${run.found} found, ${run.none} none, ${run.unknown} to try again`);
      },
      { timeoutMs: TIMEOUT_MS, minHoldMs: MIN_HOLD_MS },
    );
  }

  /** One run over the editions due at `now`, at most `batch`, none started past `deadline` (epoch ms). */
  async runOnce(now = new Date(), batch = TITLE_LINKS_BATCH, deadline = Number.POSITIVE_INFINITY): Promise<TitleLinksRun> {
    const run: TitleLinksRun = { looked: 0, found: 0, none: 0, unknown: 0 };
    if (!this.configured) return run;
    const due = await this.prisma.$queryRaw<DueEdition[]>`
      SELECT e."id", e."isbn", e."bookId", b."language"
      FROM "BookEdition" e JOIN "Book" b ON b."id" = e."bookId"
      WHERE e."isbn" IS NOT NULL
        AND (e."titleLinksStatus" = 'UNKNOWN'
          OR (e."titleLinksStatus" = 'NONE' AND e."titleLinksCheckedAt" <= ${new Date(now.getTime() - TITLE_LINKS_RETRY_AFTER_MS)}))
      ORDER BY e."titleLinksCheckedAt" ASC NULLS FIRST, e."createdAt", e."id"
      LIMIT ${batch}`;
    for (const edition of due) {
      if (Date.now() >= deadline) break;
      const signal = Number.isFinite(deadline) ? AbortSignal.timeout(Math.max(1, deadline - Date.now())) : undefined;
      const links: SureLink[] = [];
      let unknown = false;
      for (const source of this.sources) {
        let answer: SureLink[] | 'UNKNOWN';
        try {
          answer = await source.linksFor(edition.isbn, edition.language, signal);
        } catch {
          // An ISBN of the catalogue whose check digit is wrong is never sent: nothing to find.
          answer = [];
        }
        if (answer === 'UNKNOWN') unknown = true;
        else links.push(...answer);
      }
      const status = await this.write(edition, links, unknown, now);
      if (status) {
        run.looked++;
        run[status === 'FOUND' ? 'found' : status === 'NONE' ? 'none' : 'unknown']++;
      }
    }
    return run;
  }

  /**
   * Writes the links of `edition` and its state, in one transaction, the edition locked: skipped
   * when it is gone or its ISBN changed meanwhile (the new one is queued on its own). A title
   * already written by the first source is kept as it is (one row per title and language); the
   * first title of a language is a translation, a further one a variant.
   */
  private async write(edition: DueEdition, links: SureLink[], unknown: boolean, now: Date): Promise<TitleLinksStatus | null> {
    return this.prisma.$transaction(async (tx) => {
      const [held] = await tx.$queryRaw<Array<{ isbn: string | null }>>`
        SELECT "isbn" FROM "BookEdition" WHERE "id" = ${edition.id}::uuid FOR NO KEY UPDATE`;
      if (!held || held.isbn !== edition.isbn) return null;
      const titled = new Set(
        (
          await tx.bookTitleAlias.findMany({ where: { bookId: edition.bookId, removedAt: null }, select: { language: true }, distinct: ['language'] })
        ).map((alias) => alias.language),
      );
      let found = false;
      for (const link of links) {
        if (!checkPlainText(link.title, { max: TITLE_MAX }).ok) continue;
        try {
          const written = await createAlias(tx, edition.bookId, {
            title: link.title,
            language: link.language,
            kind: titled.has(link.language) ? 'VARIANT' : 'TRANSLATION',
            source: link.source,
            sourceRef: link.sourceRef,
          });
          if (written.outcome === 'tombstoned') continue;
        } catch (error) {
          // The book's own title, under another spelling of the same letters: nothing to write.
          if (error instanceof ApiError && error.code === 'ALIAS_SAME_AS_TITLE') continue;
          throw error;
        }
        titled.add(link.language);
        found = true;
      }
      const status: TitleLinksStatus = unknown ? 'UNKNOWN' : found ? 'FOUND' : 'NONE';
      await tx.bookEdition.update({ where: { id: edition.id }, data: { titleLinksStatus: status, titleLinksCheckedAt: now } });
      return status;
    });
  }
}
