import { describe, expect, it } from "vitest";
import { modalHref, withParams } from "@/lib/overlays";

describe("global overlays in the address", () => {
  it("opens a modal over the current page, keeping its query", () => {
    expect(modalHref("/search", "q=amal", "login")).toBe("/search?q=amal&modal=login");
    expect(modalHref("/", "", "signup", { next: "/cart" })).toBe("/?next=%2Fcart&modal=signup");
  });

  it("removes parameters set to null, and the ? with the last one", () => {
    expect(withParams("/books/x", "modal=login&next=%2Fcart&q=a", { modal: null, next: null })).toBe("/books/x?q=a");
    expect(withParams("/", "modal=login", { modal: null })).toBe("/");
  });
});
