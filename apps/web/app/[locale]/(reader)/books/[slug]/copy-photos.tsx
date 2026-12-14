"use client";

import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { FieldSet } from "@binah/ui/components/field";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A copy's photos on a stand (story 04-03; on the book page, an offer's « L'exemplaire » on a
 * computer, story 04-09): one shown large, with « 1/3 » and, on a computer, the row of its
 * photos in order (« Photos de l'exemplaire ») to show another: plain buttons in a labelled
 * fieldset, the shown one `aria-pressed` (a tablist would promise arrow keys and a tab panel).
 * Without photo, the generated cover. `children`: what sits on the stand. Story 15-02: the photos
 * come main photo first; one photo is shown alone (no count, no row); the row of 2 to 6 scrolls
 * sideways (`ScrollArea`) and never reserves room for photos that do not exist. `coverAlt`: the last
 * picture is the edition's cover its seller kept (story 15-01), named so rather than as a photo.
 */
export function CopyStand({
  title,
  author,
  photos,
  alt,
  coverAlt,
  alts,
  initial = 0,
  children,
}: {
  title: string;
  author: string;
  photos: string[];
  alt: string;
  coverAlt?: string;
  /** Each picture's name when they differ (story 11-05: the kept cover, then the table of contents, last). */
  alts?: string[];
  /** The photo shown first (a thumbnail tapped on an offer's row). */
  initial?: number;
  children?: ReactNode;
}) {
  const t = useTranslations("book.copyPhotos");
  const [shown, setShown] = useState(initial);
  const shownIndex = Math.min(shown, photos.length - 1);
  const current = photos[shownIndex];
  const currentAlt = alts?.[shownIndex] ?? (coverAlt && shownIndex === photos.length - 1 ? coverAlt : alt);
  return (
    <>
      <div
        data-slot="book-stand"
        className="relative flex aspect-[5/4] items-center justify-center overflow-hidden rounded-tile bg-mist desktop:aspect-[3/4] desktop:rounded-sheet"
      >
        {children}
        <BookCover title={title} author={author} photo={current ? { src: current, alt: currentAlt } : undefined} className="w-[40%] desktop:w-[58%]" />
        {photos.length > 1 ? (
          <span data-slot="photo-count" className="absolute right-4 bottom-4 rounded-full px-2.5 py-0.5 text-xs text-paper glass-dark">
            {t("count", { n: shown + 1, total: photos.length })}
          </span>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <ScrollArea orientation="horizontal" data-part="copy-thumbnails" className="mt-3.5 hidden desktop:block">
          <FieldSet aria-label={t("label")} className="m-0 flex min-w-0 flex-row gap-2.5 border-0 p-0 pb-2.5">
            {photos.map((photo, index) => (
              <Button
                variant="bare"
                key={photo}
                type="button"
                aria-pressed={index === shown}
                aria-label={t("show", { n: index + 1, total: photos.length })}
                onClick={() => setShown(index)}
                className={cn("w-[76px] shrink-0 overflow-hidden rounded-tile", index === shown && "ring-2 ring-ink", focusRing)}
              >
                {/* Cloudinary already delivers it optimised (f_auto,q_auto), as BookCover's photo. */}
                {/* oxlint-disable-next-line nextjs/no-img-element */}
                <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[3/4] w-full bg-mist object-cover" />
              </Button>
            ))}
          </FieldSet>
        </ScrollArea>
      ) : null}
    </>
  );
}

/**
 * « L'exemplaire » on a phone (its drawer): the main photo large (story 15-02: the API sends it
 * first), then the others as thumbnails that scroll sideways (swipe); one photo alone, no strip.
 * A tapped thumbnail takes the large place (review round 1, P3); the strip keeps the others in order.
 * `coverAlt`: the last picture is the edition's cover its seller kept (story 15-01); `alts`: each
 * picture's name when they differ (story 11-05).
 */
export function CopyPhotoList({ photos, alt, coverAlt, alts }: { photos: string[]; alt: string; coverAlt?: string; alts?: string[] }) {
  const t = useTranslations("book.copyPhotos");
  const [shown, setShown] = useState(0);
  const large = useRef<HTMLImageElement>(null);
  const moveFocus = useRef(false);
  // The tapped thumbnail leaves the strip: focus goes to the large photo it became (review round 2,
  // P3), never to the page body, so a screen reader stays in place.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    large.current?.focus();
  }, [shown]);
  if (photos.length === 0) return null;
  const current = Math.min(shown, photos.length - 1);
  const altOf = (index: number) => alts?.[index] ?? (coverAlt && index === photos.length - 1 ? coverAlt : alt);
  const label = (index: number) => (photos.length > 1 ? `${altOf(index)} (${t("count", { n: index + 1, total: photos.length })})` : altOf(index));
  const others = photos.flatMap((photo, index) => (index === current ? [] : [{ photo, index }]));
  return (
    <div className="mb-4" data-slot="copy-photo-list">
      {/* Cloudinary already delivers it optimised (f_auto,q_auto), as BookCover's photo. */}
      {/* oxlint-disable-next-line nextjs/no-img-element */}
      <img
        ref={large}
        tabIndex={-1}
        src={photos[current]}
        alt={label(current)}
        data-slot="copy-photo-main"
        referrerPolicy="no-referrer"
        className="aspect-[3/4] w-full max-w-[320px] rounded-tile bg-mist object-cover"
      />
      {others.length ? (
        <ScrollArea orientation="horizontal" data-part="copy-thumbnails" className="mt-2.5">
          <ol aria-label={t("label")} className="flex gap-2.5 pb-2.5">
            {others.map(({ photo, index }) => (
              <li key={photo} className="w-[76px] shrink-0">
                <Button
                  variant="bare"
                  type="button"
                  aria-label={t("show", { n: index + 1, total: photos.length })}
                  onClick={() => {
                    moveFocus.current = true;
                    setShown(index);
                  }}
                  className={cn("block w-full overflow-hidden rounded-tile", focusRing)}
                >
                  {/* oxlint-disable-next-line nextjs/no-img-element */}
                  <img src={photo} alt={label(index)} loading="lazy" referrerPolicy="no-referrer" className="aspect-[3/4] w-full bg-mist object-cover" />
                </Button>
              </li>
            ))}
          </ol>
        </ScrollArea>
      ) : null}
    </div>
  );
}
