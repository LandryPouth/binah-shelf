import { describe, expect, it } from "vitest";
import { createApiClient, type BookPage } from "@binah/openapi-client";
import { getBookPage, markedOffer, teaser } from "@/lib/books";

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
      description: null,
      handover: { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null },
    },
  ],
  shopsCount: 1,
  minPriceXaf: 7500,
  maxPriceXaf: 7500,
  sameRayon: [],
  otherTitles: [],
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
