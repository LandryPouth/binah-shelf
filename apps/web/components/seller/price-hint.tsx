"use client";

import type { BookCondition } from "@binah/openapi-client";
import { xafDigits } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { getPriceRange } from "@/lib/my-books";

/**
 * « Autres « bon état » : 2 000 – 3 500 F » under the price (story 04-06, board Vendeur-ajout;
 * decided by the human on 02/12/2026): what three or more other approved shops ask for the same
 * edition in the same condition. Nothing at all below three shops, without an edition or a
 * condition, or when the question fails: the hint is a help, never a step.
 */
export function PriceHint({ editionId, condition }: { editionId: string | null; condition: BookCondition | null }) {
  const t = useTranslations("listingForm.copy");
  const tBook = useTranslations("book");
  const [range, setRange] = useState<{ key: string; minXaf: number; maxXaf: number } | null>(null);
  const key = editionId && condition ? `${editionId}:${condition}` : null;

  useEffect(() => {
    if (!editionId || !condition) return;
    const controller = new AbortController();
    getPriceRange(editionId, condition, controller.signal)
      .then((found) => setRange(found ? { key: `${editionId}:${condition}`, ...found } : null))
      .catch(() => undefined);
    return () => controller.abort();
  }, [editionId, condition]);

  // A range answered for another edition or condition is not said.
  if (!range || range.key !== key || !condition) return null;
  return (
    <p data-slot="price-hint" className="mt-1.5 text-[12.5px] text-muted">
      {t("priceHint", { condition: tBook(`conditions.${condition}`).toLocaleLowerCase("fr"), min: xafDigits(range.minXaf), max: xafDigits(range.maxXaf) })}
    </p>
  );
}
