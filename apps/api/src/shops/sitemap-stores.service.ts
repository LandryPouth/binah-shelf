import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type SitemapPageDto, sitemapPage, sitemapPaging } from '../common/sitemap/sitemap.dto.js';

/** The shop pages a search engine may list (story 14-06): the approved shops only, by slug, a page at a time. */
@Injectable()
export class SitemapStoresService {
  constructor(private readonly prisma: PrismaService) {}

  async page(cursor: string | undefined): Promise<SitemapPageDto> {
    const size = sitemapPaging.size;
    const rows = await this.prisma.store.findMany({
      where: { status: 'APPROVED', ...(cursor === undefined ? {} : { slug: { gt: cursor } }) },
      select: { slug: true, updatedAt: true },
      orderBy: { slug: 'asc' },
      take: size + 1,
    });
    return sitemapPage(rows, size);
  }
}
