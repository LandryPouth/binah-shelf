import type { BookCondition, BookPage } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { conditionTone } from "@/components/catalog/listing-card";


/** The condition as a small pill. */
export function ConditionTag({ condition, className }: { condition: BookCondition; className?: string }) {
  const t = useTranslations("book");
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-sm whitespace-nowrap", conditionTone(condition), className)}>
      {t(`conditions.${condition satisfies BookCondition}`)}
    </span>
  );
}

/** A language's French name: from the messages for the usual ones, else the browser's own list. */
export function useLanguageName() {
  const t = useTranslations("search.filters");
  return (code: string) => {
    if (t.has(`languages.${code}`)) return t(`languages.${code}`);
    const name = new Intl.DisplayNames(["fr"], { type: "language" }).of(code) ?? code;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
}

type Detail = { key: string; label: string; value: string; mono?: boolean };

/** The book's reference, one row per value it has: never a placeholder for a missing one. */
function useDetails(book: BookPage): Detail[] {
  const t = useTranslations("book");
  const languageName = useLanguageName();
  const rows: (Detail | null)[] = [
    book.publisher ? { key: "publisher", label: t("details.publisher"), value: book.publisher } : null,
    book.publishedYear !== null ? { key: "year", label: t("details.year"), value: String(book.publishedYear) } : null,
    book.format ? { key: "format", label: t("details.format"), value: t(`formats.${book.format}`) } : null,
    book.pages !== null ? { key: "pages", label: t("details.pages"), value: String(book.pages) } : null,
    { key: "language", label: t("details.language"), value: languageName(book.language) },
    book.isbn ? { key: "isbn", label: t("details.isbn"), value: book.isbn, mono: true } : null,
  ];
  return rows.filter((row): row is Detail => row !== null);
}

/**
 * The details of board Livre (Éditeur, Année, Format, Pages, Langue, ISBN). `grid`: the
 * desktop's facts, three to a row under a hairline (no tile: a book has some of them only); `list`: the lines of the mobile drawer.
 */
export function BookDetailsList({ book, layout }: { book: BookPage; layout: "grid" | "list" }) {
  const t = useTranslations("book");
  const details = useDetails(book);
  if (layout === "grid") {
    return (
      <dl
        aria-label={t("details.label")}
        data-slot="book-details"
        className="grid grid-cols-2 gap-x-6 desktop:grid-cols-3"
      >
        {details.map((d) => (
          <div key={d.key} className="border-t border-line py-3 text-xs text-muted">
            <dt>{d.label}</dt>
            <dd className={cn("mt-0.5 text-sm font-medium text-ink", d.mono && "font-mono text-[13px]")}>{d.value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl aria-label={t("details.label")} data-slot="book-details">
      {details.map((d) => (
        <div key={d.key} className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm">
          <dt className="text-muted">{d.label}</dt>
          <dd className={cn("text-right text-ink", d.mono && "font-mono text-[13px]")}>{d.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** « Ce que veut dire « Neuf » », and its explanation. */
export function ConditionMeaning({ condition, headingLevel = 2 }: { condition: BookCondition; headingLevel?: 2 | 3 }) {
  const t = useTranslations("book");
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div data-slot="condition-meaning">
      <Heading className="font-serif text-[28px] leading-tight text-ink desktop:text-[34px]">
        {t("conditionMeaning", { condition: t(`conditions.${condition}`) })}
      </Heading>
      <p className="mt-2.5 max-w-[600px] text-ink-2">{t(`conditionText.${condition}`)}</p>
    </div>
  );
}
