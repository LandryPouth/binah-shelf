import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BookCover, coverStyle } from "./book-cover.tsx";

describe("BookCover", () => {
  it("generated cover shows title", () => {
    const { container } = render(<BookCover title="Les Impatientes" author="Djaïli Amadou Amal" />);
    const cover = container.querySelector('[data-slot="book-cover"]')!;
    expect(cover).toHaveAttribute("data-cover", "generated");
    expect(screen.getByText("Les Impatientes")).toBeVisible();
    expect(screen.getByText("Djaïli Amadou Amal")).toBeVisible();
    // title and author are read by screen readers: never inside an aria-hidden layer
    expect(screen.getByText("Les Impatientes").closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByText("Djaïli Amadou Amal").closest('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    // a motif is drawn behind the title
    expect(cover.querySelector('[data-slot="book-cover-motif"]')).not.toBeNull();
  });

  it("uses the seller's photo when there is one", () => {
    const { container } = render(<BookCover title="Les Impatientes" photo={{ src: "/p.jpg", alt: "Les Impatientes, photo de la boutique" }} />);
    expect(container.querySelector('[data-slot="book-cover"]')).toHaveAttribute("data-cover", "photo");
    expect(screen.getByRole("img", { name: "Les Impatientes, photo de la boutique" })).toHaveAttribute("src", "/p.jpg");
  });

  it("the same title always gets the same generated style, from tokens only", () => {
    expect(coverStyle("Les Impatientes")).toEqual(coverStyle("Les Impatientes"));
    const styles = new Set(["Les Impatientes", "Ville cruelle", "L’enfant noir", "Une vie de boy", "Le Ventre de l’Atlantique", "Au bonheur des ogres"].map((t) => JSON.stringify(coverStyle(t))));
    expect(styles.size).toBeGreaterThan(2);
    for (const t of ["a", "b", "c", "d"]) expect(coverStyle(t).surface).toMatch(/^bg-[a-z0-9-]+$/);
  });
});
