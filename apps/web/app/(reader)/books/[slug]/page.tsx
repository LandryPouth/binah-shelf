import { formatXaf } from "@binah/shared";
import type { BookCondition } from "@binah/openapi-client";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import type { BookPage as BookPageData } from "@binah/openapi-client";
import { getBookPage } from "@/lib/books";

type Props = { params: Promise<{ slug: string }> };

export default async function BookPage({ params }: Props) {
  const { slug } = await params;
  const book = await getBookPage(slug);
  if (!book) notFound();
  return <BookDetails book={book} />;
}

function BookDetails({ book }: { book: BookPageData }) {
  const t = useTranslations("book");
  const { listing } = book;
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 desktop:px-8 desktop:py-16">
      <h1 className="font-serif text-4xl leading-tight tracking-[-0.012em] text-ink desktop:text-5xl">{book.title}</h1>
      <p className="mt-2 text-muted">{book.author}</p>
      {listing ? (
        <dl className="mt-8 divide-y divide-line border-y border-line">
          <div className="flex items-baseline justify-between gap-4 py-4">
            <dt className="text-muted">{t("price")}</dt>
            <dd className="font-serif text-3xl text-ink">{formatXaf(listing.priceXaf)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-4">
            <dt className="text-muted">{t("store")}</dt>
            <dd className="text-ink">{listing.store.name}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-4">
            <dt className="text-muted">{t("condition")}</dt>
            <dd
              className={`rounded-full px-2.5 py-0.5 text-sm ${
                // `ok` is reserved to the positive status "Neuf" (tokens.md); other conditions stay neutral.
                listing.condition === "NEW" ? "bg-ok-soft text-ok" : "bg-mist text-ink-2"
              }`}
            >
              {t(`conditions.${listing.condition satisfies BookCondition}`)}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-8 text-muted">{t("noListing")}</p>
      )}
    </main>
  );
}
