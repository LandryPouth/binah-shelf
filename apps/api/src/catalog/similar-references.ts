import { Prisma } from '../generated/prisma/client.js';
import type { SellerEditionDto } from './seller-editions.dto.js';

/*
 * « Ce livre existe peut-être déjà » (story 04-04, decided by the human on 02/12/2026): before a
 * new work is created, the references whose normalised title and author are close (trigrams,
 * pg_trgm), so a seller does not create a silent duplicate. The seller sees up to
 * SIMILAR_SHOWN_MAX of the ones they may see (approved, or their own shop's pending ones); the
 * best of all the references not refused, other shops' pending ones included, is kept on the
 * proposal for the desk's « Doublon possible (N %) » (story 04-05), never shown to the seller.
 */

/** Suggestions a seller sees at most. */
export const SIMILAR_SHOWN_MAX = 5;
/** From this score (0–100) a reference is similar. Measured on real pairs: similarity-score.spec.ts. */
export const SIMILAR_MIN_SCORE = 50;
/** Candidates read at most (the closest first): far more than a seller is ever shown. */
const CANDIDATES_MAX = 50;

/**
 * How similar a reference is, 0–100: the title's trigram similarity counts twice, the author's
 * once (two books may share an author, rarely a title; an author is often written short).
 */
export function similarityScore(titleSimilarity: number, authorSimilarity: number): number {
  return Math.round((100 * (2 * titleSimilarity + authorSimilarity)) / 3);
}

/** A similar reference: the edition as a seller would see it, its score, and whether this seller may see it. */
type Candidate = SellerEditionDto & { titleSimilarity: number; authorSimilarity: number; visible: boolean };

export type SimilarReferences = {
  /** What the seller is shown, at most SIMILAR_SHOWN_MAX, the closest first. */
  shown: SellerEditionDto[];
  /** The closest of every reference not refused, for the desk; null when none is similar. */
  best: { editionId: string; score: number } | null;
};

/**
 * The references similar to `title` by `author`, as `storeId`'s seller may see them. The works
 * are found through the trigram index of the search text (a title or an author close to a word
 * run of it), then scored on the stored, normalised title and author. Every value a bound parameter.
 */
export async function similarReferences(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  title: string,
  author: string,
  storeId: string,
  /** The work being corrected (story 04-04, PATCH): never similar to itself. */
  exceptWork?: string,
): Promise<SimilarReferences> {
  const rows = await db.$queryRaw<Candidate[]>(Prisma.sql`
    WITH q AS (SELECT public.binah_normalise(${title}) AS "t", public.binah_normalise(${author}) AS "a")
    SELECT e."id", b."id" AS "workId", b."title", b."author", e."publisher", e."format", e."publishedYear", e."isbn",
           e."status"::text AS "status",
           public.similarity(b."searchTitle", q."t") AS "titleSimilarity",
           public.similarity(b."searchAuthor", q."a") AS "authorSimilarity",
           ((e."status" = 'APPROVED'::"ReferenceStatus" AND b."status" = 'APPROVED'::"ReferenceStatus")
             OR (e."status" = 'PENDING_REVIEW'::"ReferenceStatus" AND e."proposedByStoreId" = ${storeId}::uuid)) AS "visible"
    FROM q
    JOIN "Book" b ON (q."t" OPERATOR(public.<%) b."searchText" OR q."a" OPERATOR(public.<%) b."searchText")
    JOIN "BookEdition" e ON e."bookId" = b."id"
    WHERE b."status" <> 'REFUSED'::"ReferenceStatus" AND e."status" <> 'REFUSED'::"ReferenceStatus"
      ${exceptWork === undefined ? Prisma.empty : Prisma.sql`AND b."id" <> ${exceptWork}::uuid`}
    ORDER BY 2 * public.similarity(b."searchTitle", q."t") + public.similarity(b."searchAuthor", q."a") DESC, b."title", e."id"
    LIMIT ${CANDIDATES_MAX}`);
  const similar = rows
    .map((row) => ({ row, score: similarityScore(row.titleSimilarity, row.authorSimilarity) }))
    .filter(({ score }) => score >= SIMILAR_MIN_SCORE);
  const shown = similar
    .filter(({ row }) => row.visible)
    .slice(0, SIMILAR_SHOWN_MAX)
    .map(({ row: { titleSimilarity: _t, authorSimilarity: _a, visible: _v, ...edition } }) => edition);
  const first = similar[0];
  return { shown, best: first ? { editionId: first.row.id, score: first.score } : null };
}
