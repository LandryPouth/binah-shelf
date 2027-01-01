import { describe, expect, it } from "vitest";
import { createApiClient, type BookPage } from "@binah/openapi-client";
import { getBookPage, languageChoices, markedOffer, offersIn, teaser } from "@/lib/books";

function clientAnswering(status: number, body: unknown, seen: string[] = []) {
  const fetch = async (input: URL | RequestInfo) => {
    seen.push(input instanceof Request ? input.url : String(input));
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return createApiClient("http://api.test", { fetch });
}

// Typed as the API contract, so typecheck catches a fixture drifting from the DTO.
const page: BookPage = {
  slug: "les-impatientes",
  addresses: { fr: "les-impatientes", en: "les-impatientes" },
  title: "Les Impatientes",
  author: "Djaïli Amadou Amal",
  isbn: null,
  rayon: "ROMANS",
  language: "fr",
  publisher: null,
  publishedYear: null,
  format: null,
  pages: null,
  summary: null,
  picture: null,
  coverCredit: null,
  offers: [
    {
      listingId: "8b0c7d7e-1c1f-4f63-9a43-1f0f3a4b5c6d",
      store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" },
      priceXaf: 7500,
      condition: "NEW",
      quantity: 3,
      photos: [],
      coverIncluded: false,
      tableOfContentsUrl: null,
      language: "fr",
      title: null,
      description: null,
      handover: { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null },
    },
  ],
  shopsCount: 1,
  minPriceXaf: 7500,
  maxPriceXaf: 7500,
  sameRayon: [],
  otherTitles: [],
  joinable: false,
};

describe("getBookPage", () => {
  it("returns the book page the API sends", async () => {
    await expect(getBookPage("les-impatientes", clientAnswering(200, page))).resolves.toEqual(page);
  });

  it("never sends the address's ?listing=: the API lists every offer (story 04-09)", async () => {
    const seen: string[] = [];
    await getBookPage("les-impatientes", clientAnswering(200, page, seen));
    expect(seen).toEqual(["http://api.test/v1/books/les-impatientes"]);
  });

  it("returns null when the API answers 404", async () => {
    await expect(getBookPage("nope", clientAnswering(404, { message: "Not Found" }))).resolves.toBeNull();
  });

  it("throws on any other failure, naming the status", async () => {
    await expect(getBookPage("x", clientAnswering(500, { message: "boom" }))).rejects.toThrow(/status 500/);
  });
});

describe("markedOffer", () => {
  const offers = [{ listingId: "a" }, { listingId: "b" }];

  it("the address's listing when it is one of the offers (the first of several)", () => {
    expect(markedOffer("b", offers)).toBe("b");
    expect(markedOffer(["a", "b"], offers)).toBe("a");
  });

  it("an upper-case id is the same offer (ids are lower case)", () => {
    const id = "8b0c7d7e-1c1f-4f63-9a43-1f0f3a4b5c6d";
    expect(markedOffer(id.toUpperCase(), [{ listingId: id }])).toBe(id);
  });

  it("a sold-out, withdrawn or another book's copy, or none: nothing marked", () => {
    expect(markedOffer("gone", offers)).toBeNull();
    expect(markedOffer(undefined, offers)).toBeNull();
    expect(markedOffer("a", [])).toBeNull();
  });
});

describe("the choice of language (story 15-13)", () => {
  const offer = (listingId: string, shop: string, priceXaf: number, language: string | null) => ({ listingId, store: { slug: shop }, priceXaf, language });
  const offers = [offer("en", "ngoa", 3000, "en"), offer("fr", "ngoa", 6000, "fr"), offer("comptoir", "comptoir", 8500, "fr"), offer("none", "atelier", 9000, null)];

  it("one choice per language with its copies: the page's first, then by code, unknown last", () => {
    expect(languageChoices(offers, "fr")).toEqual([
      { key: "fr", language: "fr", count: 2 },
      { key: "en", language: "en", count: 1 },
      { key: "unknown", language: null, count: 1 },
    ]);
    expect(languageChoices(offers, "en").map((c) => c.key)).toEqual(["en", "fr", "unknown"]);
  });

  it("one language only, or none: no choice; a language and copies of none: two", () => {
    expect(languageChoices([offers[1]!, offers[2]!], "fr")).toEqual([]);
    expect(languageChoices([offers[3]!], "fr")).toEqual([]);
    expect(languageChoices([], "fr")).toEqual([]);
    expect(languageChoices([offers[1]!, offers[3]!], "fr").map((c) => c.key)).toEqual(["fr", "unknown"]);
  });

  it("?language= keeps its copies, their shops and prices; unknown: the copies of no known language", () => {
    expect(offersIn(offers, "fr", null)).toEqual({ chosen: "fr", offers: [offers[1], offers[2]], shopsCount: 2, minPriceXaf: 6000, maxPriceXaf: 8500 });
    expect(offersIn(offers, "unknown", null)).toEqual({ chosen: "unknown", offers: [offers[3]], shopsCount: 1, minPriceXaf: 9000, maxPriceXaf: 9000 });
  });

  it("ignored: none, unknown code, repeated, no copy here, one language only, or a marked copy of another language", () => {
    for (const asked of [undefined, "de", "xx-yy", "", ["fr", "en"], ["fr"]]) expect(offersIn(offers, asked, null), String(asked)).toBeNull();
    expect(offersIn([offers[1]!, offers[2]!], "fr", null)).toBeNull();
    expect(offersIn(offers, "fr", "en")).toBeNull();
    expect(offersIn(offers, "fr", "comptoir")?.chosen).toBe("fr");
  });
});

describe("teaser", () => {
  it("keeps a short first sentence whole", () => {
    expect(teaser("Un roman court. Puis une suite.")).toBe("Un roman court.");
    expect(teaser("Ramla, Hindou et Safira : trois femmes du Sahel")).toBe("Ramla, Hindou et Safira");
  });

  it("does not end a sentence on an abbreviation", () => {
    expect(teaser("M. Dupont ouvre une librairie. Puis tout change.")).toBe("M. Dupont ouvre une librairie.");
  });

  it("never returns an empty value: the start of the text instead", () => {
    expect(teaser(" : un recueil de nouvelles.")).toBe(": un recueil de nouvelles.");
    expect(teaser("   ")).toBe("");
  });

  it("cuts a long one at a word, with an ellipsis", () => {
    const text = teaser("Trois femmes du Sahel, trois destins liés par le mariage forcé et la polygamie.");
    expect(text).toBe("Trois femmes du Sahel, trois destins liés par le mariage…");
    expect(text.length).toBeLessThanOrEqual(61);
  });
});
