import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ARRIVALS_MAX,
  HOME_STORES_MAX,
  SHELF_MAX,
  WEEK_MIN_ARRIVALS,
  weekStart,
} from './home-week.js';
import type { HomeDto, HomeStoreDto } from './home.dto.js';
import type { SearchItemDto } from './search.dto.js';
import { allowedPhotoUrl } from './search.service.js';

/** A copy in stock as the home reads it: what a listing card shows, and when it was published. */
type CopyRow = {
  listingId: string;
  createdAt: Date;
  priceXaf: number;
  condition: BookCondition;
  photoUrl: string | null;
  bookSlug: string;
  title: string;
  author: string;
  storeSlug: string;
  storeName: string;
  district: string;
};

/** The columns of `CopyRow`, read from `l` (Listing), `b` (Book) and `s` (Store). */
const COPY_COLUMNS = Prisma.sql`
  l."id" AS "listingId", l."createdAt", l."priceXaf", l."condition", l."photoUrl",
  b."slug" AS "bookSlug", b."title", b."author",
  s."slug" AS "storeSlug", s."name" AS "storeName", s."district"`;

const toItem = (row: CopyRow): SearchItemDto => ({
  listingId: row.listingId,
  book: { slug: row.bookSlug, title: row.title, author: row.author },
  store: { slug: row.storeSlug, name: row.storeName, district: row.district },
  condition: row.condition,
  photoUrl: allowedPhotoUrl(row.photoUrl),
  priceXaf: row.priceXaf,
});

/**
 * The public home's data (story 06-04): only copies in stock (rule P3), each naming its
 * own shop (rule P5), and shops counted from their copies in stock. Nothing about the
 * visitor. Three read-only statements, every value a bound parameter.
 */
@Injectable()
export class HomeService {
  constructor(private readonly prisma: PrismaService) {}

  async home(now: Date = new Date()): Promise<HomeDto> {
    const [latest, example, stores] = await Promise.all([
      this.latestPerBook(),
      this.usedExample(),
      this.storesInStock(),
    ]);
    const since = weekStart(now).getTime();
    // Newest first: this week's copies are the head of the list.
    const week = latest.filter((row) => row.createdAt.getTime() >= since);
    const thisWeek = week.length >= WEEK_MIN_ARRIVALS;
    return {
      shelf: latest
        .slice(0, SHELF_MAX)
        .map(({ bookSlug, title, author }) => ({ slug: bookSlug, title, author })),
      arrivals: {
        thisWeek,
        items: (thisWeek ? week : latest).map(toItem),
      },
      example: example ? toItem(example) : null,
      stores,
    };
  }

  /** Each book's newest copy in stock, the newest books first (one per book, at most 12). */
  private latestPerBook(): Promise<CopyRow[]> {
    return this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT DISTINCT ON (l."bookId") ${COPY_COLUMNS}
        FROM "Listing" l
        JOIN "Book" b ON b."id" = l."bookId"
        JOIN "Store" s ON s."id" = l."storeId"
        WHERE l."quantity" > 0
        ORDER BY l."bookId", l."createdAt" DESC, l."id" DESC
      ) newest
      ORDER BY "createdAt" DESC, "listingId" DESC
      LIMIT ${ARRIVALS_MAX}`);
  }

  /** A used copy in stock, one with the seller's photo first, then the newest. */
  private async usedExample(): Promise<CopyRow | null> {
    const rows = await this.prisma.$queryRaw<CopyRow[]>(Prisma.sql`
      SELECT ${COPY_COLUMNS}
      FROM "Listing" l
      JOIN "Book" b ON b."id" = l."bookId"
      JOIN "Store" s ON s."id" = l."storeId"
      WHERE l."quantity" > 0 AND l."condition" <> 'NEW'
      ORDER BY (l."photoUrl" IS NOT NULL) DESC, l."createdAt" DESC, l."id" DESC
      LIMIT 1`);
    return rows[0] ?? null;
  }

  /** Shops with copies in stock and how many, most first (at most 6). */
  private storesInStock(): Promise<HomeStoreDto[]> {
    return this.prisma.$queryRaw<HomeStoreDto[]>(Prisma.sql`
      SELECT s."slug", s."name", s."district", SUM(l."quantity")::int AS "inStock"
      FROM "Store" s
      JOIN "Listing" l ON l."storeId" = s."id" AND l."quantity" > 0
      GROUP BY s."id"
      ORDER BY "inStock" DESC, s."name", s."id"
      LIMIT ${HOME_STORES_MAX}`);
  }
}
