"use client";

import { useTranslations } from "next-intl";
import { Storefront } from "@/components/stores/storefront";
import { tidy, type ShopProfile } from "@/lib/shops-client";

/**
 * « Aperçu en direct » (board Vendeur-inscription): the shop as readers will meet it, drawn
 * from the fields at each keystroke — its storefront, initial, name, place, sentence and what
 * it sells — and that it is not visible yet. Beside the form on a wide screen, in a drawer on
 * a phone (the stepper decides).
 */
export function ShopPreview({ values, cityName }: { values: ShopProfile; cityName: (city: string) => string }) {
  const t = useTranslations("onboarding.preview");
  const tStores = useTranslations("stores");
  const name = tidy(values.name) || t("placeholder");
  const district = tidy(values.district);
  const city = values.city ? cityName(values.city) : "";
  const place = district && city ? tStores("place", { district, city }) : district || city;
  const tagline = tidy(values.tagline);
  return (
    <div data-slot="shop-preview">
      {/* The name seeds the drawing, as the slug does once the shop is public. */}
      <Storefront slug={tidy(values.name).toLowerCase() || "binah"} />
      <div className="px-5.5 pt-5 pb-6">
        <p className="font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">{t("label")}</p>
        <div className="mt-3 flex items-center gap-3">
          <span aria-hidden="true" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-sky text-[17px] font-semibold text-ink">
            {Array.from(name)[0]?.toLocaleUpperCase("fr")}
          </span>
          <span className="min-w-0">
            <b className="block font-serif text-[26px] leading-tight font-normal break-words text-ink">{name}</b>
            {place ? <span className="block text-[12.5px] text-muted">{place}</span> : null}
          </span>
        </div>
        {tagline ? <p className="mt-3 text-[14px] break-words text-ink-2">{tagline}</p> : null}
        {values.specialities.length ? (
          <p className="mt-3 text-[12.5px] text-muted">{values.specialities.map((speciality) => tStores(`specialities.${speciality}`)).join(" · ")}</p>
        ) : null}
        <p className="mt-4 inline-flex h-6.5 items-center gap-1.5 rounded-full bg-mist px-2.5 text-[12px] font-semibold text-ink-2 before:size-1.75 before:rounded-full before:bg-current">
          {t("notVisible")}
        </p>
      </div>
    </div>
  );
}
