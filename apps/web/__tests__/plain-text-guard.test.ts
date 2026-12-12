import { SHOP_NAME_GUARD_CASES, TEXT_GUARD_CASES } from "@binah/shared";
import { describe, expect, it } from "vitest";
import { CLIENT_NAMESPACES } from "@/lib/client-messages";
import { contactProblem } from "@/lib/plain-text-guard";
import { refusedContact } from "@/lib/seller-listings";

describe("the web's contact-details guard (story 14-02)", () => {
  describe("shared cases: the same verdict as the API (TEXT_GUARD_CASES of @binah/shared)", () => {
    for (const [input, expected] of TEXT_GUARD_CASES) {
      // The length is the field's own rule on the web: « tooLong » is not this guard's.
      if (expected === "tooLong") continue;
      it(`${JSON.stringify(input)} → ${expected}`, () => {
        expect(contactProblem(input, { multiline: true })).toBe(expected === "ok" ? null : expected);
      });
    }
  });

  describe("the shop name: phones and emails only, as the API (SHOP_NAME_GUARD_CASES of @binah/shared)", () => {
    for (const [input, expected] of SHOP_NAME_GUARD_CASES) {
      it(`${JSON.stringify(input)} → ${expected}`, () => {
        expect(contactProblem(input, { kinds: ["phone", "email"] })).toBe(expected === "ok" ? null : expected);
      });
    }
  });

  it("a line break is flattened on a one-line field, so a number split over two lines is still seen", () => {
    expect(contactProblem("appelez le 6 99\n12 34 56")).toBe("phone");
  });

  it("the API's rule names on a field read back as the reason, other fields ignored", () => {
    const details = [
      { field: "priceXaf", rules: ["min"] },
      { field: "description", rules: ["TEXT_CONTAINS_LINK"] },
    ];
    expect(refusedContact(details, "description")).toBe("contact:link");
    expect(refusedContact(details, "sellerRef")).toBeUndefined();
    expect(refusedContact([{ field: "description", rules: ["listingText"] }], "description")).toBeUndefined();
    expect(refusedContact(undefined, "description")).toBeUndefined();
  });

  it("the pages that warn send the warnings' words to the browser", () => {
    for (const segment of ["listingForm", "storefront", "onboarding"] as const) expect(CLIENT_NAMESPACES[segment]).toContain("contactGuard");
  });
});
