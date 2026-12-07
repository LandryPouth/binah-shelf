import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BentoGrid, Tile, TileLabel } from "./bento.tsx";
import { GlassBar } from "./glass-bar.tsx";
import { MatchPill } from "./match-pill.tsx";
import { Rail, RailItem } from "./rail.tsx";

describe("MatchPill", () => {
  it("shows the percentage with a narrow no-break space", () => {
    const { container } = render(<MatchPill percent={93.6} label="pour vous" />);
    expect(container.querySelector("b")?.textContent).toBe("94\u202F%");
    expect(screen.getByText(/pour vous/)).toBeVisible();
  });

  it("clamps out-of-range values", () => {
    const { container } = render(<MatchPill percent={140} label="pour vous" />);
    expect(container.querySelector("b")?.textContent).toBe("100\u202F%");
  });
});

describe("Rail", () => {
  it("is a labelled list that scrolls horizontally", () => {
    render(
      <Rail aria-label="Nouveautés">
        <RailItem>A</RailItem>
        <RailItem>B</RailItem>
      </Rail>,
    );
    const rail = screen.getByRole("list", { name: "Nouveautés" });
    // A sideways ScrollArea (story 01-06): its viewport scrolls on x.
    expect(rail.closest<HTMLElement>("[data-slot=scroll-area-viewport]")?.style.overflowX).toBe("scroll");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("BentoGrid and Tile", () => {
  it("2 columns on mobile, 4 on desktop; tiles span and take variants", () => {
    render(
      <BentoGrid data-testid="bento">
        <Tile w={3} h={2} variant="ink">
          <TileLabel>En route</TileLabel>
        </Tile>
        <Tile href="/shelf">Étagère</Tile>
        <Tile href="/orders" variant="ink">Commandes</Tile>
      </BentoGrid>,
    );
    const bento = screen.getByTestId("bento");
    expect(bento.className).toContain("grid-cols-2");
    expect(bento.className).toContain("desktop:grid-cols-4");
    const ink = screen.getByText("En route").parentElement!;
    expect(ink.className).toContain("col-span-2");
    expect(ink.className).toContain("desktop:col-span-3");
    expect(ink.className).toContain("row-span-2");
    expect(ink).toHaveAttribute("data-variant", "ink");
    expect(screen.getByRole("link", { name: "Étagère" })).toHaveAttribute("href", "/shelf");
    // a tile that is a link keeps its slot and variant, so variant styling works on both branches
    expect(screen.getByRole("link", { name: "Commandes" })).toHaveAttribute("data-variant", "ink");
    expect(screen.getByRole("link", { name: "Étagère" })).toHaveAttribute("data-slot", "tile");
    // the label of an ink tile turns sky through data-variant, never through a colour class
    expect(screen.getByText("En route").className).toContain("group-data-[variant=ink]/tile:text-sky");
  });
});

describe("GlassBar", () => {
  it("is fixed at the bottom, clear of the home indicator", () => {
    render(<GlassBar data-testid="bar">Acheter</GlassBar>);
    const bar = screen.getByTestId("bar");
    expect(bar.className).toContain("fixed");
    expect(bar.className).toContain("bottom-0");
    expect(bar.className).toContain("safe-area-inset-bottom");
  });
});
