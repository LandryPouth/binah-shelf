import { describe, expect, it } from "vitest";
import { createApiClient, type BookPage } from "@binah/openapi-client";
import { canonicalBookHref, getBookPage, teaser } from "@/lib/books";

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
  listing: {
    id: "8b0c7d7e-1c1f-4f63-9a43-1f0f3a4b5c6d",
    store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" },
    priceXaf: 7500,
    condition: "NEW",
    quantity: 3,
    photoUrl: null, photos: [],
  },
  lastCopy: false,
  sameRayon: [],
};

describe("getBookPage", () => {
  it("returns the book page the API sends", async () => {
    await expect(getBookPage("les-impatientes", undefined, clientAnswering(200, page))).resolves.toEqual(page);
  });

  it("asks for the copy named by the address, and for none without one", async () => {
    const seen: string[] = [];
    await getBookPage("les-impatientes", page.listing!.id, clientAnswering(200, page, seen));
    await getBookPage("les-impatientes", undefined, clientAnswering(200, page, seen));
    expect(seen).toEqual([
      `http://api.test/v1/books/les-impatientes?listing=${page.listing!.id}`,
      "http://api.test/v1/books/les-impatientes",
    ]);
  });

  it("returns null when the API answers 404", async () => {
    await expect(getBookPage("nope", undefined, clientAnswering(404, { message: "Not Found" }))).resolves.toBeNull();
  });

  it("throws on any other failure, naming the status", async () => {
    await expect(getBookPage("x", undefined, clientAnswering(500, { message: "boom" }))).rejects.toThrow(/status 500/);
  });
});

describe("canonicalBookHref", () => {
  it("names the copy shown first, keeps the other parameters, drops the old listing", () => {
    expect(canonicalBookHref("les-impatientes", "abc", { listing: ["x", "y"], utm_source: "wa", tag: ["a", "b"] })).toBe(
      "/books/les-impatientes?listing=abc&utm_source=wa&tag=a&tag=b",
    );
  });

  it("no copy at all: no listing", () => {
    expect(canonicalBookHref("les-impatientes", undefined, { listing: "x" })).toBe("/books/les-impatientes");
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
