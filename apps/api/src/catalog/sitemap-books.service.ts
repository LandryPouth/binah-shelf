import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type SitemapPageDto, sitemapPage, sitemapPaging } from '../common/sitemap/sitemap.dto.js';
import { EVER_PUBLISHED_IN_APPROVED_SHOP } from './in-stock-copies.js';

/**
 * The book pages a search engine may list (story 14-06): every book an approved shop ever
 * published a copy of, in stock, sold out or withdrawn (its page still answers, « Plus aucune
 * boutique ne l'a », rule P5). A copy never published (a draft) or only in a shop not approved
 * puts no book here. By slug, a page at a time. `updatedAt`: the book's or its latest published
 * copy's change, whichever is later (review 14-06: a new price or a copy back in stock is a change
 * of the page a crawler should read again).
 */
@Injectable()
export class SitemapBooksService {
  constructor(private readonly prisma: PrismaService) {}

  async page(cursor: string | undefined): Promise<SitemapPageDto> {
    const size = sitemapPaging.size;
    const rows = await this.prisma.$queryRaw<{ slug: string; updatedAt: Date }[]>(Prisma.sql`
      SELECT b."slug", GREATEST(b."updatedAt", (
          SELECT max(l."updatedAt") FROM "Listing" l
          WHERE l."bookId" = b."id" AND ${EVER_PUBLISHED_IN_APPROVED_SHOP}
        )) AS "updatedAt"
      FROM "Book" b
      WHERE ${cursor === undefined ? Prisma.sql`TRUE` : Prisma.sql`b."slug" > ${cursor}`}
        AND EXISTS (
          SELECT 1 FROM "Listing" l
          WHERE l."bookId" = b."id" AND ${EVER_PUBLISHED_IN_APPROVED_SHOP}
        )
      ORDER BY b."slug"
      LIMIT ${size + 1}`);
    return sitemapPage(rows, size);
  }
}
