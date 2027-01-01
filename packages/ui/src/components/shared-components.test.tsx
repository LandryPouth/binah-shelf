import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BentoGrid, Tile, TileLabel } from "./bento.tsx";
import { Button } from "./button.tsx";
import { GlassBar } from "./glass-bar.tsx";
import { MatchPill } from "./match-pill.tsx";
import { Rail, RailItem } from "./rail.tsx";
import { Table, TableBody, TableCell, TableRow } from "./table.tsx";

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
  it("is a labelled list that slides sideways", () => {
    render(
      <Rail aria-label="Nouveautés">
        <RailItem>A</RailItem>
        <RailItem>B</RailItem>
      </Rail>,
    );
    const rail = screen.getByRole("list", { name: "Nouveautés" });
    // A carousel (owner, 01/01/2027): no native sideways scroll anywhere.
    expect(rail.closest("[data-slot=slide-row]")).not.toBeNull();
    expect(rail.closest("[data-slot=scroll-area-viewport]")).toBeNull();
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

describe("Table (story 01-06 review P3-7)", () => {
  it("scrolls sideways in a ScrollArea, never a native overflow", () => {
    const { container } = render(
      <Table aria-label="Stock">
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    const wrapper = container.querySelector("[data-slot=table-container]")!;
    expect(wrapper).toBeInTheDocument();
    expect(wrapper.className).not.toMatch(/overflow-(x-)?(auto|scroll)/);
    expect(wrapper.querySelector("[data-slot=scroll-area-viewport]")).toContainElement(screen.getByRole("table", { name: "Stock" }));
  });
});

describe("Button bare (story 01-06 review P3-10)", () => {
  it("gets shadcn's focus ring and disabled state when its className draws neither", () => {
    render(
      <Button variant="bare" className="text-accent" disabled>
        Lien
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Lien" });
    expect(button).toHaveClass("text-accent", "focus-visible:ring-3", "focus-visible:ring-ring/50", "disabled:opacity-50");
  });

  it("keeps the focus and disabled look its className draws", () => {
    render(
      <Button variant="bare" className="outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:text-line-strong">
        Rangée
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Rangée" });
    expect(button).toHaveClass("focus-visible:ring-2", "focus-visible:ring-accent", "disabled:text-line-strong");
    expect(button).not.toHaveClass("focus-visible:ring-3");
    expect(button).not.toHaveClass("disabled:opacity-50");
  });
});
