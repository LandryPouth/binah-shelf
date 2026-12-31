import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, reportCronError, withCronLock } from '../../common/cron-lock.js';
import { ApiError } from '../../common/errors/api-error.js';
import { checkPlainText } from '../../common/text-guard/text-guard.js';
import type { TitleLinksStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { createAlias } from '../title-aliases/title-aliases.js';
import { lockWorks } from '../works.js';
import { capPerLanguage, type SureLink, TITLE_MAX } from './sure-links.js';
import { InvalidIsbn, TITLE_LINK_SOURCES, type TitleLinkSource } from './title-link-source.js';

/** The job's name in the scheduler, so a test can see it is registered (and stop it). */
export const TITLE_LINKS_JOB = 'title-links';
/** A lookup with no sure link is looked up again after this long. */
export const TITLE_LINKS_RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Editions looked up per run, every 2 minutes: 3 Open Library requests each at most (4 for a merged
 * record), so 6 to 8 a run, within the half of the process's 15 a minute the job may take
 * (`OpenLibraryBudget.take(…, 'half')`); the sellers' cover lookups keep the rest (review round 1,
 * P2-1). What is left waits for the next run.
 */
export const TITLE_LINKS_BATCH = 2;
/**
 * An edition that could not be looked up is tried again at the next run (criterion 4); past a
 * second failure in a row it waits 2^(attempts - 1) minutes, at most a day (review round 1, P3-4).
 */
export const TITLE_LINKS_BACKOFF_MAX_MINUTES = 24 * 60;
const TIMEOUT_MS = 4 * 60_000;
const MIN_HOLD_MS = 30_000;
/** No edition is started this close to the lock's bound. */
const DEADLINE_MARGIN_MS = 60_000;

type DueEdition = { id: string; isbn: string; bookId: string; language: string | null; title: string };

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

  /**
   * One run over the editions due at `now`, at most `batch`, none started past `deadline` (epoch
   * ms). Due: queued ones, ones that could not be looked up once their wait is over (none after one
   * failure, then 2^(attempts - 1) minutes, at most a day), and `NONE` ones 30 days after their lookup. Fair (review round 1,
   * P2-2): one slot goes to the oldest dated one (a retry or a 30-day look again), the rest turn by
   * turn across the shops that proposed the editions, so one shop's flood never starves another's.
   * One edition that fails is set aside and the run goes on (P3-2).
   */
  async runOnce(now = new Date(), batch = TITLE_LINKS_BATCH, deadline = Number.POSITIVE_INFINITY): Promise<TitleLinksRun> {
    const run: TitleLinksRun = { looked: 0, found: 0, none: 0, unknown: 0 };
    if (!this.configured) return run;
    const due = await this.prisma.$queryRaw<DueEdition[]>`
      WITH due AS (
        SELECT e."id", e."isbn", e."bookId", b."language", b."title", e."titleLinksCheckedAt" AS "at", e."createdAt",
          ROW_NUMBER() OVER (PARTITION BY e."proposedByStoreId" ORDER BY e."titleLinksCheckedAt" ASC NULLS FIRST, e."createdAt", e."id") AS "turn"
        FROM "BookEdition" e JOIN "Book" b ON b."id" = e."bookId"
        WHERE e."isbn" IS NOT NULL
          AND ((e."titleLinksStatus" = 'UNKNOWN'
                AND (e."titleLinksCheckedAt" IS NULL
                  OR e."titleLinksCheckedAt" + make_interval(mins => CASE WHEN e."titleLinksAttempts" <= 1 THEN 0
                    ELSE LEAST(power(2, LEAST(e."titleLinksAttempts" - 1, 11))::int, ${TITLE_LINKS_BACKOFF_MAX_MINUTES}::int) END) <= ${now}))
            OR (e."titleLinksStatus" = 'NONE' AND e."titleLinksCheckedAt" <= ${new Date(now.getTime() - TITLE_LINKS_RETRY_AFTER_MS)}))
      )
      SELECT "id", "isbn", "bookId", "language", "title" FROM due
      ORDER BY COALESCE("id" = (SELECT "id" FROM due WHERE "at" IS NOT NULL ORDER BY "at", "createdAt", "id" LIMIT 1), false) DESC,
        "turn", "at" ASC NULLS FIRST, "createdAt", "id"
      LIMIT ${batch}`;
    for (const edition of due) {
      if (Date.now() >= deadline) break;
      let status: TitleLinksStatus | null;
      try {
        status = await this.lookUp(edition, now, deadline);
      } catch (error) {
        // One edition that cannot be written never blocks the others: it waits, and is reported.
        reportCronError(error, CRON_LOCK.TITLE_LINKS);
        this.logger.error(`Title links: edition ${edition.id} set aside: ${error instanceof Error ? error.name : 'error'}`);
        status = await this.setAside(edition, now);
      }
      if (status) {
        run.looked++;
        run[status === 'FOUND' ? 'found' : status === 'NONE' ? 'none' : 'unknown']++;
      }
    }
    return run;
  }

  /** Asks each source about `edition`, then writes what they hold. */
  private async lookUp(edition: DueEdition, now: Date, deadline: number): Promise<TitleLinksStatus | null> {
    const signal = Number.isFinite(deadline) ? AbortSignal.timeout(Math.max(1, deadline - Date.now())) : undefined;
    const links: SureLink[] = [];
    let unknown = false;
    for (const source of this.sources) {
      let answer: SureLink[] | 'UNKNOWN';
      try {
        answer = await source.linksFor(edition.isbn, { language: edition.language, title: edition.title }, signal);
      } catch (error) {
        // An ISBN of the catalogue whose check digit is wrong is never sent: nothing to find.
        if (error instanceof InvalidIsbn) answer = [];
        else {
          // Anything else is a fault (P3-3): reported, and the edition tried again later, never NONE.
          reportCronError(error, CRON_LOCK.TITLE_LINKS);
          answer = 'UNKNOWN';
        }
      }
      if (answer === 'UNKNOWN') unknown = true;
      else links.push(...answer);
    }
    return this.write(edition, capPerLanguage(links), unknown, now);
  }

  /** An edition whose write failed: `UNKNOWN`, dated, one more attempt, so it waits its turn again. */
  private async setAside(edition: DueEdition, now: Date): Promise<TitleLinksStatus | null> {
    try {
      const updated = await this.prisma.bookEdition.updateMany({
        where: { id: edition.id, isbn: edition.isbn },
        data: { titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: now, titleLinksAttempts: { increment: 1 } },
      });
      return updated.count > 0 ? 'UNKNOWN' : null;
    } catch (error) {
      reportCronError(error, CRON_LOCK.TITLE_LINKS);
      return null;
    }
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
      // The work's key before any title (the one lock order): a title written may pair two books.
      await lockWorks(tx, [edition.bookId]);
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
      await tx.bookEdition.update({
        where: { id: edition.id },
        data: { titleLinksStatus: status, titleLinksCheckedAt: now, titleLinksAttempts: status === 'UNKNOWN' ? { increment: 1 } : 0 },
      });
      return status;
    });
  }
}
