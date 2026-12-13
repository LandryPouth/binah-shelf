import { describe, expect, it } from "vitest";
import { pendingShopSql, sqlString, topUpStockSql } from "./db-sql";

describe("sqlString", () => {
  it("doubles single quotes", () => {
    expect(sqlString("L’Escale d'Akwa")).toBe("'L’Escale d''Akwa'");
  });
});

describe("topUpStockSql", () => {
  it("names the copy by book and shop slugs, quoted", () => {
    const sql = topUpStockSql({ book: "les-impatientes", shop: "page-237", free: 20 });
    expect(sql).toContain("b.slug = 'les-impatientes'");
    expect(sql).toContain("s.slug = 'page-237'");
  });

  it("writes the stock movement with the quantity, so the history still ends at it", () => {
    const sql = topUpStockSql({ book: "x", shop: "y", free: 20 });
    expect(sql).toContain('INSERT INTO "StockMovement"');
    expect(sql).toContain("'MANUAL_ADJUSTMENT'");
    expect(sql).toContain('UPDATE "Listing"');
    expect(sql).toContain('"reservedQuantity" + 20');
  });

  it("refuses a non-positive margin", () => {
    expect(() => topUpStockSql({ book: "x", shop: "y", free: 0 })).toThrow();
  });
});

describe("pendingShopSql", () => {
  it("writes a PENDING application owned by the account, never approved", () => {
    const sql = pendingShopSql({ ownerEmail: "e2e.applicant@binah.local", slug: "e2e-1", name: "Librairie E2E" });
    expect(sql).toContain("'PENDING'");
    expect(sql).not.toContain("'APPROVED'");
    expect(sql).toContain("'e2e.applicant@binah.local'");
    expect(sql).toContain("'e2e-1'");
  });
});
