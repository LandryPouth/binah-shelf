import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import en from "../messages/en.json";
import { icuArguments, icuGaps, type MessageTree } from "./text-checks";

describe("ICU arguments (story 12-07)", () => {
  it("reads names and types through plural, select, styles, tags and ICU quoting", () => {
    const args = icuArguments(
      "{count, plural, =0 {Aucun livre} one {# livre de {shop}} other {# livres}} · {total, number} <b>{when, date, short}</b> l’ami '{literal}' {kind, select, a {A} other {B}}",
    );
    expect(Object.fromEntries(args)).toEqual({ count: "plural", shop: "text", total: "number", "<b>": "tag", when: "date", kind: "select" });
  });

  it("an English message that loses {count}, or turns a plural into text, is named", () => {
    const french = { cart: { lines: "{count, plural, one {# livre} other {# livres}}", left: "Il reste {count} exemplaires", ok: "Merci {name}" } };
    const english = { cart: { lines: "{count} books", left: "Few copies left", ok: "Thanks {name}" } };
    expect(icuGaps(french, english)).toEqual([
      "cart.lines — fr {count:plural} ≠ en {count:text}",
      "cart.left — fr {count:text} ≠ en {}",
    ]);
  });

  it("English may pluralise a count French writes plainly, never the reverse", () => {
    const french = { wait: { minutes: "{count} min", lines: "{count, plural, one {# ligne} other {# lignes}}" } };
    const english = { wait: { minutes: "{count, plural, one {# minute} other {# minutes}}", lines: "{count, select, other {lines}}" } };
    expect(icuGaps(french, english)).toEqual(["wait.lines — fr {count:plural} ≠ en {count:select}"]);
  });

  it("a message ICU cannot read is named too", () => {
    expect(icuGaps({ a: { b: "{count, plural, one {x}" } }, { a: { b: "x" } })[0]).toMatch(/^a\.b — unclosed/);
  });

  it("every English message carries the French one's arguments, with the same types", () => {
    expect(icuGaps(fr as MessageTree, en as MessageTree)).toEqual([]);
  });
});
