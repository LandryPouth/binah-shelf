import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type BookSitemapPageDto, sitemapPage, sitemapPaging } from '../common/sitemap/sitemap.dto.js';
import { EVER_PUBLISHED_IN_APPROVED_SHOP } from './in-stock-copies.js';
import { workHead } from './works.js';

/**
 * The book pages a search engine may list (story 14-06): every book an approved shop ever
 * published a copy of, in stock, sold out or withdrawn (its page still answers, « Plus aucune
 * boutique ne l'a », rule P5). A copy never published (a draft) or only in a shop not approved
 * puts no book here. One entry per book, the work (story 15-14): by its oldest printing's slug, a
 * page at a time, with its canonical address in each language (`workHead`, as the book's page).
 * `updatedAt`: the latest change of any of its printings and their published copies (review 14-06:
 * a new price or a copy back in stock is a change of the page a crawler should read again).
 */
@Injectable()
export class SitemapBooksService {
  constructor(private readonly prisma: PrismaService) {}

  async page(cursor: string | undefined): Promise<BookSitemapPageDto> {
    const size = sitemapPaging.size;
    const published = Prisma.sql`FROM "Book" p JOIN "Listing" l ON l."bookId" = p."id" AND ${EVER_PUBLISHED_IN_APPROVED_SHOP} WHERE p."workId" = b."id"`;
    const rows = await this.prisma.$queryRaw<{ slug: string; updatedAt: Date; fr: string; en: string }[]>(Prisma.sql`
      WITH page AS (
        SELECT b."id", b."slug", GREATEST(
            (SELECT max(p."updatedAt") FROM "Book" p WHERE p."workId" = b."id"),
            (SELECT max(l."updatedAt") ${published})
          ) AS "updatedAt"
        FROM "Book" b
        WHERE b."id" = b."workId" AND ${cursor === undefined ? Prisma.sql`TRUE` : Prisma.sql`b."slug" > ${cursor}`}
          AND EXISTS (SELECT 1 ${published})
        ORDER BY b."slug"
        LIMIT ${size + 1}
      )
      SELECT w."slug", w."updatedAt", fr."slug" AS "fr", en."slug" AS "en"
      FROM page w
      CROSS JOIN LATERAL (${workHead(Prisma.sql`w."id"`, ['fr'])}) fr
      CROSS JOIN LATERAL (${workHead(Prisma.sql`w."id"`, ['en'])}) en
      ORDER BY w."slug"`);
    const page = sitemapPage(rows, size);
    return { nextCursor: page.nextCursor, items: page.items.map((item, i) => ({ ...item, addresses: { fr: rows[i]!.fr, en: rows[i]!.en } })) };
  }
}
