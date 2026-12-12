import { IntlError, IntlErrorCode } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { fallbackFor, onMessageError } from "@/i18n/missing-message";

const missing = new IntlError(IntlErrorCode.MISSING_MESSAGE, "Could not resolve `cart.gone` in messages for locale `en`.");
const formatting = new IntlError(IntlErrorCode.FORMATTING_ERROR, "The intl string context variable \"available\" was not provided.");
const french = (path: string) =>
  ({ "cart.gone": "Panier perdu", "cart.left": "Il reste {available} exemplaires", "cart.lines": "{count, plural, one {# livre} other {# livres}}", "cart.terms": "Lire <link>les conditions</link>" })[path];

describe("a missing message (story 12-07)", () => {
  it("is logged with its key, in production too", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    onMessageError(missing);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[i18n\] missing message: .*cart\.gone/));
  });

  it("shows its key in development only; production shows the French message, else nothing", () => {
    expect(fallbackFor("development", french)({ key: "gone", namespace: "cart", error: missing })).toBe("cart.gone");
    expect(fallbackFor("test", french)({ key: "gone", namespace: "cart", error: missing })).toBe("cart.gone");
    expect(fallbackFor("production", french)({ key: "gone", namespace: "cart", error: missing })).toBe("Panier perdu");
    expect(fallbackFor("production", french)({ key: "other", namespace: "cart", error: missing })).toBe("");
  });

  it("in production, falls back to French only for a missing plain message: never raw ICU, never on a formatting error", () => {
    const prod = fallbackFor("production", french);
    expect(prod({ key: "gone", namespace: "cart", error: formatting })).toBe("");
    expect(prod({ key: "left", namespace: "cart", error: missing })).toBe("");
    expect(prod({ key: "lines", namespace: "cart", error: missing })).toBe("");
    expect(prod({ key: "terms", namespace: "cart", error: missing })).toBe("");
    expect(prod({ key: "gone", namespace: "cart", error: missing })).toBe("Panier perdu");
  });
});
