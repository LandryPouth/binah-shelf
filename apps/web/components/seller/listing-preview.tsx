"use client";

import type { BookCondition, SellerEdition } from "@binah/openapi-client";
import { COMMISSION_RATE_PERCENT } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { useTranslations } from "next-intl";
import { conditionTone } from "@/components/catalog/listing-card";
import { payout } from "@/lib/seller-listings";
import { useFormat } from "@/lib/format";

/**
 * « Ce que verront les lecteurs » (boards Vendeur-ajout, Vendeur-ajout-mobile): the copy as a
 * reader will meet it — the main photo (story 04-03) or else its generated cover, the title, the author,
 * the price and the shop — then what the seller receives at the shared rate (rule A1, 10 %,
 * `COMMISSION_RATE_PERCENT` through `commissionXaf`; not the board's « pilote · 5 % »).
 */
export function ListingPreview({
  edition,
  condition,
  priceXaf,
  shopName,
  photoUrl = null,
  photoIsCover = false,
}: {
  edition: SellerEdition | null;
  condition: BookCondition | null;
  priceXaf: number | null;
  shopName: string;
  /** The main photo's local preview, once the seller picked one. */
  photoUrl?: string | null;
  /** `photoUrl` is the edition's cover the seller keeps (story 15-01): no photo of the copy, so no tag says so. */
  photoIsCover?: boolean;
}) {
  const format = useFormat();
  const t = useTranslations("listingForm.preview");
  const tBook = useTranslations("book");
  const money = payout(priceXaf);
  const title = edition?.title ?? t("placeholder");
  return (
    <div data-slot="listing-preview">
      <h2 className="mb-3.5 text-[12px] font-semibold tracking-[0.1em] text-muted uppercase">{t("title")}</h2>
      <div className="flex max-w-[280px] gap-4 wide:block">
        <div className="relative w-[96px] shrink-0 wide:w-full">
          <BookCover
            title={title}
            author={edition?.author ?? ""}
            photo={photoUrl ? { src: photoUrl, alt: photoIsCover ? t("cover") : t("photo") } : undefined}
            className={edition || photoUrl ? "w-full" : "w-full opacity-60"}
          />
          {photoIsCover ? null : (
            <span data-slot="preview-tag" className="absolute bottom-2 left-2 hidden rounded-full px-2.5 py-0.5 text-xs text-paper glass-dark wide:inline-block">
              {photoUrl ? t("photo") : t("generated")}
            </span>
          )}
        </div>
        <div className="min-w-0 wide:mt-3">
          <p className={edition ? "truncate font-serif text-lg leading-tight text-ink" : "truncate font-serif text-lg leading-tight text-muted"}>{title}</p>
          {edition ? <p className="mt-0.5 truncate text-sm text-muted">{edition.author}</p> : null}
          {condition ? <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs ${conditionTone(condition)}`}>{tBook(`conditions.${condition}`)}</span> : null}
          <p className="mt-1.5 flex items-baseline gap-2">
            {money ? (
              <span data-slot="preview-price" className="font-mono text-[15px] whitespace-nowrap text-ink">
                {format.price(money.priceXaf)}
              </span>
            ) : (
              <span className="text-[13px] whitespace-nowrap text-muted">{t("noPrice")}</span>
            )}
            <span className="truncate text-[12px] text-muted">{shopName}</span>
          </p>
        </div>
      </div>
      <dl className="mt-5.5 border-t border-line text-[14.5px]">
        <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.75">
          <dt>{t("receive")}</dt>
          <dd data-slot="preview-receive" className="font-mono text-[15px] whitespace-nowrap text-ink">
            {money ? format.price(money.receivedXaf) : "—"}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.75">
          <dt>{t("commission", { rate: COMMISSION_RATE_PERCENT })}</dt>
          <dd data-slot="preview-commission" className="font-mono text-[15px] whitespace-nowrap text-muted">
            {money ? format.price(money.commissionXaf) : "—"}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[12.5px] text-muted">{t("note")}</p>
    </div>
  );
}
