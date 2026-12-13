"use client";

import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Skeleton } from "@binah/ui/components/skeleton";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { type CoverLookup, lookUpCover } from "@/lib/edition-covers";

/**
 * The edition's cover for the ISBN typed (story 15-01): asked once the ISBN is a valid one (as its
 * 13 digits: `isbn13`), at most once per ISBN; null while there is none to ask. UNKNOWN (the
 * source slow or busy) comes with `retry`, which asks again (review P3).
 */
export function useEditionCover(isbn13: string | null): (CoverLookup & { retry?: () => void }) | null {
  // The last answer, by its ISBN: a newer ISBN reads LOADING until its own answer comes.
  const [answer, setAnswer] = useState<{ isbn: string; lookup: CoverLookup } | null>(null);
  const known = isbn13 !== null && answer?.isbn === isbn13;
  useEffect(() => {
    if (!isbn13 || known) return;
    let current = true;
    void lookUpCover(isbn13).then((lookup) => {
      if (current) setAnswer({ isbn: isbn13, lookup });
    });
    return () => {
      current = false;
    };
  }, [isbn13, known]);
  if (!isbn13) return null;
  if (!known) return { status: "LOADING" };
  // Forgetting the answer asks again: the effect sees the ISBN unknown.
  return answer!.lookup.status === "UNKNOWN" ? { ...answer!.lookup, retry: () => setAnswer(null) } : answer!.lookup;
}

/**
 * « Couverture de l'édition » (story 15-01, board Vendeur-ajout: where the photos are proposed):
 * the cover found for the ISBN, with « Utiliser cette couverture », checked by default. Kept, it
 * counts as one of the 6 pictures and the copy may be published without a photo. While it is
 * asked, a placeholder of its size; no cover: nothing, the photos as before. Not known now
 * (UNKNOWN): a line and « Réessayer », the photos as before meanwhile.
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
        <Skeleton className="aspect-[2/3] w-20 rounded-check" />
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
  if (lookup?.status !== "FOUND" || !lookup.url) return null;
  return (
    <div data-slot="edition-cover" className="mt-4 flex items-center gap-4 rounded-tile bg-mist p-3.5">
      {/* The edition's cover, copied to our Cloudinary (story 15-01): a small preview, nothing for next/image to resize. */}
      {/* oxlint-disable-next-line nextjs/no-img-element */}
      <img src={lookup.url} alt={t("alt")} className="aspect-[2/3] w-20 rounded-check object-cover ring-1 ring-line-strong" />
      <div className="min-w-0">
        <p className="font-sans text-[15px] font-semibold text-ink">{t("title")}</p>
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
