import { HttpStatus, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../../common/errors/crossed-transaction.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { BookFactsSource as FactsSourceName } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { lockIsbnFacts, printingsOfText, SUGGESTED_EDITION, toSellerEdition } from '../book-resolution.js';
import { isbn13Of } from '../isbn.js';
import type { SellerEditionDto } from '../seller-editions.dto.js';
import { referenceDecided } from '../seller-editions.service.js';
import { lockWorks } from '../works.js';
import { checkPlainText } from '../../common/text-guard/text-guard.js';
import { type Allowance, OPEN_LIBRARY_ACCOUNT_SHARES } from './account-allowance.js';
import { AccountShareSpent, type BookFacts, BookFactsSource, BookFactsUnavailable, FACT_NAMES, type FactName, type FoundFacts } from './book-facts-source.js';

/** NONE is asked again after this long (15-01's rule); FOUND never. */
export const FACTS_RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/** The whole lookup at the source, its author requests included (the spec's 8 s). */
export const FACTS_LOOKUP_DEADLINE_MS = 8_000;
/**
 * An automatic check the source could not answer (UNKNOWN) is not asked again for this ISBN before
 * this long, in this process (review round 3, P2-2): nothing is kept for an UNKNOWN, so without it
 * every catalogue lookup of the edition would ask again.
 */
export const CHECK_BACKOFF_MS = 15 * 60 * 1000;
/** At most this many ISBNs are remembered by the back-off; the expired ones go first. */
const CHECK_BACKOFF_MAX = 5_000;

export type IsbnLookupStatus = 'CATALOGUE' | 'FOUND' | 'NONE' | 'UNKNOWN';
/** Whose facts they are: an edition Binah knows, Open Library, or the owner's correction. */
export type FactsOrigin = 'CATALOGUE' | 'OPEN_LIBRARY' | 'ADMIN';

/** The studio's lookup by ISBN (`GET /v1/seller/editions/by-isbn`, without the cover). */
export type IsbnLookup = {
  isbn13: string;
  status: IsbnLookupStatus;
  source: FactsOrigin | null;
  edition: SellerEditionDto | null;
  facts: BookFacts | null;
  /** The facts with a value: the ones the studio shows read-only and the server holds. */
  locked: FactName[];
};

/** A guichet row « Fiche à corriger »: one ISBN with open reports. */
export type FactsReportRow = {
  isbn13: string;
  facts: BookFacts;
  source: FactsOrigin | null;
  /** The editions of its work (a title corrected changes them all); 0 without an edition. */
  editionsOfWork: number;
  /** The facts named wrong, each with how many shops named it. */
  fields: Array<{ field: FactName; shops: number }>;
  shops: number;
  notes: string[];
  since: Date;
};

export type FactsCorrection = {
  title: string;
  author: string;
  publisher: string | null;
  publishedYear: number | null;
  pages: number | null;
  language: string | null;
  reason: string;
};

const EMPTY: BookFacts = { title: null, author: null, publisher: null, publishedYear: null, pages: null, language: null };

const invalidIsbn = (field = 'isbn') =>
  new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_INVALID', 'Cet ISBN n’est pas valide : vérifiez ses chiffres (ISBN-10 ou ISBN-13).', [{ field, rules: ['isbn'] }]);
const factsNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'FACTS_NOT_FOUND', 'Binah ne connaît pas encore la fiche de cet ISBN.');
const sameAsOtherWork = (work: { title: string; author: string }) =>
  new ApiError(HttpStatus.CONFLICT, 'FACTS_SAME_AS_OTHER_BOOK', `« ${work.title} » de ${work.author} est déjà un autre livre du catalogue : corrigez ce titre ou cet auteur autrement.`);
/** A write whose lookup the caller's own share could not pay (review round 2, P2): retried in a minute, never written unchecked. */
const shareSpent = () => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de recherches d’ISBN cette minute : réessayez dans un instant.');
const noOpenReport = () => new ApiError(HttpStatus.NOT_FOUND, 'FACTS_REPORT_NOT_FOUND', 'Aucun signalement ouvert pour cet ISBN.');

const lockedOf = (facts: BookFacts): FactName[] => FACT_NAMES.filter((name) => facts[name] !== null);

/** Who asks: the account (its share of the source's budget) and its shop (the automatic report). */
export type LookupAsker = { accountId: string; storeId: string };

const plain = (text: string | null): boolean => text === null || checkPlainText(text, { max: Number.MAX_SAFE_INTEGER }).ok;

/**
 * A source's answer as Binah keeps it (story 15-07 review, P1): a source is edited by anyone, so a
 * title or an author holding contact details (14-02's guard) is no answer (NONE: the seller types
 * the sheet), and such a publisher is dropped. Every source, not only the Open Library adapter.
 */
export function guardedFacts(found: FoundFacts | null): FoundFacts | null {
  if (!found || !plain(found.facts.title) || !plain(found.facts.author)) return null;
  return plain(found.facts.publisher) ? found : { ...found, facts: { ...found.facts, publisher: null } };
}

/** A report's note at most (CHECK `IsbnFactsReport_note_length`). */
export const REPORT_NOTE_MAX = 300;
/**
 * The note of the automatic report (review P1): what the source says of an ISBN a shop typed first,
 * cut to the note's 300 characters (review round 2, P2: a long title and three authors passed it).
 */
export function checkNote(facts: BookFacts): string {
  const note = `Vérification automatique : la source donne « ${facts.title} » de ${facts.author}.`;
  return note.length <= REPORT_NOTE_MAX ? note : `${note.slice(0, REPORT_NOTE_MAX - 1)}…`;
}

/** The facts of an edition and its work, as the studio fills them. */
function editionFacts(edition: SellerEditionDto): BookFacts {
  return {
    title: edition.title,
    author: edition.author,
    publisher: edition.publisher,
    publishedYear: edition.publishedYear,
    pages: edition.pages,
    language: edition.language,
  };
}

type StoredFacts = Prisma.IsbnFactsGetPayload<object>;
const storedFacts = (row: StoredFacts): BookFacts => ({
  title: row.title,
  author: row.author,
  publisher: row.publisher,
  publishedYear: row.publishedYear,
  pages: row.pages,
  language: row.language,
});

/**
 * A book's own facts by ISBN (story 15-07): the catalogue first (an edition Binah knows), then what
 * a source said (`IsbnFacts`), then Open Library, within 8 s and the process's budget. FOUND is kept
 * and never asked again; NONE is asked again after 30 days; UNKNOWN (could not ask) is never kept.
 * The shops' reports (« Signaler une erreur ») and the owner's correction, once, for everyone.
 */
@Injectable()
export class IsbnFactsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IsbnFactsService.name);
  /** Each account's share of the source's budget (review P1), shared with the covers route (review round 2). */
  private readonly allowances = OPEN_LIBRARY_ACCOUNT_SHARES;
  /** ISBN → when an automatic check may run again (one running counts as asked: no second one meanwhile). */
  private readonly checkAfter = new Map<string, number>();
  /** The automatic checks still running, never awaited by the lookup they ride on (review round 3, P2-2). */
  private readonly checks = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly source: BookFactsSource,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    if (!this.source.configured) this.logger.warn('OPEN_LIBRARY_CONTACT is not set: no book facts are looked up');
  }

  /** The app closing waits for the automatic checks still running. */
  async onModuleDestroy(): Promise<void> {
    await this.checksSettled();
  }

  /** Resolves once no automatic check is running (the app closing, the tests). */
  async checksSettled(): Promise<void> {
    while (this.checks.size) await Promise.all([...this.checks]);
  }

  /** The 13 digits of a typed ISBN-10 or ISBN-13, or 400 `ISBN_INVALID`. */
  isbn13(typed: unknown): string {
    const isbn = typeof typed === 'string' && typed.length <= 32 ? isbn13Of(typed) : null;
    if (!isbn) throw invalidIsbn();
    return isbn;
  }

  /**
   * The studio's lookup of `typed`: the catalogue, then the stored facts, then Open Library, within
   * the asking account's share (`asker`). An edition a shop typed while the source could not answer
   * is checked against it later, without delaying this answer (review P1, round 3): see `startCheck`.
   */
  async lookup(typed: unknown, asker?: LookupAsker, now = new Date()): Promise<IsbnLookup> {
    return (await this.answer(this.isbn13(typed), asker, now)).lookup;
  }

  /** `lookup`, and whether an UNKNOWN came from the asker's own share being spent (review round 2, P2). */
  private async answer(isbn13: string, asker: LookupAsker | undefined, now: Date): Promise<{ lookup: IsbnLookup; shareSpent: boolean }> {
    const known = await this.catalogue(isbn13);
    if (known) {
      if (asker) this.startCheck(isbn13, known, asker, now);
      return { lookup: known, shareSpent: false };
    }
    const kept = await this.prisma.isbnFacts.findUnique({ where: { isbn: isbn13 } });
    if (kept?.status === 'FOUND') return { lookup: this.found(isbn13, kept), shareSpent: false };
    if (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < FACTS_RETRY_AFTER_MS) return { lookup: this.none(isbn13), shareSpent: false };
    const row = await this.ask(isbn13, asker && this.allowances.for(asker.accountId), now);
    if (row === 'UNKNOWN' || row === 'SHARE_SPENT') return { lookup: this.unknown(isbn13), shareSpent: row === 'SHARE_SPENT' };
    return { lookup: row.status === 'FOUND' ? this.found(isbn13, row) : this.none(isbn13), shareSpent: false };
  }

  /**
   * One question to the source, within `allowance` (the asking account's share; none: the process's
   * budget only), its answer kept; `UNKNOWN` when it could not answer, `SHARE_SPENT` when the
   * account's own share stopped it (nothing kept either way).
   */
  private async ask(isbn13: string, allowance: Allowance | undefined, now: Date): Promise<StoredFacts | 'UNKNOWN' | 'SHARE_SPENT'> {
    // Not configured: nothing sent, nothing kept (« could not ask »).
    if (!this.source.configured) return 'UNKNOWN';
    let found;
    try {
      found = await this.source.find(isbn13, AbortSignal.timeout(FACTS_LOOKUP_DEADLINE_MS), allowance);
    } catch (error) {
      if (error instanceof AccountShareSpent) return 'SHARE_SPENT';
      if (error instanceof BookFactsUnavailable) return 'UNKNOWN';
      throw error;
    }
    return this.keep(isbn13, guardedFacts(found), now);
  }

  /**
   * `checkTyped`, started and not awaited (review round 3, P2-2): the catalogue's answer never waits
   * for the source's 8 s. At most one per ISBN at a time, and none again within `CHECK_BACKOFF_MS`
   * of a source that could not answer. It never fails the lookup (review round 2, P2): a failure is logged.
   */
  private startCheck(isbn13: string, known: IsbnLookup, asker: LookupAsker, now: Date): void {
    if ((this.checkAfter.get(isbn13) ?? 0) > now.getTime()) return;
    this.remember(isbn13, Number.POSITIVE_INFINITY, now.getTime());
    const check = this.checkTyped(isbn13, known, asker, now)
      .then((asked) => (asked === 'UNKNOWN' ? this.remember(isbn13, Date.now() + CHECK_BACKOFF_MS, Date.now()) : this.checkAfter.delete(isbn13)))
      .catch((error: unknown) => {
        this.checkAfter.delete(isbn13);
        this.logger.warn(`Automatic check of ${isbn13} failed: ${error instanceof Error ? error.message : String(error)}`);
      })
      .then(() => {
        this.checks.delete(check);
      });
    this.checks.add(check);
  }

  /** Sets `isbn13`'s back-off, the expired ones dropped first, never more than `CHECK_BACKOFF_MAX` kept. */
  private remember(isbn13: string, until: number, now: number): void {
    if (this.checkAfter.size >= CHECK_BACKOFF_MAX) {
      for (const [isbn, after] of this.checkAfter) if (after <= now) this.checkAfter.delete(isbn);
      // All still running or backing off: the oldest goes.
      if (this.checkAfter.size >= CHECK_BACKOFF_MAX) this.checkAfter.delete(this.checkAfter.keys().next().value!);
    }
    this.checkAfter.set(isbn13, until);
  }

  /**
   * Review P1: an edition a shop typed (`SELLER`) whose ISBN the source was never asked about (no
   * `IsbnFacts`, or NONE past its 30 days) may have been typed while the source was down, with a
   * wrong title, and it now locks every other seller. The first lookup by another shop asks the
   * source (once kept as FOUND or NONE; after an UNKNOWN, again past `CHECK_BACKOFF_MS`); when its title or author differ (normalised), an open report « Vérification
   * automatique » reaches the guichet's « Fiche à corriger », so the owner corrects it once for
   * everyone. The catalogue's answer itself is unchanged (a correction desk after the fact).
   */
  private async checkTyped(isbn13: string, known: IsbnLookup, asker: LookupAsker, now: Date): Promise<'UNKNOWN' | void> {
    if (known.source !== 'CATALOGUE' || !known.edition) return;
    const edition = await this.prisma.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { factsSource: true, proposedByStoreId: true } });
    // The catalogue's own editions (no shop behind them) stay as they are: Open Library never asked (criterion 2).
    if (edition?.factsSource !== 'SELLER' || !edition.proposedByStoreId || edition.proposedByStoreId === asker.storeId) return;
    const kept = await this.prisma.isbnFacts.findUnique({ where: { isbn: isbn13 }, select: { status: true, checkedAt: true } });
    if (kept?.status === 'FOUND' || (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < FACTS_RETRY_AFTER_MS)) return;
    // The process's budget only (review round 2, P3): the honest asker's own share is not spent on a check it did not ask for.
    const row = await this.ask(isbn13, undefined, now);
    // Could not ask (down, slow, past the process's budget): nothing kept, the back-off holds it.
    if (row === 'UNKNOWN' || row === 'SHARE_SPENT') return 'UNKNOWN';
    if (row.status !== 'FOUND' || !row.title || !row.author) return;
    const differ: FactName[] = [];
    if (!(await this.sameText(row.title, known.edition.title))) differ.push('title');
    if (!(await this.sameText(row.author, known.edition.author))) differ.push('author');
    if (differ.length === 0) return;
    const open = await this.prisma.isbnFactsReport.findFirst({ where: { isbn: isbn13, storeId: asker.storeId, status: 'OPEN' }, select: { id: true } });
    if (open) return;
    try {
      await this.prisma.isbnFactsReport.create({ data: { isbn: isbn13, storeId: asker.storeId, reportedById: null, fields: differ, note: checkNote(storedFacts(row)) } });
    } catch (error) {
      // Another lookup of the same shop opened it meanwhile (IsbnFactsReport_one_open).
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    }
  }

  /** Whether two texts are the same once normalised as the search normalises them. */
  private async sameText(a: string, b: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ same: boolean }>>`
      SELECT public.binah_normalise(btrim(regexp_replace(${a}, '\\s+', ' ', 'g'))) = public.binah_normalise(btrim(regexp_replace(${b}, '\\s+', ' ', 'g'))) AS "same"`;
    return rows[0]?.same === true;
  }

  /**
   * Before a write transaction (publish, create, update): an ISBN no edition holds and no stored
   * answer covers is looked up now, outside the transaction, so the lock (`resolveBook`, rule 1b)
   * reads its facts inside. An invalid ISBN is left to `resolveBook` (400); UNKNOWN keeps the body,
   * except when the caller's own share stopped the lookup (review round 2, P2): 429, retried, so an
   * account cannot spend its share on purpose and then write a false title as typed.
   */
  async prepare(typed: string | null | undefined, asker: LookupAsker, now = new Date()): Promise<void> {
    const isbn13 = typeof typed === 'string' ? isbn13Of(typed) : null;
    if (!isbn13) return;
    if (await this.prisma.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { id: true } })) return;
    const kept = await this.prisma.isbnFacts.findUnique({ where: { isbn: isbn13 }, select: { status: true, checkedAt: true } });
    if (kept?.status === 'FOUND') return;
    if (kept?.status === 'NONE' && now.getTime() - kept.checkedAt.getTime() < FACTS_RETRY_AFTER_MS) return;
    if ((await this.answer(isbn13, asker, now)).shareSpent) throw shareSpent();
  }

  /**
   * « Signaler une erreur » (`POST /v1/seller/isbn-facts/:isbn/reports`): the shop `storeId` names
   * the facts it finds wrong. One open report per shop and ISBN: sending again updates it
   * (`created` false). Only for an ISBN whose facts Binah shows (an edition, or FOUND), else 404.
   */
  async report(storeId: string, userId: string, typed: unknown, fields: FactName[], note: string | null): Promise<{ created: boolean }> {
    const isbn13 = this.isbn13(typed);
    const known =
      (await this.prisma.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { id: true } })) ??
      (await this.prisma.isbnFacts.findFirst({ where: { isbn: isbn13, status: 'FOUND' }, select: { isbn: true } }));
    if (!known) throw factsNotFound();
    const unique = [...new Set(fields)];
    for (let attempt = 0; ; attempt++) {
      const open = await this.prisma.isbnFactsReport.findFirst({ where: { isbn: isbn13, storeId, status: 'OPEN' }, select: { id: true } });
      if (open) {
        await this.prisma.isbnFactsReport.update({ where: { id: open.id }, data: { fields: unique, note, reportedById: userId } });
        return { created: false };
      }
      try {
        await this.prisma.isbnFactsReport.create({ data: { isbn: isbn13, storeId, reportedById: userId, fields: unique, note } });
        return { created: true };
      } catch (error) {
        // Another tap of the same shop created it meanwhile (IsbnFactsReport_one_open): update that one.
        if (attempt === 0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
        throw error;
      }
    }
  }

  /** The guichet's rows « Fiche à corriger »: one per ISBN with open reports, the oldest first. */
  async openReports(): Promise<FactsReportRow[]> {
    const reports = await this.prisma.isbnFactsReport.findMany({
      where: { status: 'OPEN' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { isbn: true, storeId: true, fields: true, note: true, createdAt: true },
    });
    const byIsbn = new Map<string, typeof reports>();
    for (const report of reports) byIsbn.set(report.isbn, [...(byIsbn.get(report.isbn) ?? []), report]);
    const rows: FactsReportRow[] = [];
    for (const [isbn13, open] of byIsbn) {
      const now = await this.current(this.prisma, isbn13);
      const counts = new Map<FactName, number>();
      for (const report of open) for (const field of report.fields as FactName[]) counts.set(field, (counts.get(field) ?? 0) + 1);
      rows.push({
        isbn13,
        facts: now.facts,
        source: now.source,
        editionsOfWork: now.editionsOfWork,
        fields: FACT_NAMES.filter((name) => counts.has(name)).map((field) => ({ field, shops: counts.get(field)! })),
        shops: new Set(open.map((report) => report.storeId)).size,
        notes: open.map((report) => report.note).filter((note): note is string => note !== null),
        since: open[0]!.createdAt,
      });
    }
    return rows;
  }

  /**
   * « Corriger » (`PUT /v1/admin/isbn-facts/:isbn`), one transaction: the stored facts become the
   * owner's (`ADMIN`, never asked again); an edition with that ISBN takes its publisher, year and
   * pages, and its work its title, author and language (every edition of the work; the slug stays);
   * every open report is CORRECTED; one journal line `ISBN_FACTS_CORRECTED` (before, after, reason).
   */
  async correct(adminId: string, typed: unknown, correction: FactsCorrection, now = new Date()): Promise<void> {
    const isbn13 = this.isbn13(typed);
    const after: BookFacts = {
      title: correction.title,
      author: correction.author,
      publisher: correction.publisher,
      publishedYear: correction.publishedYear,
      pages: correction.pages,
      language: correction.language,
    };
    // Story 15-11: a correction moves a printing to another work; one that crosses another write of
    // that work is run again, then 409, never a 500.
    await onceMoreIfCrossed(() => this.prisma.$transaction(async (tx) => {
      const open = await this.openOf(tx, isbn13);
      // Review P2: a publish reading these facts holds their lock shared (`withSourceFacts`) while it
      // creates the edition. Taken first, exclusive, the edition such a publish made is seen and
      // corrected — even when no row was stored yet (review round 2, P3).
      await lockIsbnFacts(tx, isbn13, 'exclusive');
      const before = await this.current(tx, isbn13);
      // The works left and joined by the corrected title, locked before the first write of a "Book".
      if (before.edition) await lockWorks(tx, [before.edition.workId], { title: correction.title, author: correction.author });
      await tx.isbnFacts.upsert({
        where: { isbn: isbn13 },
        create: { isbn: isbn13, status: 'FOUND', source: 'ADMIN', ...after, checkedAt: now },
        update: { status: 'FOUND', source: 'ADMIN', ...after, checkedAt: now },
      });
      if (before.edition) {
        const twin = await this.twinOf(tx, before.edition.workId, after.title!, after.author!, after.language);
        if (twin) throw sameAsOtherWork(twin);
        await tx.bookEdition.update({
          where: { id: before.edition.id },
          data: { publisher: after.publisher, publishedYear: after.publishedYear, pages: after.pages, factsSource: 'ADMIN' },
        });
        // The slug does not change: no broken link (assumption of the plan).
        await tx.book.update({ where: { id: before.edition.workId }, data: { title: after.title!, author: after.author!, language: after.language } });
      }
      await tx.isbnFactsReport.updateMany({ where: { isbn: isbn13, status: 'OPEN' }, data: { status: 'CORRECTED', closedAt: now, closedById: adminId } });
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'ISBN_FACTS_CORRECTED',
        ...this.subject(before.edition, open),
        reason: correction.reason,
        before: { isbn: isbn13, ...before.facts },
        after: { isbn: isbn13, ...after },
      });
    }), referenceDecided);
  }

  /** « Ignorer » (`POST /v1/admin/isbn-facts/:isbn/dismiss`): every open report DISMISSED, journaled `ISBN_FACTS_REPORT_DISMISSED`. */
  async dismiss(adminId: string, typed: unknown, reason: string | null, now = new Date()): Promise<void> {
    const isbn13 = this.isbn13(typed);
    await this.prisma.$transaction(async (tx) => {
      const open = await this.openOf(tx, isbn13);
      const current = await this.current(tx, isbn13);
      await tx.isbnFactsReport.updateMany({ where: { isbn: isbn13, status: 'OPEN' }, data: { status: 'DISMISSED', closedAt: now, closedById: adminId } });
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'ISBN_FACTS_REPORT_DISMISSED',
        ...this.subject(current.edition, open),
        reason,
        after: { isbn: isbn13, reports: open.map((report) => report.id) },
      });
    });
  }

  /**
   * The printing a correction of the printing `bookId` would make a second book of, or none (review
   * P3): another one of the corrected title and author, compared as printings are grouped, in that
   * language. In another language it is the same work, printed twice (story 15-13): allowed, unless
   * either language is unknown. Only what the correction changes is compared (review round 1, P1: two
   * printings may already share a title and a language): a title or author of another book, or, for the
   * same one, another language, against the known ones alone.
   */
  private async twinOf(tx: Prisma.TransactionClient, bookId: string, title: string, author: string, language: string | null) {
    const { where } = await printingsOfText(tx, title, author);
    const [held] = await tx.$queryRaw<Array<{ language: string | null; same: boolean | null }>>(
      Prisma.sql`SELECT "language", (${where}) AS "same" FROM "Book" WHERE "id" = ${bookId}::uuid`,
    );
    const relanguaged = language !== null && language !== held?.language;
    if (held?.same && !relanguaged) return undefined;
    const clash = held?.same
      ? Prisma.sql`"language" = ${language}`
      : Prisma.sql`("language" IS NULL OR ${language}::text IS NULL OR "language" = ${language})`;
    const [twin] = await tx.$queryRaw<Array<{ title: string; author: string }>>(
      Prisma.sql`SELECT "title", "author" FROM "Book" WHERE ${where} AND "id" <> ${bookId}::uuid AND ${clash} LIMIT 1`,
    );
    return twin;
  }

  /** The open reports of an ISBN, locked `FOR UPDATE` (a correction and a dismissal never both close them), the oldest first; 404 when none. */
  private async openOf(tx: Prisma.TransactionClient, isbn13: string): Promise<Array<{ id: string }>> {
    const open = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "IsbnFactsReport" WHERE "isbn" = ${isbn13} AND "status" = 'OPEN' ORDER BY "createdAt", "id" FOR UPDATE`;
    if (open.length === 0) throw noOpenReport();
    return open;
  }

  /** The journal's subject: the edition when there is one, else the oldest open report (an ISBN is not a UUID). */
  private subject(edition: SellerEditionDto | null, open: Array<{ id: string }>) {
    return edition ? { subjectType: 'BookEdition', subjectId: edition.id } : { subjectType: 'IsbnFactsReport', subjectId: open[0]!.id };
  }

  /** What a seller typing `isbn13` sees now: the edition's facts, else the stored ones. */
  private async current(db: Prisma.TransactionClient, isbn13: string) {
    const row = await db.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { ...SUGGESTED_EDITION, factsSource: true } });
    if (row) {
      const edition = toSellerEdition(row);
      const editionsOfWork = await db.bookEdition.count({ where: { bookId: row.bookId } });
      return { edition, facts: editionFacts(edition), source: row.factsSource === 'ADMIN' ? ('ADMIN' as const) : ('CATALOGUE' as const), editionsOfWork };
    }
    const kept = await db.isbnFacts.findUnique({ where: { isbn: isbn13 } });
    const source: FactsOrigin | null = kept?.status === 'FOUND' ? (kept.source as FactsSourceName as FactsOrigin) : null;
    return { edition: null, facts: kept?.status === 'FOUND' ? storedFacts(kept) : EMPTY, source, editionsOfWork: 0 };
  }

  private async catalogue(isbn13: string): Promise<IsbnLookup | null> {
    const row = await this.prisma.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { ...SUGGESTED_EDITION, factsSource: true } });
    if (!row) return null;
    const edition = toSellerEdition(row);
    const facts = editionFacts(edition);
    // Corrected by the owner: « D'après Binah ».
    return { isbn13, status: 'CATALOGUE', source: row.factsSource === 'ADMIN' ? 'ADMIN' : 'CATALOGUE', edition, facts, locked: lockedOf(facts) };
  }

  private found(isbn13: string, row: StoredFacts): IsbnLookup {
    const facts = storedFacts(row);
    return { isbn13, status: 'FOUND', source: row.source === 'ADMIN' ? 'ADMIN' : 'OPEN_LIBRARY', edition: null, facts, locked: lockedOf(facts) };
  }

  private none(isbn13: string): IsbnLookup {
    return { isbn13, status: 'NONE', source: null, edition: null, facts: null, locked: [] };
  }

  private unknown(isbn13: string): IsbnLookup {
    return { isbn13, status: 'UNKNOWN', source: null, edition: null, facts: null, locked: [] };
  }

  /**
   * Keeps the source's answer by ISBN: one row however many sellers ask at once (upsert on the
   * ISBN). A row already FOUND (Open Library or the owner) is never replaced; NONE is refreshed.
   */
  private async keep(isbn13: string, found: Awaited<ReturnType<BookFactsSource['find']>>, now: Date): Promise<StoredFacts> {
    const f = found?.facts ?? EMPTY;
    const status = found ? 'FOUND' : 'NONE';
    const source = found ? 'OPEN_LIBRARY' : null;
    await this.prisma.$executeRaw`
      INSERT INTO "IsbnFacts" ("isbn", "status", "source", "sourceId", "title", "author", "publisher", "publishedYear", "pages", "language", "checkedAt", "updatedAt")
      VALUES (${isbn13}, ${status}::"IsbnFactsStatus", ${source}::"BookFactsSource", ${found?.sourceId ?? null}, ${f.title}, ${f.author}, ${f.publisher},
              ${f.publishedYear}::int, ${f.pages}::int, ${f.language}, ${now}, ${now})
      ON CONFLICT ("isbn") DO UPDATE SET
        "status" = EXCLUDED."status", "source" = EXCLUDED."source", "sourceId" = EXCLUDED."sourceId", "title" = EXCLUDED."title",
        "author" = EXCLUDED."author", "publisher" = EXCLUDED."publisher", "publishedYear" = EXCLUDED."publishedYear",
        "pages" = EXCLUDED."pages", "language" = EXCLUDED."language", "checkedAt" = EXCLUDED."checkedAt", "updatedAt" = EXCLUDED."updatedAt"
      WHERE "IsbnFacts"."status" = 'NONE'`;
    return this.prisma.isbnFacts.findUniqueOrThrow({ where: { isbn: isbn13 } });
  }
}
