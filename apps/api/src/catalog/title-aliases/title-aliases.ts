import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { BookTitleAliasKind, BookTitleAliasSource } from '../../generated/prisma/enums.js';

type Tx = Prisma.TransactionClient;

/**
 * A book's titles in other languages (story 15-03). In binah a `Book` is a work as printed in one
 * language, so a translation sold under another title is another book: an alias names the title
 * a book was published under elsewhere, never a machine translation. Every live alias (no
 * `removedAt`) is published at once; its source sets its weight in the search (`search.service.ts`).
 * A removed alias is a tombstone: nothing writes it again.
 *
 * Everything here runs inside the caller's transaction. `createAlias` is the one entry point every
 * source writes through: the seller's field (story 15-03), and the open-data job of story 15-05.
 */

/** The open sources: they always name the record they read (CHECK BookTitleAlias_open_source_ref). */
export const OPEN_SOURCES: readonly BookTitleAliasSource[] = ['OPEN_LIBRARY', 'WIKIDATA', 'BNF'];

export type AliasInput = {
  title: string;
  /** ISO 639-1. */
  language: string;
  kind?: BookTitleAliasKind;
  source: BookTitleAliasSource;
  sourceRef?: string | null;
};

/** Who vouches for a typed alias: the copy that carries it and its shop. */
export type AliasClaim = { listingId: string; storeId: string };

/**
 * What became of an alias asked: `created`, `kept` (it existed; a claim may have been added), or
 * `tombstoned` (the admin removed it once: nothing is written, the caller's write goes on).
 */
export type AliasOutcome = { aliasId: string | null; outcome: 'created' | 'kept' | 'tombstoned' };

export const aliasSameAsTitle = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'ALIAS_SAME_AS_TITLE', 'Ce titre est déjà celui du livre.');

type BookKeys = { id: string; language: string | null; searchTitle: string; searchAuthor: string };

async function bookKeys(tx: Tx, bookId: string): Promise<BookKeys | null> {
  const [row] = await tx.$queryRaw<BookKeys[]>`
    SELECT "id", "language", "searchTitle", "searchAuthor" FROM "Book" WHERE "id" = ${bookId}::uuid`;
  return row ?? null;
}

type AliasRow = { id: string; source: BookTitleAliasSource; linkedBookId: string | null; removedAt: Date | null; searchTitle: string };

/** The alias of `bookId` in `language` whose normalised title is `searchTitle`, locked. */
async function aliasAt(tx: Tx, bookId: string, language: string, searchTitle: string): Promise<AliasRow | null> {
  const [row] = await tx.$queryRaw<AliasRow[]>`
    SELECT "id", "source", "linkedBookId", "removedAt", "searchTitle" FROM "BookTitleAlias"
    WHERE "bookId" = ${bookId}::uuid AND "language" = ${language} AND "searchTitle" = public.binah_normalise(${searchTitle})
    FOR UPDATE`;
  return row ?? null;
}

/**
 * Writes the alias `input` of the book `bookId`, with the claim `claim` when a seller typed it.
 * - Its normalised title equal to the book's own: 400 `ALIAS_SAME_AS_TITLE`.
 * - Already there and live: kept; an open source or a catalogue match lifts a `SELLER` one to its
 *   source (the claims stay, so a withdrawal never deletes what a source holds); the claim is added.
 * - Removed once by the admin: a tombstone; nothing is written (`tombstoned`).
 * - Then the catalogue match (`linkByCatalogue`): a book in the alias's language with that title
 *   and the same author is linked both ways.
 */
export async function createAlias(tx: Tx, bookId: string, input: AliasInput, claim?: AliasClaim): Promise<AliasOutcome> {
  const book = await bookKeys(tx, bookId);
  if (!book) throw new ApiError(HttpStatus.NOT_FOUND, 'BOOK_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');
  const [row] = await tx.$queryRaw<Array<{ normalised: string }>>`SELECT public.binah_normalise(${input.title}) AS "normalised"`;
  const normalised = row!.normalised;
  if (normalised === book.searchTitle) throw aliasSameAsTitle();
  let alias = await aliasAt(tx, bookId, input.language, input.title);
  if (alias?.removedAt) return { aliasId: null, outcome: 'tombstoned' };
  let outcome: AliasOutcome['outcome'] = 'kept';
  if (!alias) {
    const created = await tx.bookTitleAlias.create({
      data: {
        bookId,
        title: input.title,
        language: input.language,
        kind: input.kind ?? (input.language === book.language ? 'VARIANT' : 'TRANSLATION'),
        source: input.source,
        sourceRef: input.sourceRef ?? null,
      },
      select: { id: true },
    });
    alias = { id: created.id, source: input.source, linkedBookId: null, removedAt: null, searchTitle: normalised };
    outcome = 'created';
  } else if (alias.source === 'SELLER' && input.source !== 'SELLER') {
    await tx.bookTitleAlias.update({ where: { id: alias.id }, data: { source: input.source, sourceRef: input.sourceRef ?? null } });
  }
  if (claim)
    await tx.bookTitleAliasClaim.upsert({
      where: { aliasId_listingId: { aliasId: alias.id, listingId: claim.listingId } },
      create: { aliasId: alias.id, listingId: claim.listingId, storeId: claim.storeId },
      update: {},
    });
  if (alias.linkedBookId === null) await linkByCatalogue(tx, book, { id: alias.id, language: input.language, searchTitle: normalised });
  return { aliasId: alias.id, outcome };
}

/**
 * The catalogue match from one alias: the oldest other book in the alias's language whose own
 * title is the alias's and whose author is the alias's book's (both normalised), never on the
 * title alone. Linked both ways in the caller's transaction: the alias points at it (and, typed
 * by a seller, the catalogue now vouches for it: `CATALOGUE_MATCH`), and that book gets the
 * reverse alias (this book's title in its language), unless either was removed by the admin.
 */
async function linkByCatalogue(tx: Tx, book: BookKeys, alias: { id: string; language: string; searchTitle: string }): Promise<void> {
  if (book.language === null || book.language === alias.language) return;
  const [other] = await tx.$queryRaw<Array<{ id: string; title: string }>>`
    SELECT "id", "title" FROM "Book"
    WHERE "id" <> ${book.id}::uuid AND "language" = ${alias.language}
      AND "searchTitle" = ${alias.searchTitle} AND "searchAuthor" = ${book.searchAuthor}
    ORDER BY "createdAt", "id"
    LIMIT 1`;
  if (!other) return;
  await link(tx, { bookId: book.id, language: book.language, searchTitle: book.searchTitle, aliasId: alias.id }, other.id);
}

/**
 * Links the alias `from.aliasId` of the book `from.bookId` to the book `otherId`, and writes or
 * links the reverse alias: `otherId`'s alias in `from.language` with `from`'s own title. Nothing
 * when the reverse was removed by the admin (a tombstone also forbids the link).
 */
async function link(tx: Tx, from: { bookId: string; language: string; searchTitle: string; aliasId: string }, otherId: string): Promise<void> {
  const [own] = await tx.$queryRaw<Array<{ title: string }>>`SELECT "title" FROM "Book" WHERE "id" = ${from.bookId}::uuid`;
  const reverse = await aliasAt(tx, otherId, from.language, own!.title);
  if (reverse?.removedAt) return;
  await tx.$executeRaw`
    UPDATE "BookTitleAlias"
    SET "linkedBookId" = ${otherId}::uuid,
        "source" = CASE WHEN "source" = 'SELLER' THEN 'CATALOGUE_MATCH'::"BookTitleAliasSource" ELSE "source" END
    WHERE "id" = ${from.aliasId}::uuid`;
  if (reverse) {
    if (reverse.linkedBookId === null) await tx.bookTitleAlias.update({ where: { id: reverse.id }, data: { linkedBookId: from.bookId } });
    return;
  }
  await tx.bookTitleAlias.create({
    data: { bookId: otherId, title: own!.title, language: from.language, kind: 'TRANSLATION', source: 'CATALOGUE_MATCH', linkedBookId: from.bookId },
  });
}

/**
 * The catalogue match from a new book (called where `catalog` creates one, in its transaction):
 * every live, unlinked alias of another book that names this book's title in this book's
 * language, whose book has the same author, is linked both ways.
 */
export async function linkNewBook(tx: Tx, bookId: string): Promise<void> {
  const book = await bookKeys(tx, bookId);
  if (!book || book.language === null) return;
  const aliases = await tx.$queryRaw<Array<{ aliasId: string; bookId: string; language: string; searchTitle: string }>>`
    SELECT a."id" AS "aliasId", b."id" AS "bookId", b."language", b."searchTitle"
    FROM "BookTitleAlias" a
    JOIN "Book" b ON b."id" = a."bookId"
    WHERE a."removedAt" IS NULL AND a."linkedBookId" IS NULL
      AND a."language" = ${book.language} AND a."searchTitle" = ${book.searchTitle}
      AND b."id" <> ${bookId}::uuid AND b."searchAuthor" = ${book.searchAuthor}
      AND b."language" IS NOT NULL AND b."language" <> ${book.language}
    ORDER BY a."createdAt", a."id"
    FOR UPDATE OF a`;
  for (const alias of aliases) await link(tx, alias, bookId);
}

/**
 * A copy leaves (withdrawn or deleted, never sold out): its claims go, and a `SELLER` alias left
 * with no claim is deleted with them. An alias another source holds (an open source, a catalogue
 * match) has another source than `SELLER`, so it stays.
 */
export async function releaseClaims(tx: Tx, listingId: string): Promise<void> {
  await tx.$executeRaw`
    WITH gone AS (
      DELETE FROM "BookTitleAliasClaim" WHERE "listingId" = ${listingId}::uuid RETURNING "aliasId"
    )
    DELETE FROM "BookTitleAlias" a
    WHERE a."id" IN (SELECT "aliasId" FROM gone) AND a."source" = 'SELLER' AND a."removedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "BookTitleAliasClaim" c WHERE c."aliasId" = a."id" AND c."listingId" <> ${listingId}::uuid)`;
}

/** The other title each copy of `listingIds` carries (one per copy): its live alias claimed by it. */
export async function claimedTitles(tx: Tx, listingIds: string[]): Promise<Map<string, { title: string; language: string }>> {
  if (listingIds.length === 0) return new Map();
  const claims = await tx.bookTitleAliasClaim.findMany({
    where: { listingId: { in: listingIds }, alias: { removedAt: null } },
    orderBy: { createdAt: 'asc' },
    select: { listingId: true, alias: { select: { title: true, language: true } } },
  });
  return new Map(claims.map((claim) => [claim.listingId, claim.alias]));
}

/**
 * A seller's « Ce livre existe aussi en … sous le titre… » on the copy `claim.listingId` of the
 * book `bookId` (story 15-03): the copy's previous claims go (one other title per copy), then the
 * title is written with its claim (`createAlias`, source `SELLER`). `null`: the copy carries none.
 */
export async function setCopyOtherTitle(tx: Tx, bookId: string, claim: AliasClaim, otherTitle: { title: string; language: string } | null): Promise<void> {
  await releaseClaims(tx, claim.listingId);
  if (otherTitle === null) return;
  await createAlias(tx, bookId, { title: otherTitle.title.trim(), language: otherTitle.language, source: 'SELLER' }, claim);
}

export type AliasRemoval = { id: string; bookId: string; title: string; language: string; source: BookTitleAliasSource; linkedBookId: string | null };

/**
 * « Retirer ce titre » (the admin, from the book page): the alias becomes a tombstone (`removedAt`,
 * `removedBy`), and so does the reverse alias of the book it linked, in the caller's transaction.
 * Answers what was removed (for the journal), or null when there is no live alias `aliasId`.
 */
export async function removeAlias(tx: Tx, aliasId: string, adminId: string): Promise<{ before: AliasRemoval; reverseId: string | null; removedAt: Date } | null> {
  const [alias] = await tx.$queryRaw<AliasRemoval[]>`
    SELECT "id", "bookId", "title", "language", "source", "linkedBookId" FROM "BookTitleAlias"
    WHERE "id" = ${aliasId}::uuid AND "removedAt" IS NULL
    FOR UPDATE`;
  if (!alias) return null;
  const now = new Date();
  await tx.bookTitleAlias.update({ where: { id: alias.id }, data: { removedAt: now, removedBy: adminId } });
  let reverseId: string | null = null;
  if (alias.linkedBookId) {
    const [reverse] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "BookTitleAlias"
      WHERE "bookId" = ${alias.linkedBookId}::uuid AND "linkedBookId" = ${alias.bookId}::uuid AND "removedAt" IS NULL
      FOR UPDATE`;
    if (reverse) {
      await tx.bookTitleAlias.update({ where: { id: reverse.id }, data: { removedAt: now, removedBy: adminId } });
      reverseId = reverse.id;
    }
  }
  return { before: alias, reverseId, removedAt: now };
}

/** How many titles the form offers under the field. */
export const SUGGESTIONS_MAX = 10;

/**
 * The titles the form offers under « Ce livre existe aussi en … sous le titre… » (story 15-03) for
 * the book `bookId` in `language`: its live titles in that language first (any source), then the
 * catalogue books in that language by the same normalised author, not already offered. Empty for
 * an unknown book.
 */
export async function titleSuggestions(tx: Tx, bookId: string, language: string): Promise<Array<{ title: string; language: string; kind: 'ALIAS' | 'CATALOGUE' }>> {
  const rows = await tx.$queryRaw<Array<{ title: string; kind: 'ALIAS' | 'CATALOGUE'; searchTitle: string }>>`
    WITH me AS (SELECT "id", "searchAuthor", "searchTitle" FROM "Book" WHERE "id" = ${bookId}::uuid),
    own AS (
      SELECT a."title", 'ALIAS' AS "kind", a."searchTitle", 0 AS "o", a."createdAt"
      FROM "BookTitleAlias" a JOIN me ON a."bookId" = me."id"
      WHERE a."removedAt" IS NULL AND a."language" = ${language}
    ),
    catalogue AS (
      SELECT DISTINCT ON (b."searchTitle") b."title", 'CATALOGUE' AS "kind", b."searchTitle", 1 AS "o", b."createdAt"
      FROM "Book" b JOIN me ON b."searchAuthor" = me."searchAuthor" AND b."id" <> me."id"
      WHERE b."language" = ${language} AND b."searchTitle" <> me."searchTitle"
        AND NOT EXISTS (SELECT 1 FROM own WHERE own."searchTitle" = b."searchTitle")
        AND NOT EXISTS (
          SELECT 1 FROM "BookTitleAlias" t
          WHERE t."bookId" = me."id" AND t."language" = ${language} AND t."searchTitle" = b."searchTitle" AND t."removedAt" IS NOT NULL)
      ORDER BY b."searchTitle", b."createdAt"
    )
    SELECT "title", "kind", "searchTitle" FROM (SELECT * FROM own UNION ALL SELECT * FROM catalogue) s
    ORDER BY "o", "createdAt", "title"
    LIMIT ${SUGGESTIONS_MAX}`;
  return rows.map((row) => ({ title: row.title, language, kind: row.kind }));
}

/**
 * A book's live titles in other languages than its own, as its page shows them (story 15-03),
 * each with the linked book's slug while that book has a copy on sale. `fullWeightOnly`: only the
 * titles the search trusts fully (an open source, a catalogue match, or two shops), for the JSON-LD.
 */
export async function bookTitles(tx: Pick<Tx, '$queryRaw'>, bookId: string): Promise<Array<{ id: string; title: string; language: string; linkedSlug: string | null; fullWeight: boolean }>> {
  return tx.$queryRaw`
    SELECT a."id", a."title", a."language",
           (SELECT l."slug" FROM "Book" l WHERE l."id" = a."linkedBookId"
              AND EXISTS (SELECT 1 FROM "BookStockSummary" s WHERE s."bookId" = l."id")) AS "linkedSlug",
           (a."source" <> 'SELLER' OR (SELECT count(DISTINCT c."storeId") FROM "BookTitleAliasClaim" c WHERE c."aliasId" = a."id") >= 2) AS "fullWeight"
    FROM "BookTitleAlias" a
    JOIN "Book" b ON b."id" = a."bookId"
    WHERE a."bookId" = ${bookId}::uuid AND a."removedAt" IS NULL AND a."language" IS DISTINCT FROM b."language"
    ORDER BY a."language", a."createdAt", a."id"`;
}
