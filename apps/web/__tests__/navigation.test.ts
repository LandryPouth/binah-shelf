import { describe, expect, it } from "vitest";
import { activeReaderLink, activeReaderTab, activeSellerTab } from "@/lib/navigation";

describe("reader tab by route", () => {
  it.each([
    ["/", "home"],
    ["/search", "search"],
    ["/search?q=amal", "search"],
    ["/books/les-impatientes", "search"],
    ["/stores", "stores"],
    ["/stores/page-237", "stores"],
    ["/cart", "cart"],
    ["/account", "me"],
    ["/help", "me"],
  ])("%s → %s", (path, tab) => {
    expect(activeReaderTab(path)).toBe(tab);
  });

  it("the shelf is the top bar's: no tab stands for it (owner, 01/01/2027)", () => {
    expect(activeReaderTab("/shelf")).toBeUndefined();
    expect(activeReaderLink("/shelf")).toBe("shelf");
  });

  it("a prefix is a whole segment: /storesx is not /stores", () => {
    expect(activeReaderTab("/storesx")).toBeUndefined();
  });

  it("signed out, « Moi » opens the sign-in: a public page of its group (/requests) marks no tab (story 16-04)", () => {
    expect(activeReaderTab("/requests", false)).toBeUndefined();
    expect(activeReaderTab("/requests", true)).toBe("me");
    expect(activeReaderTab("/search", false)).toBe("search");
  });

  it("an unknown route marks no tab", () => {
    expect(activeReaderTab("/nope")).toBeUndefined();
  });
});

describe("reader top bar link by route", () => {
  it.each([
    ["/", undefined],
    ["/search", "books"],
    ["/books/les-impatientes", "books"],
    ["/stores/page-237", "stores"],
    ["/cart", "cart"],
    ["/shelf", "shelf"],
    ["/account", "account"],
    ["/help", undefined],
  ])("%s → %s", (path, link) => {
    expect(activeReaderLink(path)).toBe(link);
  });
});

describe("seller tab by route", () => {
  it.each([
    ["/seller", "storefront"],
    ["/seller/ratings", "storefront"],
    ["/seller/reliability", "storefront"],
    ["/seller/stock", "stock"],
    ["/seller/orders", "orders"],
    ["/seller/orders/42", "orders"],
    ["/seller/requests", "requests"],
    ["/seller/money", "money"],
    ["/seller/settings", "settings"],
  ])("%s → %s", (path, tab) => {
    expect(activeSellerTab(path)).toBe(tab);
  });

  it("/seller is exact: /seller/unknown marks no tab", () => {
    expect(activeSellerTab("/seller/unknown")).toBeUndefined();
  });
});
