import type { EditionLabel as Edition } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";

/**
 * A copy's edition, « Présence Africaine · poche · 1971 » (story 04-01): only what the edition
 * has, and its ISBN when another edition of the work would read the same. The API sends it only
 * when the work has more than one edition (the book page), or for a copy of another edition
 * than an ISBN search's (the search), so a one-edition book shows no label.
 */
export function EditionLabel({ edition, className }: { edition: Edition | undefined; className?: string }) {
  // Most cards have none: their pages (a shop's shelf, « Mon étagère ») need no edition words.
  return edition ? <EditionText edition={edition} className={className} /> : null;
}

function EditionText({ edition, className }: { edition: Edition; className?: string }) {
  const t = useTranslations("catalogEditions");
  const parts = [edition.publisher, edition.format ? t(`formats.${edition.format}`) : null, edition.publishedYear?.toString() ?? null, edition.isbn ? t("isbn", { isbn: edition.isbn }) : null].filter(
    (part): part is string => Boolean(part),
  );
  if (parts.length === 0) return null;
  return (
    <span data-slot="edition-label" className={cn("text-[13px] text-muted", className)}>
      <span className="sr-only">{t("label")}</span> <span>{parts.join(" · ")}</span>
    </span>
  );
}
