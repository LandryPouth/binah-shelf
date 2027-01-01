import { screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CopyPhotoList, CopyStand } from "@/app/[locale]/(reader)/books/[slug]/copy-photos";
import { renderWithIntl } from "./intl";

/**
 * An offer's gallery with 1, 2 and 6 pictures (story 15-02): the API sends the main photo first;
 * one picture is shown alone, several open on the main one with the others as thumbnails that slide sideways (`SlideRow`).
 */
const photos = (n: number) => Array.from({ length: n }, (_, i) => `https://res.cloudinary.com/x/image/upload/v1/p${i + 1}.jpg`);
const thumbnails = () => document.querySelector<HTMLElement>("[data-part=copy-thumbnails]");

describe("the offer's gallery on a computer (CopyStand)", () => {
  it("1 picture: shown large, no count, no thumbnail row", () => {
    renderWithIntl(<CopyStand title="Ville cruelle" author="Eza Boto" photos={photos(1)} alt="Photo" />);
    const stand = document.querySelector<HTMLElement>("[data-slot=book-stand]")!;
    expect(within(stand).getByRole("img", { name: "Photo" })).toHaveAttribute("src", photos(1)[0]);
    expect(document.querySelector("[data-slot=photo-count]")).toBeNull();
    expect(thumbnails()).toBeNull();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it.each([2, 6])("%i pictures: opens on the main photo, the others as thumbnails in a sliding row", async (n) => {
    renderWithIntl(<CopyStand title="Ville cruelle" author="Eza Boto" photos={photos(n)} alt="Photo" />);
    const stand = document.querySelector<HTMLElement>("[data-slot=book-stand]")!;
    expect(within(stand).getByRole("img", { name: "Photo" })).toHaveAttribute("src", photos(n)[0]);
    expect(within(stand).getByText(`1/${n}`)).toBeInTheDocument();
    // Exactly one thumbnail per picture: no empty slot is reserved.
    const row = thumbnails()!;
    expect(row.closest("[data-slot=slide-row]")).not.toBeNull();
    const buttons = within(row).getAllByRole("button");
    expect(buttons).toHaveLength(n);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(buttons[n - 1]!);
    expect(within(stand).getByRole("img", { name: "Photo" })).toHaveAttribute("src", photos(n)[n - 1]);
    expect(within(stand).getByText(`${n}/${n}`)).toBeInTheDocument();
  });
});

describe("the offer's gallery on a phone (CopyPhotoList)", () => {
  it("1 picture: shown large, no strip", () => {
    renderWithIntl(<CopyPhotoList photos={photos(1)} alt="Photo" />);
    expect(document.querySelector("[data-slot=copy-photo-main]")).toHaveAttribute("src", photos(1)[0]);
    expect(screen.getByRole("img", { name: "Photo" })).toBeInTheDocument();
    expect(thumbnails()).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it.each([2, 6])("%i pictures: the main photo large, the others as thumbnails that slide", (n) => {
    renderWithIntl(<CopyPhotoList photos={photos(n)} alt="Photo" />);
    expect(document.querySelector("[data-slot=copy-photo-main]")).toHaveAttribute("src", photos(n)[0]);
    const row = thumbnails()!;
    expect(row.closest("[data-slot=slide-row]")).not.toBeNull();
    const items = within(row).getAllByRole("listitem");
    expect(items).toHaveLength(n - 1);
    expect(within(row).getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual(photos(n).slice(1));
    expect(screen.getByRole("img", { name: `Photo (1/${n})` })).toBeInTheDocument();
  });

  // Review round 1 (P3): on a phone, a thumbnail opens large.
  it("a tapped thumbnail takes the large place; the strip keeps the others in order", async () => {
    const user = userEvent.setup();
    renderWithIntl(<CopyPhotoList photos={photos(3)} alt="Photo" />);
    await user.click(screen.getByRole("button", { name: "Voir la photo 3 sur 3" }));
    expect(document.querySelector("[data-slot=copy-photo-main]")).toHaveAttribute("src", photos(3)[2]);
    expect(screen.getByRole("img", { name: "Photo (3/3)" })).toHaveAttribute("data-slot", "copy-photo-main");
    expect(within(thumbnails()!).getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual([photos(3)[0], photos(3)[1]]);
  });

  // Review round 2 (P3): the tapped thumbnail leaves the strip; focus moves to the large photo, never the body.
  it("a tapped thumbnail hands focus to the large photo", async () => {
    const user = userEvent.setup();
    renderWithIntl(<CopyPhotoList photos={photos(3)} alt="Photo" />);
    await user.click(screen.getByRole("button", { name: "Voir la photo 2 sur 3" }));
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAttribute("data-slot", "copy-photo-main");
  });

  it("no picture: nothing", () => {
    const { container } = renderWithIntl(<CopyPhotoList photos={[]} alt="Photo" />);
    expect(container).toBeEmptyDOMElement();
  });
});
