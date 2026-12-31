import { buttonVariants } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { LanguageChoice } from "@/lib/books";
import { bookHref } from "@/lib/search";
import { useLanguageName } from "./copy-details";

/**
 * The choice of the copies' language above « Où l'acheter » (story 15-13): links changing
 * `?language=`, so the address can be shared. Each replaces the address: « Retour » leaves the page.
 * `listing`, the copy the address marks, is kept in the links that show it: a link to another
 * language would else be ignored.
 */
export function LanguageChoices({
  slug,
  choices,
  chosen,
  listing,
}: {
  /** The address's printing: only the query changes. */
  slug: string;
  choices: LanguageChoice[];
  chosen: string | null;
  listing: { id: string; language: string } | null;
}) {
  const t = useTranslations("book.offers");
  const languageName = useLanguageName();
  const href = (key: string | null) => {
    const marks = listing && (key === null || key === listing.language) ? { listing: listing.id } : null;
    const query = new URLSearchParams({ ...marks, ...(key === null ? {} : { language: key }) }).toString();
    return query ? `${bookHref(slug)}?${query}` : bookHref(slug);
  };
  const entries = [
    { key: null, text: t("languageChoice.all"), name: undefined },
    ...choices.map(({ key, language, count }) => {
      const name = language ? languageName(language) : t("languageUnknown");
      return { key, text: t("languageChoice.one", { language: name, count }), name: t("languageChoice.fullName", { language: name, count }) };
    }),
  ];
  return (
    <nav aria-label={t("languageChoice.name")} className="mt-3 flex flex-wrap gap-2">
      {entries.map((entry) => {
        const current = entry.key === chosen;
        return (
          <Link
            key={entry.key ?? ""}
            href={href(entry.key)}
            replace
            scroll={false}
            aria-current={current ? "true" : undefined}
            aria-label={entry.name}
            // The shadcn button's look on a link, as `EmptyState` draws its actions.
            className={buttonVariants({ variant: current ? "ink" : "outline", className: "h-11 rounded-full px-4 text-[14px] no-underline" })}
          >
            {entry.text}
          </Link>
        );
      })}
    </nav>
  );
}
