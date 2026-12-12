import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import en from "../messages/en.json";
import { type MessageTree, parityGaps } from "./text-checks";

describe("catalogue parity (story 12-07)", () => {
  it("a key added to fr.json only is named, and so is one in en.json only", () => {
    const french = { cart: { title: "Panier", empty: "Votre panier est vide" } };
    const english = { cart: { title: "Cart" }, extra: { only: "x" } };
    expect(parityGaps(french, english)).toEqual([
      "cart.empty — in fr.json, missing from en.json",
      "extra.only — in en.json, missing from fr.json",
    ]);
  });

  it("every leaf key of fr.json is in en.json, and the reverse", () => {
    expect(parityGaps(fr as MessageTree, en as MessageTree)).toEqual([]);
  });
});
