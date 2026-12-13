import { HANDOVER_MODES } from "@binah/shared";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

/**
 * Owner's decision of 12/12/2026 (story 07-08): two modes only, « Livraison » or « Retrait à la
 * boutique »; the shop delivers itself, so no screen names a deliverer, a courier or a partner.
 */
const NAMESPACES = ["book", "checkout", "cart", "orders", "sellerSettings", "sellerParcels", "sellerParcel", "sell", "listingForm"] as const;
const FORBIDDEN = /livreur|coursier|partenaire|courier|partner|deliverer|livraison par la boutique|shop delivery/i;

/** Every string of a namespace, with its path: `checkout.modes.SELLER_DELIVERY = Livraison`. */
function strings(value: unknown, path: string): string[] {
  if (typeof value === "string") return [`${path} = ${value}`];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`));
  return [];
}

describe("delivery wording (story 07-08)", () => {
  it("no carrier word in the buyer namespaces of fr.json and en.json", () => {
    for (const [locale, messages] of [
      ["fr", fr],
      ["en", en],
    ] as const) {
      const found = NAMESPACES.flatMap((namespace) => strings((messages as Record<string, unknown>)[namespace], `${locale}.${namespace}`)).filter((line) =>
        FORBIDDEN.test(line.slice(line.indexOf(" = "))),
      );
      expect(found).toEqual([]);
    }
  });

  it("the two modes read « Livraison » and « Retrait à la boutique » wherever a buyer sees them", () => {
    // Every mode-keyed list names exactly the two modes of packages/shared, with one wording per language.
    const words = { fr: { SELLER_DELIVERY: "Livraison", CUSTOMER_PICKUP: "Retrait à la boutique" }, en: { SELLER_DELIVERY: "Delivery", CUSTOMER_PICKUP: "Pickup at the shop" } };
    for (const [locale, messages] of [
      ["fr", fr],
      ["en", en],
    ] as const) {
      for (const namespace of ["checkout", "orders", "sellerParcels"] as const) {
        const modes = messages[namespace].modes as Record<string, string>;
        expect(Object.keys(modes).sort(), `${locale}.${namespace}.modes`).toEqual([...HANDOVER_MODES].sort());
        expect(modes, `${locale}.${namespace}.modes`).toEqual(words[locale]);
      }
    }
    expect(fr.book.receive.pickupTitle).toBe("Retrait à la boutique");
    expect(en.book.receive.pickupTitle).toBe("Pickup at the shop");
  });
});
