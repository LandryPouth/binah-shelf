import { IntlError, IntlErrorCode } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { fallbackFor, onMessageError } from "@/i18n/missing-message";

const missing = new IntlError(IntlErrorCode.MISSING_MESSAGE, "Could not resolve `cart.gone` in messages for locale `en`.");
const french = (path: string) => ({ "cart.gone": "Panier perdu" })[path];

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
});
