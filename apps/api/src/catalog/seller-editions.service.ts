import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SearchQuery } from './search-query.js';
import { matches, type Normalised, normaliseQuery, rank, SEARCH_STATEMENT_TIMEOUT_MS, stoppedByTimeout } from './search.service.js';
import type { SellerEditionDto } from './seller-editions.dto.js';

/** Editions « Quel livre ? » shows at most (story 04-02). */
export const SELLER_EDITIONS_MAX = 10;

/**
 * What a copy needs of its edition: its work, for the listing's composite key and the link to the
 * book page, and whether it waits for Binah Shelf (`waitingReview`: the edition or its work is
 * not approved yet; its published copies wait « En attente de vérification », story 04-04).
 */
export type EditionOfWork = { editionId: string; bookId: string; bookSlug: string; title: string; waitingReview: boolean };

/**
 * The references a seller of the shop `storeId` may see (story 04-04, decided by the human on
 * 02/12/2026): an approved edition of an approved work, or a pending one their own shop
 * proposed. Another shop's pending reference, and any refused one, never. Read from `e`
 * (BookEdition) and `b` (Book).
 */
export function visibleToShop(storeId: string): Prisma.Sql {
  return Prisma.sql`((e."status" = 'APPROVED'::"ReferenceStatus" AND b."status" = 'APPROVED'::"ReferenceStatus")
    OR (e."status" = 'PENDING_REVIEW'::"ReferenceStatus" AND e."proposedByStoreId" = ${storeId}::uuid))`;
}

/** The same rule for Prisma's client: `where` of a BookEdition. */
export function visibleEditionWhere(storeId: string): Prisma.BookEditionWhereInput {
  return {
    OR: [
      { status: 'APPROVED', book: { status: 'APPROVED' } },
      { status: 'PENDING_REVIEW', proposedByStoreId: storeId },
    ],
  };
}

/**
 * The catalogue as a seller sees it (story 04-02): every edition they may see (`visibleToShop`),
 * in stock anywhere or not. Found as readers find books (title, author, publisher, ISBN; 06-01's
 * normalisation, the same matching as the search), never through the copies; an ISBN also finds
 * the caller's own pending edition directly (a pending edition is not in the search text, story
 * 04-04). Reads only Book and BookEdition.
 */
@Injectable()
export class SellerEditionsService {
  /** Overridable by a test. */
  statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Up to SELLER_EDITIONS_MAX editions of the works `query` matches: an ISBN's own edition
   * first, then the search's rank (exact title, title, author, the rest), then by title and
   * the newest edition. Every value a bound parameter.
   */
  async find(query: SearchQuery, storeId: string): Promise<SellerEditionDto[]> {
    try {
      const normalised = await normaliseQuery(this.prisma, query);
      // An ISBN: its own edition first. Words: the search's rank. (Never a bare integer: ORDER BY reads it as a column's position.)
      const first = query.kind === 'isbn' ? Prisma.sql`CASE WHEN e."isbn" = ${query.digits} THEN 0 ELSE 1 END` : rank(query, normalised);
      const [, rows] = await this.prisma.$transaction([
        this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<SellerEditionDto[]>(Prisma.sql`
          SELECT e."id", b."id" AS "workId", b."title", b."author", e."publisher", e."format", e."publishedYear", e."isbn",
                 e."status"::text AS "status"
          FROM "Book" b
          JOIN "BookEdition" e ON e."bookId" = b."id"
          WHERE ${found(query, normalised, storeId)} AND ${visibleToShop(storeId)}
          ORDER BY ${first}, b."title", e."publishedYear" DESC NULLS LAST, e."id"
          LIMIT ${SELLER_EDITIONS_MAX}`),
      ]);
      return rows;
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SEARCH_TOO_SLOW', 'La recherche a pris trop de temps. Essayez des mots plus précis.');
      throw error;
    }
  }

  /** The desk's merge picker (story 04-05): the approved editions of approved works `query` finds, as `find` ranks them. */
  findApproved(query: SearchQuery): Promise<SellerEditionDto[]> {
    return this.find(query, NO_SHOP);
  }
}

/** No shop has this id (the nil UUID): the references it may see are the approved ones only. */
const NO_SHOP = '00000000-0000-0000-0000-000000000000';

/**
 * The works `query` finds, read from `b`: the search's matching, plus, for an ISBN, the work of
 * the caller's own pending edition holding it (a pending edition is not in the search text, so
 * its own shop finds it here). Only its own: another shop's pending « autre édition » would
 * otherwise tie that ISBN to its approved work (review 04-04, P2). An approved edition's ISBN is
 * in the search text already. Two index lookups, never an OR across the join.
 */
function found(query: SearchQuery, normalised: Normalised, storeId: string): Prisma.Sql {
  if (query.kind !== 'isbn') return matches(query, normalised);
  return Prisma.sql`b."id" IN (SELECT b."id" FROM "Book" b WHERE ${matches(query, normalised)}
    UNION ALL SELECT x."bookId" FROM "BookEdition" x
      WHERE x."isbn" = ${query.digits} AND x."status" = 'PENDING_REVIEW'::"ReferenceStatus" AND x."proposedByStoreId" = ${storeId}::uuid)`;
}

/** A copy's edition, decided by the desk between the seller's search and their « Publier » (review 04-05, P2-3). */
export const referenceDecided = () =>
  new ApiError(HttpStatus.CONFLICT, 'REFERENCE_DECIDED', 'Binah Shelf vient de traiter la fiche de ce livre : cherchez-le à nouveau pour y ajouter votre exemplaire.');

/**
 * The edition `editionId` and its work when the shop `storeId` may list a copy of it (it may see
 * it: `visibleEditionWhere`), read inside the transaction `tx`; else null, as for an unknown one.
 * A pending reference (its own shop's, 04-04) is then locked `FOR KEY SHARE` and read again: a
 * desk decision holds it `FOR UPDATE`, so the copy is written either before the decision (which
 * then drafts or moves it) or after it, on what it became: approved, or moved under an approved
 * work. Refused or merged away meanwhile: 409 `REFERENCE_DECIDED`, never a copy on a refused one.
 */
export async function editionOfWork(tx: Pick<Prisma.TransactionClient, 'bookEdition' | '$queryRaw'>, editionId: string, storeId: string): Promise<EditionOfWork | null> {
  const read = () =>
    tx.bookEdition.findFirst({
      where: { id: editionId, ...visibleEditionWhere(storeId) },
      select: { id: true, bookId: true, status: true, book: { select: { slug: true, title: true, status: true } } },
    });
  const edition = await read();
  if (!edition) return null;
  const seen = toEditionOfWork(edition);
  if (!seen.waitingReview) return seen;
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR KEY SHARE`;
  const now = await read();
  if (!now) throw referenceDecided();
  return toEditionOfWork(now);
}

/**
 * Before a draft changes edition (story 04-06), the references it leaves and joins, locked in
 * the order the desk takes them (04-05: the edition, then the works), never after the copy: the
 * editions `editionIds` `FOR KEY SHARE` in id order, then their works `FOR KEY SHARE` in id order.
 * A desk decision holds its edition `FOR UPDATE`, so it comes wholly before the change (which then
 * reads the copy where the decision moved it) or wholly after it (the copy has left its
 * edition). An edition merged away meanwhile has no row to lock: the caller sees its copy moved
 * (review 04-06, P2-2).
 */
export async function lockReferences(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, editionIds: string[]): Promise<void> {
  const ids = [...new Set(editionIds)].sort();
  const editions = await tx.$queryRaw<Array<{ bookId: string }>>`
    SELECT "bookId" FROM "BookEdition" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR KEY SHARE`;
  const works = [...new Set(editions.map((edition) => edition.bookId))].sort();
  if (works.length) await tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ANY(${works}::uuid[]) ORDER BY "id" FOR KEY SHARE`;
}

/** An edition row (with its work) as a copy needs it. */
export function toEditionOfWork(edition: {
  id: string;
  bookId: string;
  status: string;
  book: { slug: string; title: string; status: string };
}): EditionOfWork {
  return {
    editionId: edition.id,
    bookId: edition.bookId,
    bookSlug: edition.book.slug,
    title: edition.book.title,
    waitingReview: edition.status !== 'APPROVED' || edition.book.status !== 'APPROVED',
  };
}

/** A copy's own edition, as « Remettre en ligne » / « Publier » needs it (story 04-06). */
export type EditionToPublish = { kind: 'refused' } | { kind: 'publishable'; waitingReview: boolean };

/**
 * Whether a copy of the edition `editionId` may be published again (story 04-06), read inside
 * `tx`: refused (the edition or its work), or gone (merged away meanwhile): `refused`; else
 * publishable, `waitingReview` while it or its work is not approved yet. A reference still
 * pending is any shop's here (a copy attached to another shop's proposal under review, 04-04
 * `ISBN_UNDER_REVIEW`, waits with it). A pending one is locked `FOR KEY SHARE` and read again, as
 * in `editionOfWork`: a desk decision then comes wholly before or after. Called before the copy's
 * own row is locked, as the desk locks the edition before its copies.
 */
export async function editionToPublish(tx: Pick<Prisma.TransactionClient, 'bookEdition' | '$queryRaw'>, editionId: string): Promise<EditionToPublish> {
  const read = () => tx.bookEdition.findUnique({ where: { id: editionId }, select: { status: true, book: { select: { status: true } } } });
  let edition = await read();
  const decide = (row: typeof edition): EditionToPublish => {
    if (!row || row.status === 'REFUSED' || row.book.status === 'REFUSED') return { kind: 'refused' };
    return { kind: 'publishable', waitingReview: row.status !== 'APPROVED' || row.book.status !== 'APPROVED' };
  };
  const seen = decide(edition);
  if (seen.kind === 'refused' || !seen.waitingReview) return seen;
  await tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${editionId}::uuid FOR KEY SHARE`;
  edition = await read();
  return decide(edition);
}
