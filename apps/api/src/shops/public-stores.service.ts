import { Injectable } from '@nestjs/common';
import {
  ShopStockReader,
  type ShopStock,
} from '../common/shop-stock/shop-stock.js';
import { City } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  PublicStoreDto,
  PublicStoreListDto,
  PublicStoreListItemDto,
  PublicStoresQueryDto,
  StockCondition,
} from './public-stores.dto.js';

/** The columns a visitor may see, read by name: an allowlist, never the whole row. */
const PUBLIC_COLUMNS = {
  id: true,
  slug: true,
  name: true,
  city: true,
  district: true,
  tagline: true,
  specialities: true,
} as const;

const NO_STOCK: ShopStock = { inStock: 0, usedInStock: 0 };

/** Shops sorted as a French reader expects (« Éclat » with the E's), then by slug. */
const byName = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** The shop's time zone: a shop approved on the 31st at 23:30 UTC opened in the next month there. */
const MONTH_IN_CAMEROON = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Douala',
  year: 'numeric',
  month: '2-digit',
});

/** « 2026-11-01 »: the first day of the month of `date`, in Cameroon. */
export function monthOf(date: Date): string {
  const parts = Object.fromEntries(
    MONTH_IN_CAMEROON.formatToParts(date).map((part) => [
      part.type,
      part.value,
    ]),
  );
  return `${parts.year}-${parts.month}-01`;
}

function conditionsOf(stock: ShopStock): StockCondition[] {
  return [
    ...(stock.inStock > stock.usedInStock ? (['NEW'] as const) : []),
    ...(stock.usedInStock > 0 ? (['USED'] as const) : []),
  ];
}

/**
 * The public shops (stories 03-01, 03-05). Only an APPROVED shop exists for a visitor; its
 * copies in stock are counted by the catalogue (`ShopStockReader`), never read here.
 */
@Injectable()
export class PublicStoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: ShopStockReader,
  ) {}

  /**
   * The approved shops `query` keeps, by name, and per city the shops every other filter
   * keeps (the chips). Shops are few (one per bookseller, reviewed one by one); their stock
   * is read for exactly them.
   */
  async list(query: PublicStoresQueryDto): Promise<PublicStoreListDto> {
    const shops = await this.prisma.store.findMany({
      where: {
        status: 'APPROVED',
        ...(query.speciality && { specialities: { has: query.speciality } }),
      },
      select: PUBLIC_COLUMNS,
    });
    const stock = await this.stock.read(shops.map((shop) => shop.id));
    const rows: PublicStoreListItemDto[] = shops
      .map(({ id, ...shop }) => {
        const own = stock.get(id) ?? NO_STOCK;
        return { ...shop, inStock: own.inStock, conditions: conditionsOf(own) };
      })
      .filter(
        (row) => !query.condition || row.conditions.includes(query.condition),
      )
      .sort(
        (a, b) =>
          byName.compare(a.name, b.name) || a.slug.localeCompare(b.slug),
      );
    const cities = Object.values(City)
      .map((city) => ({
        city,
        count: rows.filter((row) => row.city === city).length,
      }))
      .filter(({ count }) => count > 0);
    return {
      items: query.city ? rows.filter((row) => row.city === query.city) : rows,
      cities,
    };
  }

  /** The approved shop of `slug`; null for any other status as for an unknown slug. */
  async findApproved(slug: string): Promise<PublicStoreDto | null> {
    const shop = await this.prisma.store.findFirst({
      where: { slug, status: 'APPROVED' },
      select: {
        ...PUBLIC_COLUMNS,
        address: true,
        about: true,
        hours: true,
        activityType: true,
        reviewedAt: true,
        createdAt: true,
      },
    });
    if (!shop) return null;
    const { id, reviewedAt, createdAt, ...rest } = shop;
    const own = (await this.stock.read([id])).get(id) ?? NO_STOCK;
    // An ownerless seed shop was never reviewed: it has been on Binah Shelf since it was made.
    return {
      ...rest,
      since: monthOf(reviewedAt ?? createdAt),
      inStock: own.inStock,
      usedInStock: own.usedInStock,
    };
  }
}
