import { describe, expect, it } from "vitest";
import { fetchIsbnSuggestions, suggestsFor, typedPartOf } from "@/lib/isbn-suggestions";

/** Story 15-09: what the ISBN field asks about, and how a suggestion shows what was typed. */
describe("the ISBN suggestions (story 15-09)", () => {
  it("asks from 4 characters, without spaces and hyphens, never for a complete valid ISBN", () => {
    expect(suggestsFor("978")).toBeNull();
    expect(suggestsFor("978-2")).toBe("9782");
    expect(suggestsFor(" 2 07 0")).toBe("2070");
    expect(suggestsFor("9782070360024")).toBeNull(); // complete and valid: 15-07's lookup
    expect(suggestsFor("2070360024")).toBeNull();
    expect(suggestsFor("9782070360025")).toBe("9782070360025"); // wrong check digit: « Vouliez-vous dire… »
    expect(suggestsFor("207036002x")).toBe("207036002X");
    expect(suggestsFor("97820703600241")).toBeNull();
    expect(suggestsFor("97a2")).toBeNull();
  });

  it("cuts the typed part out of the ISBN, after 978 for an old ISBN-10's digits", () => {
    expect(typedPartOf("9782070360024", "9782-07")).toEqual(["", "978207", "0360024"]);
    expect(typedPartOf("9782070360024", "20703")).toEqual(["978", "20703", "60024"]);
    expect(typedPartOf("9782070360024", "9782070360025")).toEqual(["", "", "9782070360024"]);
  });

  it("a failure is no answer, never an error", async () => {
    const send = (status: number) => (async () => new Response(null, { status })) as typeof fetch;
    expect(await fetchIsbnSuggestions("9782", undefined, send(429))).toBeNull();
    expect(await fetchIsbnSuggestions("9782", undefined, send(403))).toBeNull();
    expect(await fetchIsbnSuggestions("9782", undefined, (async () => Promise.reject(new TypeError("offline"))) as typeof fetch)).toBeNull();
    const body = { suggestions: [], typoOf: null };
    expect(await fetchIsbnSuggestions("9782", undefined, (async () => Response.json(body)) as typeof fetch)).toEqual(body);
  });
});
