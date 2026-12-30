"use client";

import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Skeleton } from "@binah/ui/components/skeleton";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { type CoverLookup, coverImageOf, coverState, lookUpCover, retryCover } from "@/lib/edition-covers";

/** Story 15-08: how often a PENDING cover is asked again, with the photos step open or not, and for how long. */
export const COVER_POLL_MS = { open: 4_000, closed: 15_000, for: 3 * 60_000 } as const;

/**
 * The edition's cover for the ISBN typed (story 15-01): asked once the ISBN is a valid one (as its
 * 13 digits: `isbn13`), at most once per ISBN; null while there is none to ask. UNKNOWN (the
 * source failed, or busy) comes with `retry`, which asks again (review P3): it shows the wait only
 * if the state then says PENDING; when that second call fails it stays UNKNOWN, even though the
 * fetch may be queued. PENDING (story 15-08:
 * fetched in the background) is asked again every 4 s while the photos step is open (`open`),
 * every 15 s otherwise, never queuing anything; after 3 minutes it is asked one last time (a timer
 * fired late, the phone locked, asks too), and still PENDING: LATER and no more asking.
 */
export function useEditionCover(isbn13: string | null, open = false): (CoverLookup & { retry?: () => void }) | null {
  // The last answer, by its ISBN: a newer ISBN reads LOADING until its own answer comes.
  const [answer, setAnswer] = useState<{ isbn: string; lookup: CoverLookup; since: number } | null>(null);
  /** The ISBN « Réessayer » was tapped for, until its answer comes. */
  const retried = useRef<string | null>(null);
  const known = isbn13 !== null && answer?.isbn === isbn13;
  useEffect(() => {
    if (!isbn13 || known) return;
    let current = true;
    void (retried.current === isbn13 ? retryCover : lookUpCover)(isbn13).then((lookup) => {
      if (!current) return;
      retried.current = null;
      setAnswer({ isbn: isbn13, lookup, since: Date.now() });
    });
    return () => {
      current = false;
    };
  }, [isbn13, known]);
  const pending = known && answer!.lookup.status === "PENDING";
  const since = answer?.since ?? 0;
  useEffect(() => {
    if (!isbn13 || !pending) return;
    let current = true;
    const left = since + COVER_POLL_MS.for - Date.now();
    const timer = setTimeout(
      () => {
        // The 3 minutes over when the timer fires: this turn is the last.
        const last = Date.now() >= since + COVER_POLL_MS.for;
        void coverState(isbn13).then((lookup) => {
          if (!current) return;
          // Still PENDING, or not asked this turn (a network blip): a new object all the same, so
          // this effect runs again for the next turn.
          const next: CoverLookup = lookup ?? { status: "PENDING", url: null, previewUrl: null };
          setAnswer({ isbn: isbn13, lookup: last && next.status === "PENDING" ? { status: "LATER" } : next, since });
        });
      },
      Math.max(0, Math.min(left, open ? COVER_POLL_MS.open : COVER_POLL_MS.closed)),
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [isbn13, pending, since, open, answer]);
  if (!isbn13) return null;
  if (!known) return { status: "LOADING" };
  // Forgetting the answer asks again: the effect sees the ISBN unknown.
  const retry = () => {
    retried.current = isbn13;
    setAnswer(null);
  };
  return answer!.lookup.status === "UNKNOWN" ? { ...answer!.lookup, retry } : answer!.lookup;
}

/**
 * Whether « Publier » unticks the box « Utiliser cette couverture » the seller never saw (story 15-08
 * review round 1 P1): no ISBN to ask, or no cover (NONE). Not known now (UNKNOWN: a 429, a 5xx,
 * offline) unticks only a new copy: a change of a copy already published keeps its cover, since a
 * passing failure is no answer (review round 2 P2) and the server counts a kept cover toward the 6
 * whatever its state. Still asked (LOADING): the seller's choice stays.
 */
export function coverBoxHidden(lookup: CoverLookup | null, { change = false }: { change?: boolean } = {}): boolean {
  return lookup === null || lookup.status === "NONE" || (lookup.status === "UNKNOWN" && !change);
}

/** Whether the cover is kept as one of the pictures by the box (story 15-08): FOUND, or on its way (PENDING, LATER). */
export function coverMayCount(lookup: CoverLookup | null): boolean {
  return lookup?.status === "FOUND" || lookup?.status === "PENDING" || lookup?.status === "LATER";
}

/**
 * « Couverture de l'édition » (story 15-01, board Vendeur-ajout: where the photos are proposed):
 * the cover found for the ISBN, with « Utiliser cette couverture », checked by default. Kept, it
 * counts as one of the 6 pictures and the copy may be published without a photo. While it is
 * asked, a placeholder of its size; no cover: nothing, the photos as before. Not known now
 * (UNKNOWN): a line and « Réessayer », the photos as before meanwhile. Story 15-08: while it is
 * fetched in the background (PENDING), the box with a `Skeleton` in its place, « Vous pouvez
 * continuer », and the box already there (kept, it counts toward the 6, not toward the 1); after 3
 * minutes (LATER), « ajoutez une photo pour publier maintenant ».
 */
export function EditionCover({
  id,
  lookup,
  use,
  onUse,
}: {
  id: string;
  lookup: (CoverLookup & { retry?: () => void }) | null;
  use: boolean;
  onUse: (use: boolean) => void;
}) {
  const t = useTranslations("listingPhotos.cover");
  if (lookup?.status === "LOADING")
    return (
      <div data-slot="edition-cover" aria-busy="true" className="mt-4 flex items-center gap-4 rounded-tile bg-mist p-3.5">
        <Skeleton className="aspect-[2/3] w-20 rounded-check bg-line" />
        <p className="text-[14px] text-muted">{t("looking")}</p>
      </div>
    );
  if (lookup?.status === "UNKNOWN" && lookup.retry)
    return (
      <div data-slot="edition-cover" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        <p>{t("unknown")}</p>
        <Button type="button" variant="link" className="h-auto px-0 py-1 text-[13px]" onClick={lookup.retry}>
          {t("retry")}
        </Button>
      </div>
    );
  const waiting = lookup?.status === "PENDING" || lookup?.status === "LATER";
  const image = lookup && lookup.status !== "LATER" ? coverImageOf(lookup) : null;
  if (!waiting && !image) return null;
  return (
    <div data-slot="edition-cover" className="mt-4 flex items-center gap-4 rounded-tile bg-mist p-3.5">
      {image ? (
        // The edition's cover, from our Cloudinary or our own API (story 15-01, 15-08): a small preview, nothing for next/image to resize.
        // oxlint-disable-next-line nextjs/no-img-element
        <img src={image} alt={t("alt")} className="aspect-[2/3] w-20 rounded-check object-cover ring-1 ring-line-strong" />
      ) : (
        <Skeleton aria-hidden="true" className="aspect-[2/3] w-20 shrink-0 rounded-check bg-line" />
      )}
      <div className="min-w-0">
        <p className="font-sans text-[15px] font-semibold text-ink">{t("title")}</p>
        {/* Story 15-08: said while the cover is fetched; a screen reader hears it change when it arrives. */}
        <p aria-live="polite" className="mt-1 text-[13px] text-ink-2">
          {lookup?.status === "PENDING" ? t("pending") : lookup?.status === "LATER" ? t("later") : null}
        </p>
        <div className="mt-2.5 flex items-center gap-2.5">
          <Checkbox id={`${id}-use-cover`} checked={use} onCheckedChange={(checked) => onUse(checked === true)} />
          <Label htmlFor={`${id}-use-cover`} className="text-[14.5px] text-ink">
            {t("use")}
          </Label>
        </div>
        <p className="mt-1.5 text-[13px] text-muted">{t("counts")}</p>
      </div>
    </div>
  );
}
