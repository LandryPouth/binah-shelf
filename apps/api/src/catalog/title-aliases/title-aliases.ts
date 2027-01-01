import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { BookTitleAliasKind, BookTitleAliasSource } from '../../generated/prisma/enums.js';
import { booksOfWork, lockWorks, sameWork } from '../works.js';

type Tx = Prisma.TransactionClient;

/**
 * A book's titles in other languages (story 15-03). In binah a `Book` is a work as printed in one
 * language, so a translation sold under another title is another book: an alias names the title
 * a book was published under elsewhere, never a machine translation. Every live alias (no
 * `removedAt`) is published at once; its source sets its weight in the search (`search.service.ts`).
 * A removed alias is a tombstone: nothing but the owner's join writes it again. Since story 15-11 it
 * holds for every printing of the book's work (one title and author in several languages), and the
 * book's page shows the titles of all of them.
 * Since story 15-12 a sure link between a French and an English title also makes their two books one
 * work (the database pairs them, migration 20261231213200_one_book_two_titles); removing such a
 * title separates them, until the owner joins them again.
 *
 * Everything here runs inside the caller's transaction. `createAlias` is the entry point every
 * source writes through: the seller's field (story 15-03), and the open-data job of story 15-05.
 * The owner's link between two titles (story 15-16, `linkTitles`) writes its own rows: it alone
 * lifts a removal.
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

/** A seller's other title in the book's own language: it would match the search unseen (no line, no removal button). */
export const aliasSameLanguage = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'ALIAS_SAME_LANGUAGE', 'Ce titre doit être dans une autre langue que celle du livre.');

/**
 * Who vouches for an alias, read at query time (review of 15-03), over the alias row `a`:
 * - **shops**: distinct approved shops whose **published** copy claims it (a draft, a withdrawn copy
 *   or a shop no longer approved vouches for nothing);
 * - **linked**: the catalogue match holds (`aliasLinkHolds`).
 * An alias is **live** (matched, shown) when an open source wrote it, when it is linked, or when one
 * shop vouches for it; it is **full weight** when an open source wrote it, when it is linked, or when
 * two shops vouch for it. A title never lives in its own book's language unless an open source (or
 * the owner) wrote it (review round 2: a book's language can change after its titles were typed). Never written into
 * the row: the weight follows the copies.
 */
export type AliasVouching = { shops: Prisma.Sql; linked: Prisma.Sql; otherLanguage?: Prisma.Sql };

/**
 * The book `col` stands apart from the shops that took part in the link of the alias row `t`
 * (reviews rounds 2 and 3): it has a catalogue edition (no shop proposed it), or a published copy
 * (any quantity: a sold-out book keeps its titles) in an approved shop that never took part. Taking
 * part is for good: a shop that ever vouched for either side of the link (`BookTitleAliasVoucher`,
 * kept when its claim goes: a dropped claim, a withdrawal or a republish change nothing), or that
 * proposed an edition of either book (its own sheet). One shop alone can never make a link hold.
 *
 * `OFFSET 0` changes no answer: it keeps one index probe per link. Without it Postgres hashes every
 * edition of the catalogue, twice, for each search that meets a link (story 15-11, « Speed »).
 */
function standsApart(col: Prisma.Sql, t: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(EXISTS (SELECT 1 FROM "BookEdition" se WHERE se."bookId" = ${col} AND se."proposedByStoreId" IS NULL OFFSET 0)
    OR EXISTS (SELECT 1 FROM "Listing" sl JOIN "Store" ss ON ss."id" = sl."storeId" AND ss."status" = 'APPROVED'
      WHERE sl."bookId" = ${col} AND sl."status" = 'PUBLISHED'
        AND NOT EXISTS (SELECT 1 FROM "BookTitleAliasVoucher" sv JOIN "BookTitleAlias" sr ON sr."id" = sv."aliasId"
          WHERE sv."storeId" = sl."storeId"
            AND (sr."id" = ${t}."id" OR (sr."bookId" = ${t}."linkedBookId" AND sr."linkedBookId" = ${t}."bookId")))
        AND NOT EXISTS (SELECT 1 FROM "BookEdition" pe
          WHERE pe."proposedByStoreId" = sl."storeId" AND pe."bookId" IN (${t}."bookId", ${t}."linkedBookId"))))`;
}

/**
 * `linked` of the alias row `a`: it names another book (the link survives a sell-out, not a deleted
 * book: `ON DELETE SET NULL`), and both books stand apart from the shops that typed the link.
 */
export function aliasLinkHolds(a: string): Prisma.Sql {
  const t = Prisma.raw(`"${a}"`);
  // CASE: the subqueries run only for a title that names another book (most name none).
  return Prisma.sql`(CASE WHEN ${t}."linkedBookId" IS NULL THEN FALSE
    ELSE ${standsApart(Prisma.sql`${t}."bookId"`, t)} AND ${standsApart(Prisma.sql`${t}."linkedBookId"`, t)} END)`;
}

/** The vouching shops of each alias of the table `from` (a CTE of candidates), for many aliases at once: `"aliasId"`, `"shops"`. */
export function aliasShopsOf(from: string): Prisma.Sql {
  const f = Prisma.raw(`"${from}"`);
  return Prisma.sql`SELECT c."aliasId", count(DISTINCT c."storeId")::int AS "shops"
    FROM "BookTitleAliasClaim" c
    JOIN ${f} ON ${f}."id" = c."aliasId"
    JOIN "Listing" vl ON vl."id" = c."listingId" AND vl."status" = 'PUBLISHED'
    JOIN "Store" vs ON vs."id" = c."storeId" AND vs."status" = 'APPROVED'
    GROUP BY c."aliasId"`;
}

/** The vouching of the one alias row `a`, as subqueries (a book page, a form: few rows). */
function aliasVouching(a: string): AliasVouching {
  const t = Prisma.raw(`"${a}"`);
  return {
    shops: Prisma.sql`(SELECT count(DISTINCT c."storeId") FROM "BookTitleAliasClaim" c
      JOIN "Listing" vl ON vl."id" = c."listingId" AND vl."status" = 'PUBLISHED'
      JOIN "Store" vs ON vs."id" = c."storeId" AND vs."status" = 'APPROVED'
      WHERE c."aliasId" = ${t}."id")`,
    linked: aliasLinkHolds(a),
  };
}

/** The sources that are sure by themselves: the open ones, and the owner (story 15-16 writes it). Live and of full weight. */
const SURE_SOURCE_SQL = Prisma.sql`('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF')`;

/**
 * SQL: the alias row `a` is live (not removed, in another language than its book unless an open
 * source wrote it, and vouched for). The one rule; `v` given by a caller that counted many at once
 * (`otherLanguage`: that caller read the book's language already).
 */
export function aliasIsLive(a: string, v: AliasVouching = aliasVouching(a)): Prisma.Sql {
  const t = Prisma.raw(`"${a}"`);
  return Prisma.sql`(${t}."removedAt" IS NULL
    AND (${t}."source" IN ${SURE_SOURCE_SQL} OR ${v.otherLanguage ?? Prisma.sql`NOT EXISTS (SELECT 1 FROM "Book" lb WHERE lb."id" = ${t}."bookId" AND lb."language" = ${t}."language")`})
    AND (${t}."source" IN ${SURE_SOURCE_SQL} OR ${v.linked} OR ${v.shops} >= 1))`;
}

/** SQL: the live alias row `a` weighs fully in the search. */
export function aliasIsFull(a: string, v: AliasVouching = aliasVouching(a)): Prisma.Sql {
  const t = Prisma.raw(`"${a}"`);
  return Prisma.sql`(${t}."source" IN ${SURE_SOURCE_SQL} OR ${v.linked} OR ${v.shops} >= 2)`;
}

/**
 * The « same letters » of a normalised title (reviews rounds 2 and 3): spaces and punctuation
 * dropped, look-alike digits read as letters (0→o, 1→l, 3→e, 5→s). « House boy », « Houseb0y » and
 * « House-boy » share the letters of « Houseboy »; « The Little Prince » does not share those of
 * « The Little Prince best price ».
 */
function sameLetters(normalised: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(regexp_replace(${normalised}, '[^[:alnum:]]', '', 'g'), '0135', 'oles')`;
}

/**
 * A seller's title the admin removed from `bookId`'s work under another spelling (review rounds 2 and 3):
 * the same letters (`sameLetters`). Never by likeness: a removed decorated title (« … best price »)
 * must not block the real one. An open source is trusted with its exact titles only (`tombstoned`).
 */
async function nearTombstone(tx: Tx, bookId: string, normalised: string): Promise<boolean> {
  const [row] = await tx.$queryRaw<Array<{ near: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM "BookTitleAlias"
      WHERE "bookId" IN (${booksOfWork(bookId)}) AND "removedAt" IS NOT NULL
        AND ${sameLetters(Prisma.sql`"searchTitle"`)} = ${sameLetters(Prisma.sql`${normalised}`)}) AS "near"`;
  return row!.near;
}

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
 * The admin removed this title from `bookId`'s work once (a tombstone holds for every printing), or
 * separated the two (story 15-12): a printing of that title, by the same author, has a removed alias
 * naming this book's title in this book's language. In any language, unless `language`: an open
 * source's link is refused only by a removal in its own language (a « Houseboy » removed as German
 * leaves the English one).
 */
async function tombstoned(tx: Tx, bookId: string, title: string, language: string | null = null): Promise<boolean> {
  const [row] = await tx.$queryRaw<Array<{ removed: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM "BookTitleAlias"
        WHERE "bookId" IN (${booksOfWork(bookId)}) AND "searchTitle" = public.binah_normalise(${title}) AND "removedAt" IS NOT NULL
          AND (${language}::text IS NULL OR "language" = ${language}))
      OR EXISTS (SELECT 1 FROM "Book" me
        JOIN "Book" p ON p."workKey" = public.binah_work_key(${title}, me."author") AND p."workKey" <> me."workKey"
        JOIN "BookTitleAlias" r ON r."bookId" = p."id" AND r."removedAt" IS NOT NULL AND r."language" = me."language"
          AND public.binah_work_key(r."title", p."author") = me."workKey"
        WHERE me."id" = ${bookId}::uuid AND (${language}::text IS NULL OR p."language" = ${language})) AS "removed"`;
  return row!.removed;
}

/**
 * Writes the alias `input` of the book `bookId`, with the claim `claim` when a seller typed it.
 * - Its normalised title equal to the book's own: 400 `ALIAS_SAME_AS_TITLE`.
 * - Already there and live: kept; an open source lifts a `SELLER` or a `CATALOGUE_MATCH` one to its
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
  if (input.source === 'SELLER' && input.language === book.language) throw aliasSameLanguage();
  if (await tombstoned(tx, bookId, input.title, OPEN_SOURCES.includes(input.source) ? input.language : null)) return { aliasId: null, outcome: 'tombstoned' };
  if (input.source === 'SELLER' && (await nearTombstone(tx, bookId, normalised))) return { aliasId: null, outcome: 'tombstoned' };
  let alias = await aliasAt(tx, bookId, input.language, input.title);
  let outcome: AliasOutcome['outcome'] = 'kept';
  if (!alias) {
    // Two shops typing one new title at once: the second insert waits for the first, then finds it.
    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "kind", "source", "sourceRef")
      VALUES (gen_random_uuid(), ${bookId}::uuid, ${input.title}, ${input.language},
        ${input.kind ?? (input.language === book.language ? 'VARIANT' : 'TRANSLATION')}::"BookTitleAliasKind",
        ${input.source}::"BookTitleAliasSource", ${input.sourceRef ?? null})
      ON CONFLICT ("bookId", "language", "searchTitle") DO NOTHING
      RETURNING "id"`;
    if (inserted[0]) {
      alias = { id: inserted[0].id, source: input.source, linkedBookId: null, removedAt: null, searchTitle: normalised };
      outcome = 'created';
    } else {
      alias = await aliasAt(tx, bookId, input.language, input.title);
      if (!alias || alias.removedAt) return { aliasId: null, outcome: 'tombstoned' };
    }
  }
  // A catalogue match too: the reverse of a title a shop typed first is one, and an open source's answer for it must count (story 15-12).
  if (outcome === 'kept' && (alias.source === 'SELLER' || alias.source === 'CATALOGUE_MATCH') && OPEN_SOURCES.includes(input.source)) {
    // Its date is the day the source made it sure (story 15-12: between two links, the one sure first).
    await tx.bookTitleAlias.update({ where: { id: alias.id }, data: { source: input.source, sourceRef: input.sourceRef ?? null, createdAt: new Date() } });
  }
  if (claim) {
    await tx.bookTitleAliasClaim.upsert({
      where: { aliasId_listingId: { aliasId: alias.id, listingId: claim.listingId } },
      create: { aliasId: alias.id, listingId: claim.listingId, storeId: claim.storeId },
      update: {},
    });
    // For good: the shop took part in this title, whatever becomes of its claim (`standsApart`). Its vote
    // for a pair (`publishedAt`) only once a published copy carries it (story 15-12, `vouchPublished`).
    await tx.$executeRaw`
      INSERT INTO "BookTitleAliasVoucher" ("aliasId", "storeId", "publishedAt")
      SELECT ${alias.id}::uuid, ${claim.storeId}::uuid, CASE WHEN "status" = 'PUBLISHED' THEN CURRENT_TIMESTAMP END
      FROM "Listing" WHERE "id" = ${claim.listingId}::uuid
      ON CONFLICT ("aliasId", "storeId") DO UPDATE SET "publishedAt" = EXCLUDED."publishedAt"
      WHERE "BookTitleAliasVoucher"."publishedAt" IS NULL AND EXCLUDED."publishedAt" IS NOT NULL`;
  }
  if (alias.linkedBookId === null) await linkByCatalogue(tx, book, { id: alias.id, language: input.language, searchTitle: normalised });
  return { aliasId: alias.id, outcome };
}

/**
 * The catalogue match from one alias: the oldest other book in the alias's language whose own
 * title is the alias's and whose author is the alias's book's (both normalised), never on the
 * title alone. Linked both ways in the caller's transaction: the alias points at it, and that book
 * gets the reverse alias (this book's title in its language, `CATALOGUE_MATCH`), unless either was
 * removed by the admin. The source of the alias is never rewritten: its weight is read at query
 * time, and holds while both books stand apart from the shops that typed it (`aliasLinkHolds`).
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
  if (await tombstoned(tx, otherId, own!.title)) return;
  const reverse = await aliasAt(tx, otherId, from.language, own!.title);
  await tx.$executeRaw`UPDATE "BookTitleAlias" SET "linkedBookId" = ${otherId}::uuid WHERE "id" = ${from.aliasId}::uuid`;
  if (reverse) {
    if (reverse.linkedBookId === null) await tx.bookTitleAlias.update({ where: { id: reverse.id }, data: { linkedBookId: from.bookId } });
    return;
  }
  await tx.$executeRaw`
    INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "kind", "source", "linkedBookId")
    VALUES (gen_random_uuid(), ${otherId}::uuid, ${own!.title}, ${from.language}, 'TRANSLATION', 'CATALOGUE_MATCH', ${from.bookId}::uuid)
    ON CONFLICT ("bookId", "language", "searchTitle") DO UPDATE SET "linkedBookId" = COALESCE("BookTitleAlias"."linkedBookId", EXCLUDED."linkedBookId")`;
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
 * The copy `listingId` of the book `bookId` has just been published (story 15-12): the titles typed
 * on it while it was a draft now have its shop's vote, which may make a pair. Every path that
 * publishes a copy already written calls this; a title typed on a published copy votes at once.
 */
export async function vouchPublished(tx: Tx, listingId: string, bookId: string): Promise<void> {
  const unvoted = Prisma.sql`c."listingId" = ${listingId}::uuid AND v."aliasId" = c."aliasId" AND v."storeId" = c."storeId" AND v."publishedAt" IS NULL`;
  const [waiting] = await tx.$queryRaw<Array<{ found: number }>>`
    SELECT 1 AS "found" FROM "BookTitleAliasClaim" c, "BookTitleAliasVoucher" v WHERE ${unvoted} LIMIT 1`;
  if (!waiting) return;
  // The work's key before any voucher (the one lock order): the vote may pair two titles.
  await lockWorks(tx, [bookId]);
  await tx.$executeRaw`UPDATE "BookTitleAliasVoucher" v SET "publishedAt" = CURRENT_TIMESTAMP FROM "BookTitleAliasClaim" c WHERE ${unvoted}`;
}

/**
 * A copy leaves (withdrawn or deleted, never sold out): its claims go, and a `SELLER` alias left
 * with no claim and no link is deleted with them, unless it may hold a pair (story 15-12: two shops
 * voted for its link, counted over both directions, or it names the other title of its own work). An alias another source holds (an open source, a
 * catalogue match) has another source than `SELLER`, and a linked one is held by its link: they stay.
 * Each alias is locked before its claims are counted, in a statement of its own: a shop claiming it
 * at that instant (which locks it first, `aliasAt`) is then seen, never deleted under it.
 */
export async function releaseClaims(tx: Tx, listingId: string): Promise<void> {
  const gone = await tx.$queryRaw<Array<{ aliasId: string }>>`
    DELETE FROM "BookTitleAliasClaim" WHERE "listingId" = ${listingId}::uuid RETURNING "aliasId"`;
  if (gone.length === 0) return;
  const ids = gone.map((row) => row.aliasId);
  await tx.$queryRaw`SELECT 1 FROM "BookTitleAlias" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
  await tx.$executeRaw`
    DELETE FROM "BookTitleAlias" a
    WHERE a."id" = ANY(${ids}::uuid[]) AND a."source" = 'SELLER' AND a."removedAt" IS NULL AND a."linkedBookId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "BookTitleAliasClaim" c WHERE c."aliasId" = a."id")
      -- Kept while it may hold a pair: the catalogue has a book of that title, and two shops typed the link
      -- (on either book), or the two are one work now (an alias a source once gave, say).
      AND NOT EXISTS (
        SELECT 1 FROM "Book" b
        JOIN "Book" named ON named."workKey" = public.binah_work_key(a."title", b."author") AND named."workKey" <> b."workKey"
        WHERE b."id" = a."bookId" AND (named."workId" = b."workId" OR (
          SELECT count(DISTINCT v."storeId") FROM "BookTitleAliasVoucher" v
          WHERE v."publishedAt" IS NOT NULL AND (v."aliasId" = a."id" OR v."aliasId" IN (
            SELECT r."id" FROM "Book" o JOIN "BookTitleAlias" r ON r."bookId" = o."id"
            WHERE o."workKey" = named."workKey" AND r."removedAt" IS NULL AND public.binah_work_key(r."title", o."author") = b."workKey"))) >= 2))`;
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
  // The work's key before any alias or voucher (the one lock order): writing one may pair two titles.
  await lockWorks(tx, [bookId]);
  await releaseClaims(tx, claim.listingId);
  if (otherTitle === null) return;
  await createAlias(tx, bookId, { title: otherTitle.title.trim(), language: otherTitle.language, source: 'SELLER' }, claim);
}

export type AliasRemoval = { id: string; bookId: string; title: string; language: string; source: BookTitleAliasSource; linkedBookId: string | null };

/**
 * « Retirer ce titre » (the admin, from the book page): the title is removed, in that language, from
 * every printing of the book's work (story 15-11). Each alias becomes a tombstone (`removedAt`,
 * `removedBy`), and so does the reverse alias of the book it linked (the one linked back, or else
 * that printing's own title in its language there, kept linked to a third book by an older match:
 * review round 4). When the catalogue has printings of that title, the two titles are also separated
 * (`separateTitles`, story 15-12), until the owner joins them again (`linkTitles`). All in the
 * caller's transaction, the work's key first.
 * Answers what was removed (for the journal: the alias asked, its reverse, and the `others`) and the
 * printings of the two titles when they stop being one book (`separated`), or null when there is no
 * live alias `aliasId`.
 */
export async function removeAlias(
  tx: Tx,
  aliasId: string,
  adminId: string,
): Promise<{ before: AliasRemoval; reverseId: string | null; others: string[]; separated: string[]; removedAt: Date } | null> {
  const [read] = await tx.$queryRaw<Array<{ bookId: string }>>`
    SELECT "bookId" FROM "BookTitleAlias" WHERE "id" = ${aliasId}::uuid AND "removedAt" IS NULL`;
  if (!read) return null;
  await lockWorks(tx, [read.bookId]);
  // Read again, locked: another removal may have run while the key was waited for.
  const [alias] = await tx.$queryRaw<AliasRemoval[]>`
    SELECT "id", "bookId", "title", "language", "source", "linkedBookId" FROM "BookTitleAlias"
    WHERE "id" = ${aliasId}::uuid AND "removedAt" IS NULL
    FOR UPDATE`;
  if (!alias) return null;
  const same = await tx.$queryRaw<AliasRemoval[]>`
    SELECT "id", "bookId", "title", "language", "source", "linkedBookId" FROM "BookTitleAlias"
    WHERE "bookId" IN (${booksOfWork(alias.bookId)}) AND "id" <> ${alias.id}::uuid AND "removedAt" IS NULL AND "language" = ${alias.language}
      AND "searchTitle" = (SELECT "searchTitle" FROM "BookTitleAlias" WHERE "id" = ${alias.id}::uuid)
    ORDER BY "id"
    FOR UPDATE`;
  const now = new Date();
  const remove = (id: string) => tx.bookTitleAlias.update({ where: { id }, data: { removedAt: now, removedBy: adminId } });
  // The two titles' printings, read while they may still be one book.
  const titles = await titlesOf(tx, alias);
  // Every printing's first, so none of them is then taken for another's reverse.
  for (const one of [alias, ...same]) await remove(one.id);
  let reverseId: string | null = null;
  const others = same.map((one) => one.id);
  for (const one of [alias, ...same]) {
    if (!one.linkedBookId) continue;
    const [reverse] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT r."id" FROM "BookTitleAlias" r
      WHERE r."bookId" = ${one.linkedBookId}::uuid AND r."removedAt" IS NULL
        AND (r."linkedBookId" = ${one.bookId}::uuid
          OR (r."language" = (SELECT "language" FROM "Book" WHERE "id" = ${one.bookId}::uuid)
            AND r."searchTitle" = (SELECT "searchTitle" FROM "Book" WHERE "id" = ${one.bookId}::uuid)))
      ORDER BY (r."linkedBookId" = ${one.bookId}::uuid) DESC NULLS LAST
      LIMIT 1
      FOR UPDATE`;
    if (!reverse) continue;
    await remove(reverse.id);
    if (one === alias) reverseId = reverse.id;
    else others.push(reverse.id);
  }
  await separateTitles(tx, alias, now, adminId);
  // Only a French or English title ends a pair: one removed in another language leaves it (`separateTitles`).
  const separates = titles.oneBook && (alias.language === 'fr' || alias.language === 'en');
  return { before: alias, reverseId, others, separated: separates ? titles.ids : [], removedAt: now };
}

/**
 * The printings of the two titles of the alias `alias` (its book's, and the one it names by the same
 * author), and whether they are one book now (story 15-12).
 */
async function titlesOf(tx: Tx, alias: AliasRemoval): Promise<{ ids: string[]; oneBook: boolean }> {
  const rows = await tx.$queryRaw<Array<{ id: string; own: boolean; workId: string }>>`
    SELECT p."id", p."workKey" = b."workKey" AS "own", p."workId"
    FROM "Book" b
    JOIN "Book" p ON p."workKey" = b."workKey" OR p."workKey" = public.binah_work_key(${alias.title}, b."author")
    WHERE b."id" = ${alias.bookId}::uuid AND b."workKey" <> public.binah_work_key(${alias.title}, b."author")`;
  const own = new Set(rows.filter((row) => row.own).map((row) => row.workId));
  return { ids: rows.map((row) => row.id), oneBook: rows.some((row) => !row.own && own.has(row.workId)) };
}

/**
 * The separation of the two titles of the removed alias `alias` (story 15-12), when the catalogue has
 * the other title in that language: a removed row on each French or English printing of one title,
 * naming the other in the language of each of its printings, both ways. It holds while either book is
 * here, against every source, shop and new printing. An alias already there becomes the removed row.
 */
async function separateTitles(tx: Tx, alias: AliasRemoval, removedAt: Date, adminId: string): Promise<void> {
  if (alias.language !== 'fr' && alias.language !== 'en') return;
  const rows = await tx.$queryRaw<Array<{ bookId: string; title: string; language: string }>>`
    WITH b AS (SELECT "workKey", public.binah_work_key(${alias.title}, "author") AS "named" FROM "Book" WHERE "id" = ${alias.bookId}::uuid),
    sides AS (
      SELECT x."id" AS "own", x."title" AS "ownTitle", x."language" AS "ownLanguage", y."id" AS "other", y."title" AS "otherTitle", y."language" AS "otherLanguage"
      FROM b
      JOIN "Book" x ON x."workKey" = b."workKey" AND x."language" IN ('fr', 'en')
      JOIN "Book" y ON y."workKey" = b."named" AND y."language" IN ('fr', 'en') AND y."language" <> x."language"
      WHERE b."named" <> b."workKey"
        AND EXISTS (SELECT 1 FROM "Book" p WHERE p."workKey" = b."named" AND p."language" = ${alias.language})
    )
    SELECT DISTINCT ON ("bookId", "language", public.binah_normalise("title")) "bookId", "title", "language"
    FROM (SELECT "own" AS "bookId", "otherTitle" AS "title", "otherLanguage" AS "language" FROM sides
      UNION ALL SELECT "other", "ownTitle", "ownLanguage" FROM sides) s
    ORDER BY "bookId", "language", public.binah_normalise("title"), "title"`;
  for (const row of rows) {
    await tx.$executeRaw`
      INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "kind", "source", "removedAt", "removedBy")
      VALUES (gen_random_uuid(), ${row.bookId}::uuid, ${row.title}, ${row.language}, 'TRANSLATION', 'CATALOGUE_MATCH', ${removedAt}, ${adminId}::uuid)
      ON CONFLICT ("bookId", "language", "searchTitle") DO UPDATE
      SET "removedAt" = EXCLUDED."removedAt", "removedBy" = EXCLUDED."removedBy"
      WHERE "BookTitleAlias"."removedAt" IS NULL`;
  }
}

export const titlesNotLinkable = () => new ApiError(HttpStatus.CONFLICT, 'TITLES_NOT_LINKABLE', 'Ces deux titres ne peuvent pas être réunis.');
export const titleAlreadyJoined = () =>
  new ApiError(HttpStatus.CONFLICT, 'TITLE_ALREADY_JOINED', 'Un de ces titres est déjà réuni avec un autre : retirez-le d’abord.');

const bookNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'BOOK_NOT_FOUND', 'Ce livre est introuvable.');

/** The two languages of a pair (story 15-12). */
const isPaired = (language: string | null): language is 'fr' | 'en' => language === 'fr' || language === 'en';

type Titled = { id: string; title: string; language: string | null; workKey: string | null; workAuthor: string | null; workId: string };

/**
 * The printing at `slug`, as the owner's join reads it. One in neither French nor English stands for its
 * title's oldest printing in one of them, when there is one: the English page of a French title whose
 * oldest printing has no language is at that printing's address.
 */
async function printingAt(tx: Pick<Tx, '$queryRaw'>, slug: string): Promise<Titled> {
  const [row] = await tx.$queryRaw<Titled[]>`
    SELECT p."id", p."title", p."language", p."workKey", p."workAuthor", p."workId"
    FROM "Book" b
    JOIN "Book" p ON p."id" = b."id" OR (p."workKey" = b."workKey" AND p."language" IN ('fr', 'en'))
    WHERE b."slug" = ${slug}
    ORDER BY (p."id" = b."id" AND b."language" IN ('fr', 'en')) IS TRUE DESC, (p."language" IN ('fr', 'en')) IS TRUE DESC, p."createdAt", p."id"
    LIMIT 1`;
  if (!row) throw bookNotFound();
  return row;
}

/**
 * The title rows of the alias table `t` on the printings `p` of the author of `a` that join the keys
 * of `a` and `b`, in either direction: `named` is the key the row's title names.
 */
const betweenTitles = (a: Titled, b: Titled) => {
  const named = Prisma.sql`public.binah_work_key(t."title", p."author")`;
  return Prisma.sql`t."bookId" = p."id" AND p."workAuthor" = ${a.workAuthor}
    AND p."workKey" IN (${a.workKey}, ${b.workKey}) AND ${named} = CASE WHEN p."workKey" = ${a.workKey} THEN ${b.workKey} ELSE ${a.workKey} END`;
};

/**
 * The ids of the owner's other live links of the titles of `a` and `b`, which joining the two takes
 * away: a row on one of their printings naming neither, and a row elsewhere that points at one of
 * their printings, whatever its own book's author, or their title, was corrected to since (corrected
 * back, the older link would take the place again). Not a row elsewhere whose title still names
 * another title of their author: that title's link.
 */
function otherOwnerLinks(a: Titled, b: Titled): Prisma.Sql {
  const two = Prisma.sql`(${a.workKey}, ${b.workKey})`;
  const live = Prisma.sql`t."source" = 'OWNER' AND t."removedAt" IS NULL`;
  return Prisma.sql`
    SELECT t."id" FROM "Book" p JOIN "BookTitleAlias" t ON t."bookId" = p."id"
    WHERE p."workAuthor" = ${a.workAuthor} AND ${live}
      AND (p."workKey" IN ${two}) <> (public.binah_work_key(t."title", p."author") IN ${two})
    UNION
    SELECT t."id" FROM "Book" l JOIN "BookTitleAlias" t ON t."linkedBookId" = l."id" JOIN "Book" p ON p."id" = t."bookId"
    WHERE l."workAuthor" = ${a.workAuthor} AND l."workKey" IN ${two} AND ${live} AND (p."workKey" IN ${two}) IS NOT TRUE
      AND NOT EXISTS (SELECT 1 FROM "Book" n WHERE n."workKey" = public.binah_work_key(t."title", l."author") AND n."workKey" NOT IN ${two})`;
}

/** Whether the two are one book, held by a live title of the owner's that counts (story 15-12's pair rule). */
async function joinedByOwner(tx: Tx, a: Titled, b: Titled): Promise<boolean> {
  if (a.workId !== b.workId || a.workKey === b.workKey) return false;
  const [row] = await tx.$queryRaw<Array<{ joined: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM "BookTitleAlias" t, "Book" p
      WHERE ${betweenTitles(a, b)} AND t."removedAt" IS NULL AND t."source" = 'OWNER'
        AND p."language" IN ('fr', 'en') AND t."language" IN ('fr', 'en') AND t."language" <> p."language") AS "joined"`;
  return row!.joined;
}

export type TitleLink = {
  /** The alias of the first printing, and of the second: the journal's subject and its reverse. */
  aliasId: string;
  reverseId: string;
  book: { id: string; title: string };
  linked: { id: string; title: string };
  /** The removed rows between the two titles that the link lifted. */
  removalsLifted: string[];
  /** The owner's earlier links of either title to a third one, taken away. */
  earlierLinksRemoved: string[];
};

/**
 * « Réunir avec un autre titre » (story 15-16): the owner's link between the printings at `slug` and
 * `otherSlug`, sure alone. In the caller's transaction, the work's key first (the one lock order).
 * Null when the owner joined them already: nothing is written. Else 409 for what 15-12's rule refuses
 * whoever links (one compared author, a French and an English title, two titles, one partner each;
 * volumes and numbers are the owner's to judge); then every removal between the two titles is lifted,
 * the owner's other links of either are taken away (`otherOwnerLinks`: an older one would take the
 * place back once its title counts again), and each printing gets the other's title from `OWNER`.
 * The database's pair rule has the last word: 409 when it does not make them one book.
 */
export async function linkTitles(tx: Tx, slug: string, otherSlug: string): Promise<TitleLink | null> {
  const seen = [await printingAt(tx, slug), await printingAt(tx, otherSlug)] as const;
  // With the keys of the books an earlier link of the owner's is written on: a third book may be another
  // author's by now, and its key is never taken after a row of it (the one lock order).
  const third = await tx.$queryRaw<Array<{ bookId: string }>>`
    SELECT DISTINCT "bookId" FROM "BookTitleAlias" WHERE "id" IN (${otherOwnerLinks(...seen)})`;
  await lockWorks(tx, [...seen.map((book) => book.id), ...third.map((row) => row.bookId)]);
  // Read again, their keys held: an author or a title may have been corrected while they were waited for.
  const [a, b] = [await printingAt(tx, slug), await printingAt(tx, otherSlug)];
  if (await joinedByOwner(tx, a, b)) return null;
  if (!a.workAuthor || a.workAuthor !== b.workAuthor || !isPaired(a.language) || !isPaired(b.language) || a.language === b.language || a.workKey === b.workKey)
    throw titlesNotLinkable();
  const [partner] = await tx.$queryRaw<Array<{ taken: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM "Book" mine JOIN "Book" p ON p."workId" = mine."workId"
      WHERE mine."workAuthor" = ${a.workAuthor} AND mine."workKey" IN (${a.workKey}, ${b.workKey})
        AND p."workKey" NOT IN (${a.workKey}, ${b.workKey})) AS "taken"`;
  if (partner!.taken) throw titleAlreadyJoined();

  const removed = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT t."id" FROM "BookTitleAlias" t, "Book" p
    WHERE ${betweenTitles(a, b)} AND t."removedAt" IS NOT NULL AND t."language" IN ('fr', 'en')
    ORDER BY t."id"
    FOR UPDATE OF t`;
  const earlier = await tx.$queryRaw<Array<{ id: string }>>`
    DELETE FROM "BookTitleAlias" WHERE "id" IN (${otherOwnerLinks(a, b)}) AND "source" = 'OWNER' AND "removedAt" IS NULL
    RETURNING "id"`;
  const ids: string[] = [];
  for (const [own, other] of [[a, b], [b, a]] as const) {
    // A row already there (a shop's, a source's, a removed one) becomes the owner's.
    const [row] = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "kind", "source", "linkedBookId", "createdAt")
      VALUES (gen_random_uuid(), ${own.id}::uuid, ${other.title}, ${other.language}, 'TRANSLATION', 'OWNER', ${other.id}::uuid, ${new Date()})
      ON CONFLICT ("bookId", "language", "searchTitle") DO UPDATE
      SET "source" = EXCLUDED."source", "sourceRef" = NULL, "removedAt" = NULL, "removedBy" = NULL,
          "createdAt" = EXCLUDED."createdAt", "linkedBookId" = EXCLUDED."linkedBookId"
      RETURNING "id"`;
    ids.push(row!.id);
  }
  // The other printings' removed rows (15-12 writes one per printing): gone, the two above lifted.
  if (removed.length > 0)
    await tx.$executeRaw`DELETE FROM "BookTitleAlias" WHERE "id" = ANY (${removed.map((row) => row.id)}::uuid[]) AND "removedAt" IS NOT NULL`;
  if (!(await sameWork(tx, a.id, b.id))) throw titlesNotLinkable();
  return {
    aliasId: ids[0]!,
    reverseId: ids[1]!,
    book: { id: a.id, title: a.title },
    linked: { id: b.id, title: b.title },
    removalsLifted: removed.map((row) => row.id),
    earlierLinksRemoved: earlier.map((row) => row.id),
  };
}

export type TitleCandidates = {
  title: string;
  language: string | null;
  items: Array<{ slug: string; title: string; author: string; joinedWith: string | null }>;
};

/**
 * The list of « Réunir avec un autre titre » for the printing at `slug` (story 15-16): the titles of
 * its compared author in the other of French and English, its own work left out, one line per title
 * (its oldest printing in that language), by title; no limit. `joinedWith`: the title already joined
 * to it. Empty when the author names nobody, or the printing is in neither language.
 */
export async function titleCandidates(db: Pick<Tx, '$queryRaw'>, slug: string): Promise<TitleCandidates> {
  const me = await printingAt(db, slug);
  const items =
    me.workAuthor && isPaired(me.language)
      ? await db.$queryRaw<TitleCandidates['items']>`
          WITH theirs AS (
            SELECT DISTINCT ON ("workKey") "slug", "title", "author", "searchTitle", "workKey", "workId" FROM "Book"
            WHERE "workAuthor" = ${me.workAuthor} AND "workId" <> ${me.workId}::uuid AND "language" = ${me.language === 'fr' ? 'en' : 'fr'}
            ORDER BY "workKey", "createdAt", "id"
          )
          SELECT t."slug", t."title", t."author",
            (SELECT p."title" FROM "Book" p WHERE p."workId" = t."workId" AND p."workKey" <> t."workKey" ORDER BY p."createdAt", p."id" LIMIT 1) AS "joinedWith"
          FROM theirs t
          ORDER BY t."searchTitle", t."slug"`
      : [];
  return { title: me.title, language: me.language, items };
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
    WITH me AS (SELECT "id", "searchAuthor", "searchTitle", "workAuthor" FROM "Book" WHERE "id" = ${bookId}::uuid),
    -- The author's books in that language: compared as printings are grouped (« Oyono, Ferdinand »), an author that names nobody as typed.
    theirs AS (
      SELECT b."title", b."searchTitle", b."createdAt" FROM "Book" b JOIN me ON b."id" <> me."id"
        AND (b."workAuthor" = me."workAuthor" OR (me."workAuthor" IS NULL AND b."searchAuthor" = me."searchAuthor"))
      WHERE b."language" = ${language} AND b."searchTitle" <> me."searchTitle"
    ),
    -- A title one shop typed alone that names one of them is offered as that book, not as a title already given (story 15-12).
    own AS (
      SELECT a."title", 'ALIAS' AS "kind", a."searchTitle", 0 AS "o", a."createdAt"
      FROM "BookTitleAlias" a JOIN me ON a."bookId" = me."id"
      WHERE ${aliasIsLive('a')} AND a."language" = ${language}
        AND (a."source" IN ${SURE_SOURCE_SQL}
          OR (SELECT count(*) FROM "BookTitleAliasVoucher" v WHERE v."aliasId" = a."id" AND v."publishedAt" IS NOT NULL) >= 2
          OR NOT EXISTS (SELECT 1 FROM theirs t WHERE t."searchTitle" = a."searchTitle"))
    ),
    catalogue AS (
      SELECT DISTINCT ON (b."searchTitle") b."title", 'CATALOGUE' AS "kind", b."searchTitle", 1 AS "o", b."createdAt"
      FROM theirs b
      WHERE NOT EXISTS (SELECT 1 FROM own WHERE own."searchTitle" = b."searchTitle")
        AND NOT EXISTS (
          SELECT 1 FROM "BookTitleAlias" t
          WHERE t."bookId" IN (${booksOfWork(bookId)}) AND t."searchTitle" = b."searchTitle" AND t."removedAt" IS NOT NULL)
      ORDER BY b."searchTitle", b."createdAt"
    )
    SELECT "title", "kind", "searchTitle" FROM (SELECT * FROM own UNION ALL SELECT * FROM catalogue) s
    ORDER BY "o", "createdAt", "title"
    LIMIT ${SUGGESTIONS_MAX}`;
  return rows.map((row) => ({ title: row.title, language, kind: row.kind }));
}

/**
 * A book's live titles in other languages, as its page shows them (story 15-03): those of every
 * printing of its work (story 15-11), once per language and title, never the title shown (that of
 * the printing `bookId`). Each with the linked book's slug while the link holds (`aliasLinkHolds`:
 * never a link one shop made to its own sheet, review round 4) and that book has a copy on sale (the
 * link itself holds through a sell-out; only the page link needs stock). `fullWeight`: the titles the
 * search trusts fully (an open source, a link that holds, or two shops), for the JSON-LD.
 * The other title of a pair (story 15-12) shows once, `separates`: spelled as its oldest printing,
 * with no page link (it is this page), full weight, and the id of an alias between the two titles
 * (live or not, in either direction: removing it separates them).
 */
export async function bookTitles(
  tx: Pick<Tx, '$queryRaw'>,
  bookId: string,
): Promise<Array<{ id: string; title: string; language: string; linkedSlug: string | null; fullWeight: boolean; separates: boolean }>> {
  return tx.$queryRaw`
    WITH head AS (SELECT "workKey", "searchTitle", "author" FROM "Book" WHERE "id" = ${bookId}::uuid),
    printings AS (SELECT "id", "title", "language", "workKey", "createdAt" FROM "Book" WHERE "id" IN (${booksOfWork(bookId)})),
    other AS (
      SELECT DISTINCT ON (p."workKey") p."workKey" AS "key", p."title"
      FROM printings p JOIN head ON p."workKey" <> head."workKey"
      ORDER BY p."workKey", p."createdAt", p."id"
    ),
    -- An alias between the page's title and the other one, one on the page's side first.
    between_titles AS (
      SELECT DISTINCT ON (o."key") o."key", a."id", o."title", CASE WHEN x."workKey" = head."workKey" THEN a."language" ELSE x."language" END AS "language", a."createdAt"
      FROM other o CROSS JOIN head
      JOIN printings x ON x."workKey" IN (head."workKey", o."key") AND x."language" IN ('fr', 'en')
      JOIN "BookTitleAlias" a ON a."bookId" = x."id" AND a."removedAt" IS NULL AND a."language" IN ('fr', 'en') AND a."language" <> x."language"
        AND public.binah_work_key(a."title", head."author") = CASE WHEN x."workKey" = head."workKey" THEN o."key" ELSE head."workKey" END
      ORDER BY o."key", (x."workKey" = head."workKey") DESC, a."createdAt", a."id"
    ),
    live AS (
      SELECT a."id", a."title", a."language", a."searchTitle", a."createdAt",
             (SELECT l."slug" FROM "Book" l WHERE l."id" = a."linkedBookId" AND ${aliasLinkHolds('a')}
                AND EXISTS (SELECT 1 FROM "BookStockSummary" s WHERE s."bookId" = l."id")) AS "linkedSlug",
             ${aliasIsFull('a')} AS "fullWeight"
      FROM "BookTitleAlias" a
      JOIN "Book" b ON b."id" = a."bookId"
      WHERE a."bookId" IN (SELECT "id" FROM printings) AND ${aliasIsLive('a')} AND a."language" IS DISTINCT FROM b."language"
        AND a."searchTitle" IS DISTINCT FROM (SELECT "searchTitle" FROM head)
        -- A link to a printing of this very title is no other title of it (story 15-11).
        AND NOT EXISTS (SELECT 1 FROM printings l WHERE l."id" = a."linkedBookId" AND l."workKey" IS NOT DISTINCT FROM b."workKey")
        AND NOT EXISTS (SELECT 1 FROM between_titles t WHERE a."language" IN ('fr', 'en') AND t."key" = public.binah_work_key(a."title", b."author"))
    ),
    -- One of each: the one with a page to open, then the best trusted, then the oldest.
    once AS (
      SELECT DISTINCT ON ("language", "searchTitle") * FROM live
      ORDER BY "language", "searchTitle", ("linkedSlug" IS NULL), "fullWeight" DESC, "createdAt", "id"
    )
    SELECT "id", "title", "language", "linkedSlug", "fullWeight", "separates" FROM (
      SELECT "id", "title", "language", "linkedSlug", "fullWeight", FALSE AS "separates", "createdAt" FROM once
      UNION ALL
      SELECT "id", "title", "language", NULL, TRUE, TRUE, "createdAt" FROM between_titles
    ) titles
    ORDER BY "language", "createdAt", "id"`;
}
