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

  it("an English plural that drops the French #, or a plural/select without other, is named", () => {
    const french = {
      cart: {
        lines: "{count, plural, one {# livre} other {# livres}}",
        some: "{count, plural, one {# livre} other {# livres}}",
        kept: "{count, plural, one {# livre} other {# livres}}",
        kind: "{kind, select, a {A} other {B}}",
        zero: "{count, plural, =0 {Aucun livre} other {Des livres}}",
      },
    };
    const english = {
      cart: {
        lines: "{count, plural, one {a book} other {books}}",
        some: "{count, plural, one {# book}}",
        kept: "{count, plural, one {a book} other {# books}}",
        kind: "{kind, select, a {A} b {B}}",
        zero: "{count, plural, =0 {No book} other {Books}}",
      },
    };
    expect(icuGaps(french, english)).toEqual([
      "cart.lines — fr shows the number of {count} (#), en never does",
      "cart.some — en {count, plural} has no other branch",
      "cart.kind — en {kind, select} has no other branch",
    ]);
    expect(icuGaps({ a: { b: "{n, plural, one {#}}" } }, { a: { b: "{n, plural, one {#} other {#}}" } })).toEqual(["a.b — fr {n, plural} has no other branch"]);
  });

  it("an English plural of a count French shows must show it in its other branch; only a count may become a plural", () => {
    const french = {
      cart: {
        books: "{count} livres",
        kept: "{count} livres",
        named: "{count} livres",
        order: "{name} a commandé",
        rank: "{n, selectordinal, one {#er} other {#e}}",
        total: "{total, number} livres",
      },
    };
    const english = {
      cart: {
        books: "{count, plural, one {a book} other {books}}",
        kept: "{count, plural, one {a book} other {# books}}",
        named: "{count, plural, one {a book} other {{count} books}}",
        order: "{name, plural, one {# ordered} other {# ordered}}",
        rank: "{n, selectordinal, one {first} other {later}}",
        total: "{total, plural, one {one book} other {books}}",
      },
    };
    expect(icuGaps(french, english)).toEqual([
      "cart.books — fr shows {count}, en's other branch never does",
      "cart.order — fr {name:text} ≠ en {name:plural}",
      "cart.rank — fr shows the number of {n} (#), en never does",
      "cart.total — fr shows {total}, en's other branch never does",
    ]);
  });

  it("an English plural or selectordinal that shows # somewhere but not in other is named (review 3)", () => {
    const french = {
      cart: {
        books: "{count, plural, one {# livre} other {# livres}}",
        rank: "{n, selectordinal, other {#e}}",
        named: "{count, plural, one {# livre} other {# livres}}",
      },
    };
    const english = {
      cart: {
        books: "{count, plural, one {# book} other {books}}",
        rank: "{n, selectordinal, one {#st} other {th}}",
        named: "{count, plural, one {# book} other {{count} books}}",
      },
    };
    expect(icuGaps(french, english)).toEqual([
      "cart.books — fr shows {count} in its other branch, en's other branch never does",
      "cart.rank — fr shows {n} in its other branch, en's other branch never does",
    ]);
  });

  it("a rich-text tag left open or closed out of order is named, as formatjs would throw (review 3)", () => {
    const french = { a: { open: "Lire <link>ici</link>", order: "<b><i>x</i></b>", nested: "{c, plural, other {<b>#</b>}}" } };
    const english = { a: { open: "Read <link>here", order: "<b><i>x</b></i>", nested: "{c, plural, other {<b>#}</b>}" } };
    const gaps = icuGaps(french, english);
    expect(gaps).toHaveLength(3);
    expect(gaps[0]).toMatch(/^a\.open — unclosed <link>/);
    expect(gaps[1]).toMatch(/^a\.order — <\/b> closes no open <b>/);
    expect(gaps[2]).toMatch(/^a\.nested — unclosed <b>/);
  });

  it("an English select branch that drops what the French same branch shows is named (review 3)", () => {
    const french = { a: { here: "{g, select, female {{name} est là} other {{name} est là}}", ok: "{g, select, female {Elle} other {{name}}}" } };
    const english = { a: { here: "{g, select, female {She is here} other {{name} is here}}", ok: "{g, select, female {She} other {{name}}}" } };
    expect(icuGaps(french, english)).toEqual(["a.here — en branch g → female drops {name}"]);
  });

  it("a message ICU cannot read is named too", () => {
    expect(icuGaps({ a: { b: "{count, plural, one {x}" } }, { a: { b: "x" } })[0]).toMatch(/^a\.b — unclosed/);
  });

  it("every English message carries the French one's arguments, with the same types", () => {
    expect(icuGaps(fr as MessageTree, en as MessageTree)).toEqual([]);
  });
});
