import type { SearchItem } from "@binah/openapi-client";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListingCard } from "@/components/catalog/listing-card";
import { renderWithIntl } from "./intl";

const COVER = "https://res.cloudinary.com/binah/image/upload/v1/binah-shelf/covers/9782070360024";
const PHOTO = "/seed/listings/open-book-apples.webp";

const copy = (over: Partial<SearchItem>): SearchItem => ({
  listingId: "00000000-0000-4000-8000-000000000001",
  book: { slug: "chemin-d-europe", title: "Chemin d’Europe", author: "Ferdinand Oyono" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos" },
  condition: "GOOD",
  photoUrl: PHOTO,
  photoIsCover: false,
  priceXaf: 3500,
  ...over,
});

const slots = (name: string) => [...document.querySelectorAll(`[data-slot="${name}"]`)];

describe("ListingCard and a kept edition cover (story 15-01, review P2-4)", () => {
  it("a copy's own photo is « Photo de l’exemplaire »", () => {
    renderWithIntl(<ListingCard item={copy({})} />);
    expect(slots("photo-tag").map((tag) => tag.textContent)).toEqual(["Photo de l’exemplaire"]);
    expect(slots("photo-chip").map((tag) => tag.textContent)).toEqual(["Photo"]);
    expect(document.querySelector('[data-cover="photo"] img')).toHaveAttribute("src", PHOTO);
  });

  it("the edition's cover its seller kept is named the book's cover, never the copy's photo", () => {
    renderWithIntl(<ListingCard item={copy({ photoUrl: COVER, photoIsCover: true })} />);
    expect(slots("photo-tag")).toEqual([]);
    expect(slots("photo-chip")).toEqual([]);
    expect(screen.queryByText(/Photo de l’exemplaire/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-cover="photo"] img')).toHaveAttribute("src", COVER);
  });
});

describe("ListingCard tags over the drawn cover (story 11-06, browser check)", () => {
  const drawn = () => document.querySelector('[data-cover="generated"]');

  it("the price-drop tag sits above the drawn cover, whose author line it would half cover", () => {
    renderWithIntl(<ListingCard item={copy({ photoUrl: null, priceXaf: 7500 })} droppedFromXaf={9000} />);
    expect(slots("price-drop-tag")[0]).toHaveClass("z-10");
    expect(drawn()).not.toHaveTextContent("Ferdinand Oyono");
  });

  it("the sold-out tag also sits above the drawn cover, without its author line", () => {
    renderWithIntl(<ListingCard item={copy({ photoUrl: null })} soldOut />);
    expect(slots("sold-out-tag")[0]).toHaveClass("z-10");
    expect(drawn()).not.toHaveTextContent("Ferdinand Oyono");
  });

  it("a drawn cover with no tag keeps its author line", () => {
    renderWithIntl(<ListingCard item={copy({ photoUrl: null })} />);
    expect(drawn()).toHaveTextContent("Ferdinand Oyono");
  });

  it("the copy's photo tag sits above the cover too", () => {
    renderWithIntl(<ListingCard item={copy({})} />);
    expect(slots("photo-tag")[0]).toHaveClass("z-10");
  });
});
