"use client";

import type { BookOffer } from "@binah/openapi-client";

import { BookCover } from "@binah/ui/components/book-cover";
import { Button, buttonVariants } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { ConditionTag } from "./copy-details";
import { CopyPhotoList, CopyStand } from "./copy-photos";
import { Receive } from "./receive";
import { useFormat } from "@/lib/format";
import { ShopWords } from "@/components/catalog/shop-words";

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
  /** The copy's language, named when the offers' differ (story 15-11); null: not said. */
  language: string | null;
  /** The offer's edition label, when the offers are of several editions (server-rendered). */
  edition: ReactNode;
  /** The offer's heart (story 06-06), server-rendered with its first state. */
  heart: ReactNode;
  /** « Ajouter au panier » (story 07-01), server-rendered with the session's user. */
  addToCart: ReactNode;
  /** « Signaler » (story 10-05): the quiet link under the description, with the session's user. */
  report: ReactNode;
  /** The address's `?listing=` names this offer: the row is marked and scrolled to. */
  marked: boolean;
  /** Quantity 1 and no other offer of this shop in this language on the page: « Dernier exemplaire ». */
  lastCopy: boolean;
  /** City names, for a delivery zone « Reste de Yaoundé » (story 07-03). */
  cityNames: Record<string, string>;
};

/** Whether `element`'s clamped text runs past its lines, measured again when its width changes. */
function useOverflows(element: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const node = element.current;
    if (!node || !active) return;
    const measure = () => setOverflows(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [element, active]);
  return overflows;
}

/**
 * One row of « Où l'acheter » (story 04-09, boards Livre and Livre-mobile): a line, never a card.
 * Its main photo, the shop and where it is, the condition, the shop's description (plain text,
 * clamped), price, stock and heart. « L'exemplaire » (the photo, or the phone's link) opens the
 * offer's detail in the one Overlay: its photos, condition and what it means, description and
 * edition — a drawer on a phone, a window on a computer, where the row already shows the same
 * content and « Ce que veut dire » opens the condition's explanation alone.
 */
export function OfferRow({ offer, title, author, where, shopHref, language, edition, heart, addToCart, report, marked, lastCopy, cityNames }: OfferRowProps) {
  const format = useFormat();
  const t = useTranslations("book");
  const [open, setOpen] = useState<null | { photo: number }>(null);
  const [meaning, setMeaning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const description = useRef<HTMLParagraphElement>(null);
  // Measured while clamped; once opened, « Réduire » stays.
  const clamped = useOverflows(description, !expanded);
  const shop = offer.store.name;
  // Story 15-12: a copy under the book's other title keeps that title, on its row, its cover and in its names.
  const copyTitle = offer.title ?? title;
  const titled = offer.title && language
    ? t.rich("offers.otherTitle", { title: offer.title, language, i: (chunks) => <i>{chunks}</i> })
    : null;
  const condition = t(`conditions.${offer.condition}`);
  const alt = t("photoAlt", { shop });
  // The last picture is the edition's cover its seller kept (story 15-01, review P2-4): named as the book's cover, never as the copy's photo.
  const coverAlt = offer.coverIncluded ? t("coverAlt", { title: copyTitle }) : undefined;
  // Story 11-05: the copy's table of contents, shown last in « L'exemplaire », named as such.
  const pictures = offer.tableOfContentsUrl ? [...offer.photos, offer.tableOfContentsUrl] : offer.photos;
  const alts = offer.tableOfContentsUrl
    ? pictures.map((_, index) => (index === pictures.length - 1 ? t("tableOfContentsAlt", { title: copyTitle }) : coverAlt && index === offer.photos.length - 1 ? coverAlt : alt))
    : undefined;
  const main = offer.photos[0];
  const mainAlt = coverAlt && offer.photos.length === 1 ? coverAlt : alt;
  const last = lastCopy;
  // In a button's name the language follows the condition when the offers' differ (story 15-11), the other title before it (15-12).
  const said = [offer.title, language].filter(Boolean).join(", ");
  const priced = { condition: said ? t("offers.conditionAndLanguage", { condition, language: said }) : condition, price: format.price(offer.priceXaf) };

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
      aria-current={marked ? "true" : undefined}
      className={cn(
        "grid scroll-mt-24 grid-cols-[68px_minmax(0,1fr)_auto] gap-3 border-b border-line py-4",
        "desktop:grid-cols-[104px_minmax(0,1fr)_168px] desktop:gap-5.5 desktop:px-1 desktop:py-5",
        marked && "-mx-[18px] border-l-[3px] border-l-accent bg-accent-soft pr-[18px] pl-[15px] desktop:mx-0 desktop:pr-3 desktop:pl-4",
      )}
    >
      <Button
        variant="bare"
        type="button"
        onClick={() => setOpen({ photo: 0 })}
        aria-label={main ? t("offers.seePhotos", { shop, ...priced }) : t("offers.copyOf", { shop, ...priced })}
        className={cn("block self-start rounded-tile desktop:cursor-zoom-in", focusRing)}
      >
        <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
          <BookCover title={copyTitle} author={author} photo={main ? { src: main, alt: mainAlt } : undefined} className={main ? "w-full" : "w-[70%]"} />
        </span>
      </Button>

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
        {language ? (
          <span data-slot="offer-language" className="block text-[12.5px] text-ink-2 desktop:text-[13px]">
            {titled ?? language}
          </span>
        ) : null}
        {edition ? <span className="block">{edition}</span> : null}
        <p className="mt-2 flex flex-wrap items-center gap-2.5">
          <ConditionTag condition={offer.condition} />
          <Button
            variant="bare"
            type="button"
            onClick={() => setMeaning(true)}
            className={cn("hidden cursor-pointer text-[13px] font-medium text-accent-strong underline decoration-accent-strong/35 underline-offset-3 hover:decoration-current desktop:inline", focusRing)}
          >
            {t("conditionMeaning", { condition })}
          </Button>
        </p>
        {offer.description ? (
          <>
            <ShopWords
              field={offer.description}
              textRef={description}
              slot="offer-description"
              className={cn(
                "mt-2 max-w-[560px] text-[13.5px] whitespace-pre-line text-ink-2 [overflow-wrap:anywhere] desktop:mt-2.5 desktop:text-[14.5px]",
                expanded ? "line-clamp-3 desktop:line-clamp-none" : "line-clamp-3",
              )}
            />
            {clamped || expanded ? (
              <>
                {/* The phone opens the copy's drawer, where the whole text is; the computer opens it in place. */}
                <Button
                  variant="bare"
                  type="button"
                  onClick={() => setOpen({ photo: 0 })}
                  className={cn("mt-0.5 inline-flex min-h-11 cursor-pointer items-center text-[13px] font-medium text-accent-strong desktop:hidden", focusRing)}
                >
                  {t("offers.readMore")}
                  <span className="sr-only"> {t("offers.copyOf", { shop, ...priced })}</span>
                </Button>
                <Button
                  variant="bare"
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                  className={cn("mt-1 hidden cursor-pointer text-[13px] font-medium text-accent-strong underline decoration-accent-strong/35 underline-offset-3 desktop:inline", focusRing)}
                >
                  {expanded ? t("offers.readLess") : t("offers.readMore")}
                </Button>
              </>
            ) : null}
          </>
        ) : null}
        <span className="block">{report}</span>
        {offer.photos.length > 1 ? (
          <div className="mt-3 hidden items-center gap-1.5 desktop:flex">
            {offer.photos.map((photo, index) => (
              <Button
                variant="bare"
                key={`${index}-${photo}`}
                type="button"
                onClick={() => setOpen({ photo: index })}
                aria-label={t("copyPhotos.show", { n: index + 1, total: offer.photos.length })}
                className={cn("w-[38px] shrink-0 cursor-zoom-in overflow-hidden rounded-lg", focusRing)}
              >
                {/* Cloudinary already delivers it optimised (f_auto,q_auto), as BookCover's photo. */}
                {/* oxlint-disable-next-line nextjs/no-img-element */}
                <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[3/4] w-full bg-mist object-cover" />
              </Button>
            ))}
            <span className="ml-1 text-[12.5px] text-muted">{t("offers.photos", { count: offer.photos.length })}</span>
          </div>
        ) : null}
        <Receive handover={offer.handover} shop={shop} cityNames={cityNames} />
        <Button
          variant="bare"
          type="button"
          onClick={() => setOpen({ photo: 0 })}
          className={cn("-mb-3 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-accent-strong desktop:hidden", focusRing)}
        >
          {t("offers.copy")}
          <span className="sr-only"> {t("offers.copyOf", { shop, ...priced })}</span>
          <span className="font-normal text-muted">· {offer.photos.length ? t("offers.photos", { count: offer.photos.length }) : t("offers.noPhoto")}</span>
        </Button>
      </div>

      <div className="flex flex-col items-end gap-0.5 text-right desktop:gap-1.5">
        <span className="-mt-1 -mr-1.5 desktop:order-last desktop:mt-0.5 desktop:mr-0">{heart}</span>
        <span data-slot="offer-price" className="font-mono text-[17px] whitespace-nowrap text-ink desktop:text-2xl desktop:tracking-[-0.03em]">
          {format.price(offer.priceXaf)}
        </span>
        <span className={cn("text-xs whitespace-nowrap desktop:text-[13px]", last ? "font-semibold text-accent-strong" : "text-muted")}>
          {last ? t("lastCopy") : t("stock", { count: offer.quantity })}
        </span>
        {/* Orders paused today (story 07-03): « Commandes en pause jusqu’au … » says why, nothing to add. */}
        {offer.handover.pausedUntil ? null : <span className="mt-1.5 desktop:mt-1">{addToCart}</span>}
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
            {open ? <CopyStand key={open.photo} title={copyTitle} author={author} photos={pictures} alt={alt} coverAlt={coverAlt} alts={alts} initial={open.photo} /> : null}
          </div>
          <div className="desktop:hidden">
            {pictures.length ? (
              <CopyPhotoList photos={pictures} alt={alt} coverAlt={coverAlt} alts={alts} />
            ) : (
              <div className="mb-4 flex w-[96px] justify-center">
                <BookCover title={copyTitle} author={author} className="w-full" />
              </div>
            )}
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-2.5">
            <ConditionTag condition={offer.condition} />
            <span className="font-mono text-lg text-ink">{format.price(offer.priceXaf)}</span>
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
              <ShopWords field={offer.description} className="mt-1 whitespace-pre-line text-ink [overflow-wrap:anywhere]" />
            </div>
          ) : null}
          {offer.title ? (
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm">
              <span className="text-muted">{t("offers.titleRow")}</span>
              <span className="text-right">
                <i>{offer.title}</i>
              </span>
            </div>
          ) : null}
          {language ? (
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm">
              <span className="text-muted">{t("offers.language")}</span>
              <span className="text-right">{language}</span>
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
          <Button type="button" variant="ink" onClick={() => setMeaning(false)} className={ACTION}>
            {t("sheets.understood")}
          </Button>
        }
      >
        <p className="text-[15px] text-ink-2">{t(`conditionText.${offer.condition}`)}</p>
      </Overlay>
    </li>
  );
}
