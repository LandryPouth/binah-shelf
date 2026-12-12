import { describe, expect, it } from "vitest";
import { onlyProtected, protect, restore } from "./protect.js";
import { PROTECT_CORPUS } from "./protect.corpus.js";

describe("protect and restore (story 12-05, R1)", () => {
  describe("corpus", () => {
    it.each(PROTECT_CORPUS)("$name", ({ text, kept }) => {
      const { masked, table } = protect(text);
      // What leaves the server holds none of the protected pieces…
      for (const piece of kept) expect(masked).not.toContain(piece);
      expect([...table].sort()).toEqual([...kept].sort());
      // …and the round trip (a provider that changes nothing) gives the text back.
      expect(restore(masked, table)).toBe(text);
    });
  });

  it("the story's sentence reaches the provider without the number, the email or the amount, and comes back whole", () => {
    const text = "Appelez le 6 99 12 34 56 ou écrivez à page237@mail.cm, 7 500 F";
    const { masked, table } = protect(text);
    expect(masked).toBe('Appelez le <x id="0"/> ou écrivez à <x id="1"/>, <x id="2"/>');
    const translated = 'Call <x id="0"/> or write to <x id="1"/>, <x id="2"/>';
    expect(restore(translated, table)).toBe("Call 6 99 12 34 56 or write to page237@mail.cm, 7 500 F");
  });

  it("escapes the text first: a writer's own markup never becomes a tag", () => {
    const { masked, table } = protect('Lire <x id="0"/> & <b>gras</b>');
    expect(table).toEqual([]);
    expect(masked).toBe("Lire &lt;x id=&quot;0&quot;/&gt; &amp; &lt;b&gt;gras&lt;/b&gt;");
    expect(restore(masked, table)).toBe('Lire <x id="0"/> & <b>gras</b>');
  });

  it("tags may come back moved and with other spacing", () => {
    const { table } = protect("Appelez le 699123456 ou le 677123456");
    expect(restore('Call <x id="1" /> or <x  id="0"/>', table)).toBe("Call 677123456 or 699123456");
  });

  describe("a restore that does not find every tag once gives null (the caller shows the original, failed)", () => {
    const { table } = protect("Appelez le 699123456 ou le 677123456");
    it.each([
      ["a tag missing", 'Call <x id="0"/>'],
      ["a tag twice", 'Call <x id="0"/> or <x id="0"/> and <x id="1"/>'],
      ["an unknown tag", 'Call <x id="0"/> or <x id="1"/> or <x id="7"/>'],
      ["another tag", 'Call <x id="0"/> <b>or</b> <x id="1"/>'],
    ])("%s", (_, translated) => {
      expect(restore(translated, table)).toBeNull();
    });
  });

  it("a text with nothing protected round-trips with an empty table", () => {
    const { masked, table } = protect("Bon état");
    expect(masked).toBe("Bon état");
    expect(table).toEqual([]);
    expect(restore("Good condition", table)).toBe("Good condition");
  });

  it("an entity beyond Unicode's range stays as written instead of throwing", () => {
    expect(restore("Good &#99999999; and &#x110000; &#233;", [])).toBe("Good &#99999999; and &#x110000; é");
  });

  it("a text of protected pieces and punctuation is nothing to translate, its escapes included (review round 3 of 12-05)", () => {
    expect(onlyProtected(protect("699123456 & page237@mail.cm").masked)).toBe(true);
    expect(onlyProtected(protect("699123456 <> \"page237@mail.cm\" '").masked)).toBe(true);
    expect(onlyProtected(protect("699123456 & bon état").masked)).toBe(false);
  });
});
