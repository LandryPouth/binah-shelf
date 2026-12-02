import type { BookPage } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";

type Edition = NonNullable<NonNullable<BookPage["listing"]>["edition"]>;

/**
 * A copy's edition, « Présence Africaine · poche · 1971 » (story 04-01): only what the edition
 * has. The API sends it only when the work has more than one edition, so a one-edition book
 * shows no label.
 */
export function EditionLabel({ edition, className }: { edition: Edition | undefined; className?: string }) {
  const t = useTranslations("catalogEditions");
  if (!edition) return null;
  const parts = [edition.publisher, edition.format ? t(`formats.${edition.format}`) : null, edition.publishedYear?.toString() ?? null].filter(
    (part): part is string => Boolean(part),
  );
  if (parts.length === 0) return null;
  return (
    <span data-slot="edition-label" className={cn("text-[13px] text-muted", className)}>
      <span className="sr-only">{t("label")}</span> <span>{parts.join(" · ")}</span>
    </span>
  );
}
