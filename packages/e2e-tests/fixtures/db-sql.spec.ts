import { describe, expect, it, vi } from "vitest";
import { pendingShopSql, sqlString, topUpStockSql, withE2eDb } from "./db-sql";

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

describe("withE2eDb", () => {
  // Port 1 on loopback: if the guard let these through, the connection attempt would fail with
  // ECONNREFUSED instead of the refusal; the callback must never run either way.
  it("refuses binah_test before connecting", async () => {
    const fn = vi.fn();
    await expect(withE2eDb("postgresql://u:p@127.0.0.1:1/binah_test", fn)).rejects.toThrow(/Suite E2E refusée.*binah_test/);
    expect(fn).not.toHaveBeenCalled();
  });

  it("refuses a hosted database before connecting", async () => {
    const fn = vi.fn();
    await expect(withE2eDb("postgresql://u:p@db.example.com:1/binah_e2e", fn)).rejects.toThrow(/hôte non local/);
    expect(fn).not.toHaveBeenCalled();
  });
});
