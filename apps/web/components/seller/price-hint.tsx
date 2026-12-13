"use client";

import type { BookCondition } from "@binah/openapi-client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { getPriceRange } from "@/lib/my-books";
import { useFormat } from "@/lib/format";

/**
 * « Autres « bon état » : 2 000 – 3 500 F » under the price (story 04-06, board Vendeur-ajout;
 * decided by the human on 02/12/2026): what three or more other approved shops ask for the same
 * work in the same condition, every edition counted (story 04-07), asked through one of its
 * editions (the suggestion tapped, or the copy's). Nothing at all below three shops, without an
 * edition or a condition, or when the question fails: the hint is a help, never a step. `id`: the price input
 * names it in its `aria-describedby` while it is shown (`onShown`, review P3-8).
 */
export function PriceHint({
  id,
  editionId,
  condition,
  onShown,
}: {
  id?: string;
  editionId: string | null;
  condition: BookCondition | null;
  onShown?: (shown: boolean) => void;
}) {
  const format = useFormat();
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
  const shown = Boolean(range && range.key === key && condition);
  useEffect(() => onShown?.(shown), [onShown, shown]);
  if (!range || !shown || !condition) return null;
  return (
    <p id={id} data-slot="price-hint" className="mt-1.5 text-[12.5px] text-muted">
      {t("priceHint", { condition: tBook(`conditions.${condition}`).toLocaleLowerCase("fr"), min: format.priceDigits(range.minXaf), max: format.priceDigits(range.maxXaf) })}
    </p>
  );
}
