import type { ApiClient } from "@binah/openapi-client";
import { describe, expect, it, vi } from "vitest";

// `lib/stores` builds the public client at import; the sitemap is given its own.
vi.mock("@/lib/api", () => ({ api: {}, visitorApi: vi.fn() }));
const { buildSitemap, sitemapDeadline } = await import("@/lib/sitemap");

const ENV = { NEXT_PUBLIC_SITE_URL: "https://binah.example" };
const at = "2026-12-01T10:00:00.000Z";

type Page = { items: { slug: string; updatedAt: string }[]; nextCursor: string | null };

/** A client answering each list from `pages[path]`, one page per call, by cursor. */
function client(pages: Record<string, Page[]>) {
  const calls: { path: string; cursor: string | undefined }[] = [];
  const GET = vi.fn(async (path: string, init: { params: { query: { cursor?: string } } }) => {
    const cursor = init.params.query.cursor;
    calls.push({ path, cursor });
    const list = pages[path] ?? [];
    const index = cursor === undefined ? 0 : list.findIndex((page, i) => i > 0 && list[i - 1]!.nextCursor === cursor);
    return { data: list[index], error: undefined, response: new Response() };
  });
  return { client: { GET } as unknown as ApiClient, calls };
}

const urls = (entries: { url: string }[]) => entries.map((entry) => entry.url);
/** A legal page's two addresses (story 13-03). */
const legal = (name: string) => [`https://binah.example/fr/legal/${name}`, `https://binah.example/en/legal/${name}`];

describe("/sitemap.xml (story 14-06)", () => {
  it("books and approved shops in both locales: home, search, 3 books (over 2 pages), 2 shops, each with its other language", async () => {
    // The API lists only approved shops (`GET /v1/sitemap/stores`, sitemap.e2e-spec.ts): a pending one never reaches the web.
    const { client: api, calls } = client({
      "/v1/sitemap/books": [
        { items: [{ slug: "a", updatedAt: at }, { slug: "b", updatedAt: at }], nextCursor: "b" },
        { items: [{ slug: "ville-cruelle", updatedAt: at }], nextCursor: null },
      ],
      "/v1/sitemap/stores": [{ items: [{ slug: "ango", updatedAt: at }, { slug: "page-neuve", updatedAt: at }], nextCursor: null }],
    });
    const entries = await buildSitemap(api, ENV);
    expect(urls(entries)).toEqual([
      "https://binah.example/fr",
      "https://binah.example/en",
      "https://binah.example/fr/search",
      "https://binah.example/en/search",
      ...legal("terms"),
      ...legal("privacy"),
      ...legal("notice"),
      ...legal("cookies"),
      "https://binah.example/fr/books/a",
      "https://binah.example/en/books/a",
      "https://binah.example/fr/books/b",
      "https://binah.example/en/books/b",
      "https://binah.example/fr/books/ville-cruelle",
      "https://binah.example/en/books/ville-cruelle",
      "https://binah.example/fr/stores/ango",
      "https://binah.example/en/stores/ango",
      "https://binah.example/fr/stores/page-neuve",
      "https://binah.example/en/stores/page-neuve",
    ]);
    const book = entries.find((entry) => entry.url === "https://binah.example/en/books/ville-cruelle")!;
    expect(book.alternates).toEqual({
      languages: {
        fr: "https://binah.example/fr/books/ville-cruelle",
        en: "https://binah.example/en/books/ville-cruelle",
        "x-default": "https://binah.example/fr/books/ville-cruelle",
      },
    });
    expect(book.lastModified).toBe(at);
    expect(calls).toEqual(
      expect.arrayContaining([
        { path: "/v1/sitemap/books", cursor: undefined },
        { path: "/v1/sitemap/books", cursor: "b" },
        { path: "/v1/sitemap/stores", cursor: undefined },
      ]),
    );
    expect(calls).toHaveLength(3);
  });

  it("story 15-14, criterion 9: a book once per language, each at its own address, each naming both; a cached answer without addresses keeps its slug", async () => {
    const { client: api } = client({
      "/v1/sitemap/books": [
        { items: [{ slug: "une-vie-de-boy", updatedAt: at, addresses: { fr: "une-vie-de-boy", en: "houseboy" } }, { slug: "ancien", updatedAt: at }], nextCursor: null },
      ],
    } as Record<string, Page[]>);
    const books = (await buildSitemap(api, ENV)).filter((entry) => entry.url.includes("/books/"));
    expect(urls(books)).toEqual([
      "https://binah.example/fr/books/une-vie-de-boy",
      "https://binah.example/en/books/houseboy",
      "https://binah.example/fr/books/ancien",
      "https://binah.example/en/books/ancien",
    ]);
    for (const entry of books.slice(0, 2)) {
      expect(entry.alternates!.languages).toEqual({
        fr: "https://binah.example/fr/books/une-vie-de-boy",
        en: "https://binah.example/en/books/houseboy",
        "x-default": "https://binah.example/fr/books/une-vie-de-boy",
      });
    }
  });

  it("api down: the static pages, never an error", async () => {
    const api = { GET: vi.fn().mockRejectedValue(new TypeError("fetch failed")) } as unknown as ApiClient;
    expect(urls(await buildSitemap(api, ENV))).toEqual([
      "https://binah.example/fr",
      "https://binah.example/en",
      "https://binah.example/fr/search",
      "https://binah.example/en/search",
      ...legal("terms"),
      ...legal("privacy"),
      ...legal("notice"),
      ...legal("cookies"),
    ]);
  });

  it("an API error answer midway keeps what was read", async () => {
    let call = 0;
    const GET = vi.fn(async (path: string) => {
      if (path === "/v1/sitemap/stores") return { data: undefined, error: { code: "INTERNAL" }, response: new Response(null, { status: 500 }) };
      call += 1;
      return call === 1
        ? { data: { items: [{ slug: "a", updatedAt: at }], nextCursor: "a" }, error: undefined, response: new Response() }
        : { data: undefined, error: { code: "INTERNAL" }, response: new Response(null, { status: 500 }) };
    });
    const entries = await buildSitemap({ GET } as unknown as ApiClient, ENV);
    expect(urls(entries).filter((url) => url.includes("/books/"))).toEqual(["https://binah.example/fr/books/a", "https://binah.example/en/books/a"]);
    expect(urls(entries).some((url) => url.includes("/stores/"))).toBe(false);
  });

  it("a stuck API (a GET that never settles): the static pages at the deadline, never a hang", async () => {
    const before = sitemapDeadline.ms;
    sitemapDeadline.ms = 50;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const api = { GET: vi.fn(() => new Promise(() => {})) } as unknown as ApiClient;
      const started = Date.now();
      expect(urls(await buildSitemap(api, ENV))).toEqual([
        "https://binah.example/fr",
        "https://binah.example/en",
        "https://binah.example/fr/search",
        "https://binah.example/en/search",
        ...legal("terms"),
        ...legal("privacy"),
        ...legal("notice"),
        ...legal("cookies"),
      ]);
      expect(Date.now() - started).toBeLessThan(2000);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("sitemap: books cut short after 0"));
    } finally {
      sitemapDeadline.ms = before;
      warn.mockRestore();
    }
  });
});
