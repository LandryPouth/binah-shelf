import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import en from "../messages/en.json";
import { leafKeys, type MessageTree, messageAt, parityGaps } from "./text-checks";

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

describe("English punctuation (story 16-04)", () => {
  it("no French guillemets « » in en.json: English quotes “ ”", () => {
    const french = leafKeys(en as MessageTree).filter((key) => /[«»]/.test(messageAt(en as MessageTree, key) ?? ""));
    expect(french).toEqual([]);
  });
});
