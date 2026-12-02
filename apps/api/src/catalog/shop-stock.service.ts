import { Global, Injectable, Module } from '@nestjs/common';
import {
  ShopStockReader,
  type ShopStock,
} from '../common/shop-stock/shop-stock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { stockPerShop } from './in-stock-copies.js';

/** The catalogue's answer to `ShopStockReader` (story 03-05): read on the seam, nowhere else. */
@Injectable()
export class CatalogShopStock extends ShopStockReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(storeIds: readonly string[]): Promise<Map<string, ShopStock>> {
    if (storeIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      (ShopStock & { storeId: string })[]
    >(stockPerShop([...storeIds]));
    return new Map(
      rows.map(({ storeId, inStock, usedInStock }) => [
        storeId,
        { inStock, usedInStock },
      ]),
    );
  }
}

/**
 * Provides `ShopStockReader` to every module (global), so the shops module asks for it
 * without importing the catalogue.
 */
@Global()
@Module({
  providers: [{ provide: ShopStockReader, useClass: CatalogShopStock }],
  exports: [ShopStockReader],
})
export class ShopStockModule {}
