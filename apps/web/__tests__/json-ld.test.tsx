import type { BookPage, PublicStore } from "@binah/openapi-client";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JsonLd, serializeJsonLd } from "@/components/seo/json-ld";
import { bookJsonLd, storeJsonLd } from "@/lib/seo";

const URL = "https://binah.example/fr/books/ville-cruelle";

type Offer = BookPage["offers"][number];
const offer = (n: number, priceXaf: number, photos: string[] = []): Offer => ({
  listingId: `00000000-0000-4000-8000-00000000000${n}`,
  store: { slug: `shop-${n}`, name: `Shop ${n}`, district: "Bastos", city: "YAOUNDE" },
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

const book = (over: Partial<BookPage> = {}): BookPage => ({
  slug: "ville-cruelle",
  addresses: { fr: "ville-cruelle", en: "ville-cruelle" },
  title: "Ville cruelle",
  author: "Eza Boto",
  isbn: "9782708701231",
  rayon: "ROMANS",
  language: "fr",
  publisher: null,
  publishedYear: null,
  format: null,
  pages: null,
  summary: null,
  picture: null,
  coverCredit: null,
  offers: [offer(1, 12000, ["https://res.cloudinary.com/binah/image/upload/v1/a.jpg"]), offer(2, 14500)],
  shopsCount: 2,
  minPriceXaf: 12000,
  maxPriceXaf: 14500,
  sameRayon: [],
  otherTitles: [],
  joinable: false,
  ...over,
});

/** The JSON-LD `<script>`s a render left, parsed back. */
function scripts(container: HTMLElement) {
  return [...container.querySelectorAll('script[type="application/ld+json"]')].map((s) => ({ raw: s.innerHTML, data: JSON.parse(s.innerHTML) }));
}

describe("JSON-LD (story 14-06)", () => {
  it("book aggregate offer: Book with AggregateOffer XAF 12000–14500, 2 offers, InStock", () => {
    const { container } = render(<JsonLd data={bookJsonLd(book(), URL)} />);
    const [{ data }] = scripts(container) as [{ raw: string; data: Record<string, unknown> }];
    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": "Book",
      name: "Ville cruelle",
      author: { "@type": "Person", name: "Eza Boto" },
      inLanguage: "fr",
      isbn: "9782708701231",
      image: "https://res.cloudinary.com/binah/image/upload/v1/a.jpg",
      url: URL,
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "XAF",
        lowPrice: 12000,
        highPrice: 14500,
        offerCount: 2,
        availability: "https://schema.org/InStock",
      },
    });
  });

  it("a title containing </script> cannot close the tag, and reads back the same", () => {
    const title = 'Ville </script><script>alert("x")</script> & cie';
    const { container } = render(<JsonLd data={bookJsonLd(book({ title }), URL)} />);
    const [{ raw, data }] = scripts(container) as [{ raw: string; data: { name: string } }];
    expect(raw).not.toMatch(/<\/script/i);
    expect(raw).not.toContain("<");
    expect(container.querySelectorAll("script")).toHaveLength(1);
    expect(data.name).toBe(title);
    expect(serializeJsonLd({ a: "<>&" })).toBe('{"a":"\\u003c\\u003e\\u0026"}');
  });

  it("the page's picture first: the edition's cover (story 15-01)", () => {
    const cover = "https://res.cloudinary.com/binah/image/upload/v1/binah-shelf/covers/9782708701231";
    expect(bookJsonLd(book({ picture: cover }), URL).image).toBe(cover);
  });

  it("a book with no offer left: one Offer OutOfStock, no price (an AggregateOffer needs lowPrice), no image", () => {
    const data = bookJsonLd(book({ offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null, isbn: null }), URL);
    expect(data.offers).toEqual({ "@type": "Offer", priceCurrency: "XAF", availability: "https://schema.org/OutOfStock" });
    expect(data).not.toHaveProperty("image");
    expect(data).not.toHaveProperty("isbn");
  });

  it("inLanguage: the offers' known languages, every offer kept (story 15-13)", () => {
    const offers = book().offers;
    const one = bookJsonLd(book(), URL);
    expect(one.inLanguage).toBe("fr");
    const two = bookJsonLd(book({ offers: [offers[0]!, { ...offers[1]!, language: "en" }], language: null }), URL);
    expect(two.inLanguage).toEqual(["fr", "en"]);
    expect(two.offers).toMatchObject({ offerCount: 2 });
    expect(bookJsonLd(book({ offers: offers.map((o) => ({ ...o, language: null })), language: null }), URL)).not.toHaveProperty("inLanguage");
    // No offer left: the printing's language.
    expect(bookJsonLd(book({ offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null, language: "en" }), URL).inLanguage).toBe("en");
  });

  it("a shop: BookStore with its address, city and hours when set", () => {
    const store: PublicStore = {
      slug: "page-neuve",
      name: "Page Neuve",
      city: "YAOUNDE",
      district: "Bastos",
      tagline: { value: "Librairie de quartier.", original: "Librairie de quartier.", sourceLang: "fr", lang: "fr", status: "same-language" },
      specialities: [],
      inStock: 3,
      address: "Rue 1.839",
      about: null,
      hours: "Lun – sam · 9 h – 19 h",
      activityType: null,
      since: "2026-11-01",
      usedInStock: 0,
    };
    const url = "https://binah.example/fr/stores/page-neuve";
    expect(storeJsonLd(store, url, "Yaoundé")).toEqual({
      "@context": "https://schema.org",
      "@type": "BookStore",
      name: "Page Neuve",
      description: "Librairie de quartier.",
      url,
      address: { "@type": "PostalAddress", streetAddress: "Rue 1.839", addressLocality: "Yaoundé", addressCountry: "CM" },
      openingHours: "Lun – sam · 9 h – 19 h",
    });
    const bare = storeJsonLd({ ...store, address: null, hours: null, tagline: null }, url, "Yaoundé");
    expect(bare.address.streetAddress).toBe("Bastos");
    expect(bare).not.toHaveProperty("openingHours");
    expect(bare).not.toHaveProperty("description");
  });
});
