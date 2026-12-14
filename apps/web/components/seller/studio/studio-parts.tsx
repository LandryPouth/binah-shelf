"use client";

import type { SellerEdition } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";
import type { BookValues } from "@/lib/book-fields";

/** A numbered section of the board (`.blk`): a 2 px ink rule, its number in mono blue, a serif title. */
export function Section({ number, title, aside, children }: { number: string; title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mb-11 border-t-2 border-ink pt-5 desktop:mb-13">
      <h2 id={id} className="flex flex-wrap items-baseline gap-3.5 font-serif text-[28px] leading-none font-normal text-ink desktop:text-[34px]">
        <span className="font-mono text-[13px] font-medium text-accent">{number}</span>
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

/** « Le livre » as the preview reads it: what the seller typed, as an edition would show. */
export function previewOf(book: BookValues): SellerEdition | null {
  const title = book.title.trim();
  if (!title) return null;
  return { id: "", workId: "", title, author: book.author.trim(), publisher: null, format: null, publishedYear: null, isbn: null, language: null, rayon: null, pages: null };
}

/** « Effacer » beside « Le livre »: empties the section. */
export function ClearBook({ onClear }: { onClear: () => void }) {
  const t = useTranslations("listingForm.book");
  return (
    <Button type="button" variant="outline" onClick={onClear} className="ml-auto h-11 self-center rounded-full border-line-strong bg-transparent px-4 font-sans text-[14px]">
      {t("clear")}
    </Button>
  );
}
