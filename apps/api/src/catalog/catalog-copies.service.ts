import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { copiesWithStock, type CopyWithStock, cte } from './in-stock-copies.js';
import type { ListingCopyDto } from './catalog-copies.dto.js';
import { allowedPhotoUrl } from './search.service.js';

type CopyRow = CopyWithStock & { condition: BookCondition; bookSlug: string; title: string; author: string };

/**
 * What the catalog lets another module read of its copies (epic 06's `## Boundaries`: the
 * shelf reads copies only through this service, never the catalog's tables). Read-only.
 */
@Injectable()
export class CatalogCopiesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The copies of `listingIds` that exist, in the order given (an unknown or deleted one is
   * left out, and so is a copy of a reference not approved, story 04-04), each naming its own
   * shop (rule P5), sold out or not; a copy of a shop not approved is listed with no shop and not
   * in stock (story 03-01). One statement; every id
   * is a bound parameter. Ids are matched without regard to case (Postgres answers in lower case).
   */
  async copies(listingIds: readonly string[]): Promise<ListingCopyDto[]> {
    if (listingIds.length === 0) return [];
    listingIds = listingIds.map((id) => id.toLowerCase());
    const rows = await this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      WITH wanted AS (SELECT unnest(${[...listingIds]}::uuid[]) AS "listingId"),
           copies AS (${copiesWithStock(cte('wanted'))})
      SELECT c.*, b."slug" AS "bookSlug", b."title", b."author"
      FROM copies c
      JOIN "Book" b ON b."id" = c."bookId"`);
    const byId = new Map(rows.map((row) => [row.listingId, row]));
    return listingIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [toCopy(row)] : [];
    });
  }

  /**
   * Whether `listingId` is a copy a reader may reach: it exists, in stock or sold out, and its
   * shop is approved (story 03-01), and so is its reference (story 04-04). A copy of a shop or a
   * reference not approved answers as an unknown one, as on the book page. So does a copy its
   * seller withdrew (story 04-06, decided by the implementer: a withdrawn copy is in no reader
   * answer, so it is not newly kept; a reader who kept it before still sees it « Plus disponible »).
   */
  async isReachable(listingId: string): Promise<boolean> {
    const [copy] = await this.copies([listingId]);
    return copy !== undefined && copy.store !== null && !copy.withdrawn;
  }
}

const toCopy = (row: CopyRow): ListingCopyDto => ({
  listingId: row.listingId,
  book: { slug: row.bookSlug, title: row.title, author: row.author },
  // The three are null together: the shop is not approved (copiesWithStock).
  store: row.storeSlug === null ? null : { slug: row.storeSlug, name: row.storeName!, district: row.district! },
  condition: row.condition,
  photoUrl: allowedPhotoUrl(row.photoUrl),
  priceXaf: row.priceXaf,
  inStock: row.inStock,
  withdrawn: row.withdrawn,
});
