import { describe, expect, it } from "vitest";
import { createApiClient, type BookPage } from "@binah/openapi-client";
import { getBookPage } from "@/lib/books";

function clientAnswering(status: number, body: unknown) {
  const fetch = async () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  return createApiClient("http://api.test", { fetch });
}

// Typed as the API contract, so typecheck catches a fixture drifting from the DTO.
const page: BookPage = {
  slug: "les-impatientes",
  title: "Les Impatientes",
  author: "Djaïli Amadou Amal",
  isbn: null,
  listing: {
    store: { slug: "page-237", name: "Page 237", district: "Bastos" },
    priceXaf: 7500,
    condition: "NEW",
    quantity: 3,
  },
};

describe("getBookPage", () => {
  it("returns the book page the API sends", async () => {
    await expect(getBookPage("les-impatientes", clientAnswering(200, page))).resolves.toEqual(page);
  });

  it("returns null when the API answers 404", async () => {
    await expect(getBookPage("nope", clientAnswering(404, { message: "Not Found" }))).resolves.toBeNull();
  });

  it("throws on any other failure, naming the status", async () => {
    await expect(getBookPage("x", clientAnswering(500, { message: "boom" }))).rejects.toThrow(/status 500/);
  });
});
