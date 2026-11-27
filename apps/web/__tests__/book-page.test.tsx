import type { BookPage as BookPageData } from "@binah/openapi-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const getBookPage = vi.fn();
vi.mock("@/lib/books", () => ({ getBookPage: (slug: string) => getBookPage(slug) }));

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

const { default: BookPage } = await import("@/app/(reader)/books/[slug]/page");

const seeded: BookPageData = {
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

async function renderPage(slug: string) {
  const element = await BookPage({ params: Promise.resolve({ slug }) });
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe("/books/[slug]", () => {
  beforeEach(() => {
    getBookPage.mockReset();
    notFound.mockClear();
  });

  it("shows title store price", async () => {
    getBookPage.mockResolvedValue(seeded);
    await renderPage("les-impatientes");

    expect(getBookPage).toHaveBeenCalledWith("les-impatientes");
    expect(screen.getByRole("heading", { level: 1, name: "Les Impatientes" })).toBeInTheDocument();
    expect(screen.getByText("Djaïli Amadou Amal")).toBeInTheDocument();
    expect(screen.getByText("Page 237")).toBeInTheDocument();
    // Keep the narrow no-break spaces: the default normalizer would turn them into plain spaces.
    expect(screen.getByText("7\u202F500\u202FF", { normalizer: (text) => text })).toBeInTheDocument();
    expect(screen.getByText("Neuf")).toBeInTheDocument();
  });

  it("title uses serif token", async () => {
    getBookPage.mockResolvedValue(seeded);
    await renderPage("les-impatientes");

    const title = screen.getByRole("heading", { level: 1, name: "Les Impatientes" });
    expect(title).toHaveClass("font-serif", "text-ink");
    expect(screen.getByText("Djaïli Amadou Amal")).toHaveClass("text-muted");
    expect(screen.getByText("7\u202F500\u202FF", { normalizer: (text) => text })).toHaveClass("font-serif");
  });

  it("keeps the positive ok badge for a new book only", async () => {
    getBookPage.mockResolvedValue(seeded);
    const { unmount } = await renderPage("les-impatientes");
    expect(screen.getByText("Neuf")).toHaveClass("bg-ok-soft", "text-ok");
    unmount();

    getBookPage.mockResolvedValue({ ...seeded, listing: { ...seeded.listing!, condition: "GOOD" } });
    await renderPage("les-impatientes");
    const badge = screen.getByText(messages.book.conditions.GOOD);
    expect(badge).toHaveClass("bg-mist", "text-ink-2");
    expect(badge).not.toHaveClass("bg-ok-soft");
    expect(badge).not.toHaveClass("text-ok");
  });

  it("says when no shop sells the book", async () => {
    getBookPage.mockResolvedValue({ ...seeded, listing: null });
    await renderPage("les-impatientes");

    expect(screen.getByText("Aucune librairie ne propose ce livre pour l'instant.")).toBeInTheDocument();
  });

  it("renders the 404 page for an unknown book", async () => {
    getBookPage.mockResolvedValue(null);
    await expect(renderPage("nope")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });
});
