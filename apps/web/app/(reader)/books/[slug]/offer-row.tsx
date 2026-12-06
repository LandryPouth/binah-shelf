"use client";

import type { BookOffer } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { buttonVariants } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ConditionTag } from "./copy-details";
import { CopyPhotoList, CopyStand } from "./copy-photos";

/** A description longer than this, or of more than three lines, is clamped on the row with « Lire la suite ». */
const LONG_DESCRIPTION = 160;
const ACTION = "h-12 px-5.5 text-[15px] no-underline";

export type OfferRowProps = {
  offer: BookOffer;
  /** The book, for the generated cover of an offer without photo. */
  title: string;
  author: string;
  /** « Bastos, Yaoundé » */
  where: string;
  /** The shop's page (`@/lib/stores` reads the server's API client: built on the server). */
  shopHref: string;
  /** The offer's edition label, when the offers are of several editions (server-rendered). */
  edition: ReactNode;
  /** The offer's heart (story 06-06), server-rendered with its first state. */
  heart: ReactNode;
  /** The address's `?listing=` names this offer: the row is marked and scrolled to. */
  marked: boolean;
};

/**
 * One row of « Où l'acheter » (story 04-09, boards Livre and Livre-mobile): a line, never a card.
 * Its main photo, the shop and where it is, the condition, the shop's description (plain text,
 * clamped), price, stock and heart. « L'exemplaire » (the photo, or the phone's link) opens the
 * offer's detail in the one Overlay: its photos, condition and what it means, description and
 * edition — a drawer on a phone, a window on a computer, where the row already shows the same
 * content and « Ce que veut dire » opens the condition's explanation alone.
 */
export function OfferRow({ offer, title, author, where, shopHref, edition, heart, marked }: OfferRowProps) {
  const t = useTranslations("book");
  const [open, setOpen] = useState<null | { photo: number }>(null);
  const [meaning, setMeaning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const shop = offer.store.name;
  const condition = t(`conditions.${offer.condition}`);
  const alt = t("photoAlt", { shop });
  const main = offer.photos[0];
  const long = (offer.description?.length ?? 0) > LONG_DESCRIPTION || (offer.description?.split("\n").length ?? 0) > 3;
  const last = offer.quantity === 1;

  useEffect(() => {
    // The offer a shared link, the shelf or a shop page pointed to: brought into view once.
    if (marked) row.current?.scrollIntoView?.({ block: "center" });
  }, [marked]);

  return (
    <li
      ref={row}
      id={`offre-${offer.listingId}`}
      data-slot="offer"
      data-marked={marked || undefined}
      className={cn(
        "grid scroll-mt-24 grid-cols-[68px_minmax(0,1fr)_auto] gap-3 border-b border-line py-4",
        "desktop:grid-cols-[104px_minmax(0,1fr)_168px] desktop:gap-5.5 desktop:px-1 desktop:py-5",
        marked && "-mx-[18px] border-l-[3px] border-l-accent bg-accent-soft pr-[18px] pl-[15px] desktop:mx-0 desktop:pr-3 desktop:pl-4",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen({ photo: 0 })}
        aria-label={main ? t("offers.seePhotos", { shop }) : t("offers.copyOf", { shop })}
        className={cn("block self-start rounded-tile desktop:cursor-zoom-in", focusRing)}
      >
        <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
          <BookCover title={title} author={author} photo={main ? { src: main, alt } : undefined} className={main ? "w-full" : "w-[70%]"} />
        </span>
      </button>

      <div className="min-w-0">
        {marked ? (
          <span data-slot="offer-marked" className="mb-1.5 inline-flex h-5.5 items-center rounded-md bg-surface px-2 text-[11px] font-semibold text-accent-strong">
            {t("offers.marked")}
          </span>
        ) : null}
        <Link
          href={shopHref}
          className={cn("block font-semibold text-ink no-underline hover:text-accent-strong desktop:text-base", focusRing)}
        >
          {shop}
        </Link>
        <span className="block text-[12.5px] text-muted desktop:text-[13px]">{where}</span>
        {edition ? <span className="block">{edition}</span> : null}
        <p className="mt-2 flex flex-wrap items-center gap-2.5">
          <ConditionTag condition={offer.condition} />
          <button
            type="button"
            onClick={() => setMeaning(true)}
            className={cn("hidden cursor-pointer text-[13px] font-medium text-accent-strong underline decoration-accent-strong/35 underline-offset-3 hover:decoration-current desktop:inline", focusRing)}
          >
            {t("conditionMeaning", { condition })}
          </button>
        </p>
        {offer.description ? (
          <>
            <p
              data-slot="offer-description"
              className={cn(
                "mt-2 max-w-[560px] text-[13.5px] whitespace-pre-line text-ink-2 [overflow-wrap:anywhere] desktop:mt-2.5 desktop:text-[14.5px]",
                "line-clamp-2",
                expanded ? "desktop:line-clamp-none" : "desktop:line-clamp-3",
              )}
            >
              {offer.description}
            </p>
            {long ? (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
                className={cn("mt-1 hidden cursor-pointer text-[13px] font-medium text-accent-strong underline decoration-accent-strong/35 underline-offset-3 desktop:inline", focusRing)}
              >
                {expanded ? t("offers.readLess") : t("offers.readMore")}
              </button>
            ) : null}
          </>
        ) : null}
        {offer.photos.length > 1 ? (
          <div className="mt-3 hidden items-center gap-1.5 desktop:flex">
            {offer.photos.map((photo, index) => (
              <button
                key={photo}
                type="button"
                onClick={() => setOpen({ photo: index })}
                aria-label={t("copyPhotos.show", { n: index + 1, total: offer.photos.length })}
                className={cn("w-[38px] shrink-0 cursor-zoom-in overflow-hidden rounded-lg", focusRing)}
              >
                {/* Cloudinary already delivers it optimised (f_auto,q_auto), as BookCover's photo. */}
                {/* oxlint-disable-next-line nextjs/no-img-element */}
                <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[3/4] w-full bg-mist object-cover" />
              </button>
            ))}
            <span className="ml-1 text-[12.5px] text-muted">{t("offers.photos", { count: offer.photos.length })}</span>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen({ photo: 0 })}
          className={cn("-mb-3 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-accent-strong desktop:hidden", focusRing)}
        >
          {t("offers.copy")}
          <span className="sr-only"> {t("offers.copyOf", { shop })}</span>
          <span className="font-normal text-muted">· {offer.photos.length ? t("offers.photos", { count: offer.photos.length }) : t("offers.noPhoto")}</span>
        </button>
      </div>

      <div className="flex flex-col items-end gap-0.5 text-right desktop:gap-1.5">
        <span className="-mt-1 -mr-1.5 desktop:order-last desktop:mt-0.5 desktop:mr-0">{heart}</span>
        <span data-slot="offer-price" className="font-mono text-[17px] whitespace-nowrap text-ink desktop:text-2xl desktop:tracking-[-0.03em]">
          {formatXaf(offer.priceXaf)}
        </span>
        <span className={cn("text-xs whitespace-nowrap desktop:text-[13px]", last ? "font-semibold text-accent-strong" : "text-muted")}>
          {last ? t("lastCopy") : t("stock", { count: offer.quantity })}
        </span>
      </div>

      <Overlay
        open={open !== null}
        onOpenChange={(next) => setOpen(next ? (open ?? { photo: 0 }) : null)}
        title={t("offers.copy")}
        description={`${shop} · ${where}`}
        closeLabel={t("sheets.close")}
        wide
        footer={
          <Link href={shopHref} className={buttonVariants({ variant: "outline", className: ACTION })}>
            {t("offers.seeShop")}
          </Link>
        }
      >
        <div data-slot="offer-copy">
          <div className="hidden desktop:block">
            {open ? <CopyStand key={open.photo} title={title} author={author} photos={offer.photos} alt={alt} initial={open.photo} /> : null}
          </div>
          <div className="desktop:hidden">
            {offer.photos.length ? (
              <CopyPhotoList photos={offer.photos} alt={alt} />
            ) : (
              <div className="mb-4 flex w-[96px] justify-center">
                <BookCover title={title} author={author} className="w-full" />
              </div>
            )}
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-2.5">
            <ConditionTag condition={offer.condition} />
            <span className="font-mono text-lg text-ink">{formatXaf(offer.priceXaf)}</span>
            <span className={cn("text-[13px]", last ? "font-semibold text-accent-strong" : "text-muted")}>
              {last ? t("lastCopy") : t("stock", { count: offer.quantity })}
            </span>
          </p>
          <p className="mt-2.5 text-[13.5px] text-muted">
            <b className="font-semibold text-ink">{t("offers.meaning", { condition })}</b> {t(`conditionText.${offer.condition}`)}
          </p>
          {offer.description ? (
            <div className="mt-2.5 border-b border-line py-3">
              <span className="block text-[12.5px] text-muted">{t("offers.shopWords")}</span>
              <p className="mt-1 whitespace-pre-line text-ink [overflow-wrap:anywhere]">{offer.description}</p>
            </div>
          ) : null}
          {edition ? (
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm">
              <span className="text-muted">{t("offers.edition")}</span>
              <span className="text-right">{edition}</span>
            </div>
          ) : null}
        </div>
      </Overlay>

      <Overlay
        open={meaning}
        onOpenChange={setMeaning}
        title={t("conditionMeaning", { condition })}
        closeLabel={t("sheets.close")}
        footer={
          <button type="button" onClick={() => setMeaning(false)} className={buttonVariants({ variant: "ink", className: ACTION })}>
            {t("sheets.understood")}
          </button>
        }
      >
        <p className="text-[15px] text-ink-2">{t(`conditionText.${offer.condition}`)}</p>
      </Overlay>
    </li>
  );
}
