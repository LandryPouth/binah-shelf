import type { ApiClient, BookPage } from "@binah/openapi-client";
import { api } from "./api";

/** The book page of `slug` from the API, or null when the API answers 404. */
export async function getBookPage(slug: string, client: ApiClient = api): Promise<BookPage | null> {
  const { data, error, response } = await client.GET("/v1/books/{slug}", {
    params: { path: { slug } },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (error !== undefined || !data) {
    throw new Error(`GET /v1/books/${slug} failed with status ${response.status}`);
  }
  return data;
}
