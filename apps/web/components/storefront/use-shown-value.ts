"use client";

import type { StoreChangeField } from "@binah/shared";
import { useTranslations } from "next-intl";

/** A field's value in a change request: a text, the specialities, or nothing. */
export type ChangeValue = string | readonly string[] | null | undefined;

/**
 * A storefront field's value as a person reads it (story 03-07): the French names of a city, a
 * kind of shop and the specialities; `empty` for nothing. One reading for the seller's request
 * and the admin's « ancien → nouveau ».
 */
export function useShownValue(cityNames: Record<string, string>, empty: string) {
  const stores = useTranslations("stores");
  return (field: StoreChangeField, value: ChangeValue): string => {
    if (value === null || value === undefined || value.length === 0) return empty;
    if (typeof value !== "string") return value.map((s) => stores(`specialities.${s as "JEUNESSE"}`)).join(" · ");
    if (field === "city") return cityNames[value] ?? value;
    if (field === "activityType") return stores(`activityTypes.${value as "MARKET_STAND"}`);
    return value;
  };
}
