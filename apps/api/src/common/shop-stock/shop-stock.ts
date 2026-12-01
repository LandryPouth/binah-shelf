/**
 * How many copies a shop has in stock (story 03-05), for the public shop pages. The shops
 * module may not read the catalogue (boundaries of epic 03: `shops` → `catalog` is forbidden),
 * and copies are not its own: it asks through this interface, which the catalogue implements
 * on its seam (`catalog/shop-stock.service.ts`, `in-stock-copies.ts`) and provides to the
 * whole application (`ShopStockModule`, global).
 */
export type ShopStock = {
  /** Copies in stock (rule P3: the sum of their quantities above zero). */
  inStock: number;
  /** Of which used (any condition but new). */
  usedInStock: number;
};

export abstract class ShopStockReader {
  /**
   * The stock of each of `storeIds` that is an approved shop with at least one copy in
   * stock; a shop with none, or not approved, is absent from the map.
   */
  abstract read(storeIds: readonly string[]): Promise<Map<string, ShopStock>>;
}
