"use client";

import type { MyRequest, RequestAnswer } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { listingHref } from "@/lib/search";
import { RequestRow } from "./request-row";

const OWN = { own: true, supported: false, busy: false, onToggle: () => {} };

/**
 * « Mes demandes » (stories 11-01, 11-04, 11-09): the reader's requests as anyone sees them, then
 * the book the shops put on sale for it: its cover, title and author, and for each shop its
 * condition, price and « Voir le livre », or « Plus disponible chez Page 237 » once sold out or
 * withdrawn. An answer of before 11-09 (a price, no copy) reads « Page 237 · Prix proposé · 3 800 F ».
 * Their own « moi aussi » count shows, never the button. Signed out or none yet: an honest state.
 */
export function MyRequests({ items, signedOut = false, signInHref, now }: { items: MyRequest[]; signedOut?: boolean; signInHref: string; now: Date }) {
  const t = useTranslations("requests.mine");
  if (signedOut)
    return (
      <EmptyState
        linkAs={Link}
        level={2}
        art="empty"
        label={t("signedOut.label")}
        title={t("signedOut.title")}
        description={t("signedOut.description")}
        actions={[{ href: signInHref, label: t("signedOut.action"), variant: "ink" }]}
      />
    );
  if (items.length === 0) return <EmptyState linkAs={Link} level={2} art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />;
  return (
    <ul aria-label={t("title")} className="m-0 list-none p-0">
      {items.map((request) => (
        <RequestRow key={request.id} request={request} now={now} meToo={OWN} answered={request.status === "FOUND"} byCopies={request.answers.some((answer) => answer.byCopy)}>
          {request.answers.length > 0 ? <FoundBook answers={request.answers} /> : null}
        </RequestRow>
      ))}
    </ul>
  );
}

/**
 * The book the shops answered with (a row, never a card), then one line per shop. Also under a
 * request the reader said « moi aussi » to (story 11-09 review): the same book, the same shops.
 */
export function FoundBook({ answers }: { answers: RequestAnswer[] }) {
  const t = useTranslations("requests.mine");
  const tBook = useTranslations("book");
  const format = useFormat();
  // The book: the first copy that still exists names it (every copy answers the same request).
  const book = answers.find((answer) => answer.copy)?.copy ?? null;
  return (
    <div data-slot="found-book" className="mt-4 border-t border-line pt-4">
      {book ? (
        <div className="flex items-start gap-3.5">
          <span className="flex h-[84px] w-[63px] flex-none items-center justify-center overflow-hidden rounded-tile bg-mist">
            <BookCover
              title={book.book.title}
              author={book.book.author}
              photo={book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined}
              className={book.photoUrl ? "w-full" : "w-[80%]"}
            />
          </span>
          <div className="min-w-0">
            <p className="m-0 font-serif text-[20px] leading-tight text-ink">{book.book.title}</p>
            {book.book.author ? <p className="mt-0.5 text-[14px] text-ink-2">{book.book.author}</p> : null}
          </div>
        </div>
      ) : null}
      <ul aria-label={t("shopsLabel")} className="m-0 mt-3 flex list-none flex-col p-0">
        {answers.map((answer) => {
          const copy = answer.copy;
          const available = copy !== null && copy.inStock && !copy.withdrawn;
          return (
            <li key={`${answer.shopName}-${answer.answeredAt}`} data-slot="found-shop" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 text-[14.5px] last:border-b-0">
              {copy === null && !answer.byCopy ? (
                <span className="text-ink-2">{t("proposed", { shop: answer.shopName, price: format.price(answer.priceXaf) })}</span>
              ) : copy !== null && available ? (
                <>
                  <span className="flex-1 text-ink">
                    {t("offer", { shop: answer.shopName, condition: tBook(`conditions.${copy.condition}`), price: format.price(copy.priceXaf) })}
                  </span>
                  <Link href={listingHref(copy.book.slug, copy.listingId)} className={cn("font-semibold whitespace-nowrap text-accent-strong", focusRing)}>
                    {t("seeBook")}
                  </Link>
                </>
              ) : (
                <span className="text-muted">{t("gone", { shop: answer.shopName })}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
