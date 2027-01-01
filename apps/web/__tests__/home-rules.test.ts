import type { ApiClient, BookPage, HomeData } from "@binah/openapi-client";
import { describe, expect, it, vi } from "vitest";
import type { DiscoverAnswer } from "@/lib/discover";
import { type Block, blockAt, glideAt, nextStop } from "@/lib/home-blocks";
import { realCover } from "@/lib/kept-covers";
import { boughtWith, comparable, getPriceComparison, offersToCompare } from "@/lib/price-compare";
import { getShopWindows } from "@/lib/shop-windows";

/** The pure rules of the public home's sections. */

type Shelved = Extract<DiscoverAnswer, { ok: true }>["data"]["popular"][number];
const book = (slug: string, { shops = 3, price = 3000, covered = true } = {}) =>
  ({ slug, title: slug, author: "A", photoUrl: covered ? `/c/${slug}.webp` : null, photoIsCover: covered, shopsCount: shops, minPriceXaf: price }) as Shelved;
const answer = (popular: Shelved[], novels: Shelved[] = []): DiscoverAnswer => ({ ok: true, data: { popular, rayons: [{ rayon: "ROMANS", books: novels }] } });
const offer = (shop: string, priceXaf: number, language = "fr") => ({ listingId: `${shop}-${priceXaf}`, store: { slug: shop }, priceXaf, language }) as unknown as BookPage["offers"][number];

const client = (data: unknown) => ({ GET: vi.fn().mockResolvedValue({ data }) }) as unknown as ApiClient;
const down = () => ({ GET: vi.fn().mockRejectedValue(new Error("down")) }) as unknown as ApiClient;

describe("home-blocks: where one gesture leads", () => {
  /** A hero, a screen, a block twice the screen, a last one; on an 800 px screen. */
  const blocks: Block[] = [
    { top: 0, bottom: 800 },
    { top: 800, bottom: 1600 },
    { top: 1600, bottom: 3200 },
    { top: 3200, bottom: 4000 },
  ];

  it("knows the block at a height", () => {
    expect([0, 799, 800, 2000, 9000].map((y) => blockAt(blocks, y))).toEqual([0, 0, 1, 2, 3]);
  });

  it("goes to the next block, or back to the top of this one, then to the one before", () => {
    expect(nextStop(blocks, 0, 800, 1)).toBe(800);
    expect(nextStop(blocks, 800, 800, 1)).toBe(1600);
    expect(nextStop(blocks, 950, 800, -1)).toBe(800);
    expect(nextStop(blocks, 800, 800, -1)).toBe(0);
  });

  it("leaves the browser to scroll inside a block taller than the screen, and past either end", () => {
    expect(nextStop(blocks, 1600, 800, 1)).toBeNull();
    expect(nextStop(blocks, 2000, 800, -1)).toBeNull();
    // At the tall block's foot, the next one; coming back up, its foot.
    expect(nextStop(blocks, 2400, 800, 1)).toBe(3200);
    expect(nextStop(blocks, 3200, 800, -1)).toBe(2400);
    expect(nextStop(blocks, 0, 800, -1)).toBeNull();
    expect(nextStop(blocks, 3200, 800, 1)).toBeNull();
    expect(nextStop([], 0, 800, 1)).toBeNull();
  });

  it("glides from one place to the other, halfway at half the time", () => {
    expect([0, 0.5, 1].map((share) => glideAt(100, 900, share))).toEqual([100, 500, 900]);
  });
});

describe("price-compare", () => {
  it("compares only books with a real cover in three shops or more, a novel first, then the most shops", () => {
    const answered = answer([book("many", { shops: 5 }), book("two", { shops: 2 }), book("drawn", { covered: false })], [book("novel")]);
    expect(comparable(answered).map(({ slug }) => slug)).toEqual(["novel", "many"]);
    expect(comparable({ ok: false })).toEqual([]);
  });

  it("keeps each shop's cheapest copy, in the language most shops have, cheapest first", () => {
    const offers = [offer("a", 5000), offer("a", 4000), offer("b", 6000), offer("c", 1000, "en"), offer("d", 3000)];
    expect(offersToCompare(offers).map((kept) => kept.listingId)).toEqual(["d-3000", "a-4000", "b-6000"]);
    expect(offersToCompare([])).toEqual([]);
  });

  it("buys with the saving another book with a real cover, a novel first, then the dearest", () => {
    const answered = answer(
      [book("itself", { price: 100 }), book("dearest", { price: 900 }), book("over", { price: 1001 }), book("drawn", { price: 950, covered: false })],
      [book("novel", { price: 500 })],
    );
    expect(boughtWith(1000, "itself", answered)?.slug).toBe("novel");
    expect(boughtWith(1000, "novel", answered)?.slug).toBe("dearest");
    expect(boughtWith(50, "itself", answered)).toBeNull();
    expect(boughtWith(1000, "itself", { ok: false })).toBeNull();
  });

  it("is left out when the saving buys nothing, or the book cannot be read", async () => {
    const shelves = Promise.resolve(answer([book("one", { price: 2000 }), book("other", { price: 900000 })]));
    const offers = [offer("a", 2000), offer("b", 2500), offer("c", 3000)];
    await expect(getPriceComparison(shelves, "fr", client({ offers }))).resolves.toBeNull();
    await expect(getPriceComparison(shelves, "fr", down())).resolves.toBeNull();
  });
});

describe("shop-windows", () => {
  const home = Promise.resolve({ stores: [{ slug: "s", name: "S", district: "D", inStock: 9 }] } as HomeData);
  const windowOf = async (items: Shelved[]) => (await getShopWindows(home, "fr", client({ items })))![0]!.books.map(({ slug }) => slug);

  it("puts up to four books whose cover we have", async () => {
    expect(await windowOf([book("a"), book("x", { covered: false }), book("b"), book("c"), book("d"), book("e")])).toEqual(["a", "b", "c", "d"]);
  });

  it("completes a small shop's window to three with its books without a cover", async () => {
    expect(await windowOf([book("x", { covered: false }), book("a"), book("y", { covered: false }), book("z", { covered: false })])).toEqual(["a", "x", "y"]);
    expect(await windowOf([])).toEqual([]);
  });

  it("keeps a shop whose books cannot be read, and is null when the home's call failed", async () => {
    await expect(getShopWindows(home, "fr", down())).resolves.toEqual([{ slug: "s", name: "S", district: "D", inStock: 9, books: [] }]);
    await expect(getShopWindows(Promise.resolve(null), "fr", down())).resolves.toBeNull();
  });
});

describe("kept-covers", () => {
  const record = (title: string, photoUrl: string | null, photoIsCover: boolean) => ({ title, photoUrl, photoIsCover });

  it("takes the record's own cover, else the one kept with the site by title; a copy's photo is not a cover", () => {
    expect(realCover(record("Profit First", "/c/own.webp", true))).toBe("/c/own.webp");
    expect(realCover(record("PROFIT FIRST", "/seed/photo.webp", false))).toBe("/hero-books/profit-first.webp");
    expect(realCover(record("Un livre sans couverture", "/seed/photo.webp", false))).toBeNull();
    expect(realCover(record("Un livre sans couverture", null, true))).toBeNull();
  });
});
