import type { BookPage } from "@binah/openapi-client";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

const getBookPage = vi.fn();
vi.mock("@/lib/books", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/books")>()),
  getBookPage: (...args: unknown[]) => getBookPage(...args),
}));
vi.mock("@/lib/api", () => ({ api: {}, visitorApi: vi.fn() }));
let requestLocale = "fr";
vi.mock("next-intl/server", () => ({
  getLocale: async () => requestLocale,
  getTranslations: async ({ locale, namespace }: { locale: "fr" | "en"; namespace: "seo" }) =>
    createTranslator({ locale, messages: locale === "en" ? en : fr, namespace }),
}));

const { generateMetadata } = await import("@/app/[locale]/(reader)/books/[slug]/page");

type Offer = BookPage["offers"][number];
const offer = (priceXaf: number, photos: string[] = []): Offer => ({
  listingId: "00000000-0000-4000-8000-000000000001",
  store: { slug: "ango", name: "Ango", district: "Bastos", city: "YAOUNDE" },
  priceXaf,
  condition: "GOOD",
  quantity: 1,
  photos,
  coverIncluded: false,
  tableOfContentsUrl: null,
  language: "fr",
  title: null,
  description: null,
  handover: { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null },
});
const PHOTO = "https://res.cloudinary.com/binah/image/upload/v1/couverture.jpg";
const BOOK: BookPage = {
  slug: "ville-cruelle",
  addresses: { fr: "ville-cruelle", en: "ville-cruelle" },
  title: "Ville cruelle",
  author: "Eza Boto",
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
  offers: [offer(12000, [PHOTO]), offer(14500)],
  shopsCount: 2,
  minPriceXaf: 12000,
  maxPriceXaf: 14500,
  sameRayon: [],
  otherTitles: [],
  joinable: false,
};

const metadata = (locale: string, book: BookPage | null = BOOK) => {
  getBookPage.mockResolvedValue(book);
  return generateMetadata({ params: Promise.resolve({ slug: "ville-cruelle", locale }) });
};

describe("book page metadata (story 14-06)", () => {
  it("one canonical per language: the printing in that language (story 15-11)", async () => {
    const two = { ...BOOK, slug: "deep-work-en", addresses: { fr: "deep-work-fr", en: "deep-work-en" } };
    const languages = {
      fr: "http://localhost:3000/fr/books/deep-work-fr",
      en: "http://localhost:3000/en/books/deep-work-en",
      "x-default": "http://localhost:3000/fr/books/deep-work-fr",
    };
    const meta = await metadata("en", two);
    expect(meta.alternates).toEqual({ canonical: languages.en, languages });
    expect(meta.openGraph).toMatchObject({ url: languages.en });
    expect((await metadata("fr", { ...two, slug: "deep-work-fr" })).alternates).toEqual({ canonical: languages.fr, languages });
  });

  it("title, a description of the offers it shows, canonical, hreflang and the cover", async () => {
    const meta = await metadata("fr");
    expect(meta.title).toBe("Ville cruelle, Eza Boto");
    expect(meta.description).toMatch(/^« Ville cruelle » de Eza Boto, chez 2 boutiques dès 12\s000\sF\. /);
    expect((meta.description as string).length).toBeLessThanOrEqual(160);
    expect(meta.alternates).toEqual({
      canonical: "http://localhost:3000/fr/books/ville-cruelle",
      languages: {
        fr: "http://localhost:3000/fr/books/ville-cruelle",
        en: "http://localhost:3000/en/books/ville-cruelle",
        "x-default": "http://localhost:3000/fr/books/ville-cruelle",
      },
    });
    expect(meta.openGraph).toMatchObject({ type: "book", url: "http://localhost:3000/fr/books/ville-cruelle", images: [{ url: PHOTO, alt: "Ville cruelle" }] });
  });

  it("in English: the English page is canonical, the sentence in English", async () => {
    const meta = await metadata("en");
    expect(meta.alternates?.canonical).toBe("http://localhost:3000/en/books/ville-cruelle");
    expect(meta.description).toMatch(/^“Ville cruelle” by Eza Boto, at 2 bookshops from 12,000\sFCFA\. /);
  });

  it("the summary, one plain line of at most 160 characters, when the book has one", async () => {
    const summary = `Banda, jeune homme du Sud,\n\nvient vendre son cacao à Tanga. ${"La ville le broie. ".repeat(12)}`;
    const meta = await metadata("fr", { ...BOOK, summary: { value: summary, original: summary, sourceLang: "fr", lang: "fr", status: "same-language" } });
    expect(meta.description).toMatch(/^Banda, jeune homme du Sud, vient vendre/);
    expect(meta.description).not.toContain("\n");
    expect((meta.description as string).length).toBeLessThanOrEqual(160);
  });

  it("the edition's cover, when the page shows one, is the Open Graph image (story 15-01)", async () => {
    const cover = "https://res.cloudinary.com/binah/image/upload/v1/binah-shelf/covers/9782708701231";
    const meta = await metadata("fr", { ...BOOK, picture: cover, coverCredit: { editionId: "00000000-0000-4000-8000-000000000009", openLibraryUrl: "https://openlibrary.org/isbn/9782708701231" } });
    expect(meta.openGraph).toMatchObject({ images: [{ url: cover, alt: "Ville cruelle" }] });
  });

  it("no offer left: says so, no picture; an unknown book: nothing", async () => {
    const meta = await metadata("fr", { ...BOOK, offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
    expect(meta.description).toMatch(/plus en stock pour l'instant/);
    expect(meta.openGraph).not.toHaveProperty("images");
    expect(await metadata("fr", null)).toEqual({});
  });
});

describe("the other public pages' alternates (story 12-03, R4)", () => {
  const pages = {
    "/": () => import("@/app/[locale]/(reader)/page"),
    "/search": () => import("@/app/[locale]/(reader)/search/page"),
    "/help": () => import("@/app/[locale]/(reader)/help/page"),
  };
  it.each(Object.entries(pages))("%s: canonical in its own locale, fr, en and x-default → fr", async (path, load) => {
    const { generateMetadata: meta } = await load();
    const suffix = path === "/" ? "" : path;
    for (const locale of ["fr", "en"]) {
      requestLocale = locale;
      expect((await meta()).alternates).toEqual({
        canonical: `http://localhost:3000/${locale}${suffix}`,
        languages: {
          fr: `http://localhost:3000/fr${suffix}`,
          en: `http://localhost:3000/en${suffix}`,
          "x-default": `http://localhost:3000/fr${suffix}`,
        },
      });
    }
    requestLocale = "fr";
  });

  it("the bookshops and sell pages keep their localised title and add the alternates", async () => {
    requestLocale = "en";
    const stores = await (await import("@/app/[locale]/(reader)/stores/page")).generateMetadata();
    expect(stores.alternates?.canonical).toBe("http://localhost:3000/en/stores");
    const sell = await (await import("@/app/[locale]/(reader)/sell/page")).generateMetadata();
    expect(sell.alternates?.canonical).toBe("http://localhost:3000/en/sell");
    expect(sell.alternates?.languages).toMatchObject({ "x-default": "http://localhost:3000/fr/sell" });
    requestLocale = "fr";
  });
});
