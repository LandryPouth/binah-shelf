import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { cleanIsbnPrefix, isbnPrefixSearch } from './isbn-prefix.js';
import { SEARCH_STATEMENT_TIMEOUT_MS, stoppedByTimeout } from './search.service.js';

/** Suggestions the ISBN field shows at most (owner, 14/12/2026). */
export const ISBN_SUGGESTIONS_MAX = 3;

/** More matches than this, none of them the shop's own: the prefix says nothing yet, nothing is offered. */
export const ISBN_PREFIX_TOO_VAGUE = 50;

/** A catalogue edition offered under the ISBN field; its cover is added by `listings` (the covers' module). */
export type IsbnSuggestion = {
  editionId: string;
  isbn: string;
  title: string;
  author: string;
  publisher: string | null;
  publishedYear: number | null;
  ownShop: boolean;
};

export type IsbnSuggestions = { suggestions: IsbnSuggestion[]; typoOf: string | null };

export const isbnPrefixInvalid = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'ISBN_PREFIX_INVALID', 'Tapez au moins 4 chiffres de l’ISBN.', [{ field: 'digits', rules: ['isbnPrefix'] }]);

/**
 * « L'ISBN se complète en tapant » (story 15-09). The catalogue only: `BookEdition` rows with an
 * ISBN and their `Book`; never `IsbnFacts` (nothing enters the catalogue from a draft, 15-08 rule
 * 12) nor Open Library. Reads `Listing` only to order: the caller's shop's copies (any status) and
 * the published copies everywhere, never returned. Every value a bound parameter; the prefix has
 * no LIKE wildcard (digits and X only, `cleanIsbnPrefix`).
 */
@Injectable()
export class IsbnSuggestionsService {
  /** Overridable by a test. */
  statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS;

  constructor(private readonly prisma: PrismaService) {}

  async suggest(typed: unknown, storeId: string): Promise<IsbnSuggestions> {
    const digits = cleanIsbnPrefix(typed);
    if (!digits) throw isbnPrefixInvalid();
    const search = isbnPrefixSearch(digits);
    if (search.kind === 'typo' && search.candidates.length === 0) return { suggestions: [], typoOf: digits };

    const match =
      search.kind === 'prefix'
        ? Prisma.sql`(${Prisma.join(
            [
              ...search.prefixes.map((prefix) => Prisma.sql`e."isbn" LIKE ${`${prefix}%`}`),
              ...(search.exact ? [Prisma.sql`e."isbn" = ${search.exact}`] : []),
            ],
            ' OR ',
          )})`
        : search.kind === 'exact'
          ? Prisma.sql`e."isbn" = ${search.isbn}`
          : Prisma.sql`e."isbn" = ANY(${search.candidates}::text[])`;
    const exact = search.kind === 'exact' ? search.isbn : search.kind === 'prefix' && search.exact ? search.exact : digits;
    const own = Prisma.sql`e."id" IN (SELECT l."editionId" FROM "Listing" l WHERE l."storeId" = ${storeId}::uuid)`;

    try {
      const [, rows] = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`;
        // Too vague (a prefix only): more than 50 editions match; then only the shop's own are offered.
        const tooVague =
          search.kind === 'prefix' &&
          (await tx.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS "n" FROM (SELECT 1 FROM "BookEdition" e WHERE ${match} LIMIT ${ISBN_PREFIX_TOO_VAGUE + 1}) m`)[0]!.n >
            ISBN_PREFIX_TOO_VAGUE;
        const found = await tx.$queryRaw<IsbnSuggestion[]>(Prisma.sql`
          SELECT e."id" AS "editionId", e."isbn", b."title", b."author", e."publisher", e."publishedYear",
                 ${own} AS "ownShop"
          FROM "BookEdition" e
          JOIN "Book" b ON b."id" = e."bookId"
          WHERE e."isbn" IS NOT NULL AND ${match} ${tooVague ? Prisma.sql`AND ${own}` : Prisma.empty}
          ORDER BY CASE WHEN e."isbn" = ${exact} THEN 0 ELSE 1 END,
                   ${own} DESC,
                   (SELECT count(*) FROM "Listing" p WHERE p."editionId" = e."id" AND p."status" = 'PUBLISHED') DESC,
                   e."publishedYear" DESC NULLS LAST,
                   e."isbn"
          LIMIT ${ISBN_SUGGESTIONS_MAX}`);
        return [tooVague, found] as const;
      });
      return { suggestions: rows, typoOf: search.kind === 'typo' ? digits : null };
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SEARCH_TOO_SLOW', 'La recherche a pris trop de temps. Continuez à taper.');
      throw error;
    }
  }
}
