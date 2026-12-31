import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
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
  shops,
}: {
  /** The address's printing: only the query changes. */
  slug: string;
  choices: LanguageChoice[];
  chosen: string | null;
  listing: { id: string; language: string } | null;
  /** The shops of the copies shown, said with the choice. */
  shops: number;
}) {
  const t = useTranslations("book.offers");
  const languageName = useLanguageName();
  const href = (key: string | null) => {
    const marks = listing && (key === null || key === listing.language) ? { listing: listing.id } : null;
    const query = new URLSearchParams({ ...marks, ...(key === null ? {} : { language: key }) }).toString();
    return query ? `${bookHref(slug)}?${query}` : bookHref(slug);
  };
  const entries = [
    { key: null, text: t("languageChoice.all"), name: undefined, language: t("languageChoice.all") },
    ...choices.map(({ key, language, count }) => {
      const name = language ? languageName(language) : t("languageUnknown");
      return { key, text: t("languageChoice.one", { language: name, count }), name: t("languageChoice.fullName", { language: name, count }), language: name };
    }),
  ];
  const said = entries.find((entry) => entry.key === chosen)!;
  return (
    <>
      {/* A choice changes the list below in place: a screen reader is told (review round 1, P3-5). */}
      <p aria-live="polite" data-slot="language-announcement" className="sr-only">
        {t("languageChoice.shown", { language: said.language, count: shops })}
      </p>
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
              // The shadcn button's look on a link; `cn` lets the outline's border win over the base's transparent one.
              className={cn(buttonVariants({ variant: current ? "ink" : "outline" }), "h-11 rounded-full px-4 text-[14px] no-underline")}
            >
              {entry.text}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
