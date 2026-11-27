import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";

/**
 * The footer of the `Main` board: the logo mark with "Binah Shelf" written in full
 * (the "BiShlf" abbreviation lives only inside the logo), the slogan, its sub-line,
 * and columns of links.
 */
export type FooterColumn = { title: string; links: { href: string; label: string }[] };

export type SiteFooterProps = {
  name: string;
  slogan: string;
  subline: string;
  columns: FooterColumn[];
  navLabel: string;
  linkAs?: LinkComponent;
};

export function SiteFooter({ name, slogan, subline, columns, navLabel, linkAs: A = "a" }: SiteFooterProps) {
  return (
    <footer data-slot="site-footer" className="border-t border-line pt-12 pb-10">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-end justify-between gap-10 px-[18px] desktop:px-10">
        <div>
          <div className="flex items-center gap-3">
            <Logo size={64} variant="mark" />
            <span className="font-serif text-5xl leading-[0.9] text-ink desktop:text-[64px]">{name}</span>
          </div>
          <p className="mt-3.5 font-serif text-2xl text-ink italic">{slogan}</p>
          <p className="mt-1.5 text-[13.5px] text-muted">{subline}</p>
        </div>
        <nav aria-label={navLabel} className="flex flex-wrap gap-12 text-sm">
          {columns.map((column) => (
            <div key={column.title} className="flex flex-col desktop:gap-2">
              <span className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">{column.title}</span>
              {column.links.map((link) => (
                <A key={link.label} href={link.href} className="inline-flex min-h-11 items-center text-ink hover:text-accent-strong desktop:min-h-0">
                  {link.label}
                </A>
              ))}
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
