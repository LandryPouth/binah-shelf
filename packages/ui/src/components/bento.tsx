import type { ComponentProps, ComponentType, ReactNode } from "react";
import { cn } from "../lib/utils.ts";

/**
 * The bento of the signed-in home (`.bento` of binah.css) — the only place tiles are
 * allowed (no cards elsewhere). 4 columns, 2 at ≤ 700 px.
 */
export function BentoGrid({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="bento"
      className={cn("grid auto-rows-[150px] grid-cols-2 gap-2.5 desktop:auto-rows-[168px] desktop:grid-cols-4 desktop:gap-3.5", className)}
      {...props}
    />
  );
}

const WIDTH = { 1: "", 2: "col-span-2", 3: "col-span-2 desktop:col-span-3", 4: "col-span-2 desktop:col-span-4" } as const;
const HEIGHT = { 1: "", 2: "row-span-2", 3: "row-span-3" } as const;
const VARIANT = {
  default: "bg-surface shadow-tile",
  ink: "bg-accent-deep text-paper",
  sky: "bg-accent-soft",
} as const;

type LinkProps = { href: string; className?: string; children?: ReactNode; "data-slot"?: string; "data-variant"?: string };

export type TileProps = {
  w?: keyof typeof WIDTH;
  h?: keyof typeof HEIGHT;
  variant?: keyof typeof VARIANT;
  /** A tile that opens something is a link (hover lifts it). */
  href?: string;
  linkAs?: ComponentType<LinkProps>;
  className?: string;
  children?: ReactNode;
};

export function Tile({ w = 1, h = 1, variant = "default", href, linkAs, className, children }: TileProps) {
  const classes = cn(
    "group/tile relative flex min-w-0 flex-col overflow-hidden rounded-tile p-3.5 text-inherit no-underline desktop:rounded-dialog desktop:p-5",
    WIDTH[w],
    HEIGHT[h],
    VARIANT[variant],
    href && variant === "default" && "hover:shadow-tile-hover",
    className,
  );
  if (href) {
    const Link = linkAs ?? "a";
    return (
      <Link href={href} data-slot="tile" data-variant={variant} className={classes}>
        {children}
      </Link>
    );
  }
  return (
    <div data-slot="tile" data-variant={variant} className={classes}>
      {children}
    </div>
  );
}

/** The small uppercase kicker of a tile (`.tl-k`). */
export function TileLabel({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("text-[11px] font-semibold tracking-[0.1em] text-muted uppercase group-data-[variant=ink]/tile:text-sky", className)}
      {...props}
    />
  );
}
