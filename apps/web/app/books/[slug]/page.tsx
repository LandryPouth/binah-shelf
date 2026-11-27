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
    <main>
      <h1>{book.title}</h1>
      <p>{book.author}</p>
      {listing ? (
        <dl>
          <dt>{t("store")}</dt>
          <dd>{listing.store.name}</dd>
          <dt>{t("price")}</dt>
          <dd>{formatXaf(listing.priceXaf)}</dd>
          <dt>{t("condition")}</dt>
          <dd>{t(`conditions.${listing.condition satisfies BookCondition}`)}</dd>
        </dl>
      ) : (
        <p>{t("noListing")}</p>
      )}
    </main>
  );
}
