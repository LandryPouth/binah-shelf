"use client";

import { SHOP_RULES, type ShopActivityType, type ShopSpeciality } from "@binah/shared";
import { FieldSet, FieldLegend } from "@binah/ui/components/field";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { TextField } from "@/components/auth/fields";
import { ContactWarning, useContactWarning } from "@/components/seller/contact-warning";
import { type ContactReason, SHOP_NAME_CONTACT_KINDS } from "@/lib/plain-text-guard";
import type { ApplicationField, FieldErrors, ShopProfile } from "@/lib/shops-client";

type CityOption = { value: string; label: string };

/** A chip of the board (`.chip`, `.chip.on`): outlined, ink when chosen. */
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";

/**
 * Step 2 « La boutique » (board Vendeur-inscription): the shop as readers will see it. The
 * fields are controlled by the stepper, which draws the live preview from them; an error sits
 * under its field, announced, until the field changes.
 */
export function ShopStep({
  id,
  values,
  errors,
  attempt,
  cities,
  onChange,
}: {
  id: string;
  values: ShopProfile;
  errors: FieldErrors;
  /** Each refused « Continuer » counts: its errors are announced again, even when unchanged. */
  attempt: number;
  cities: CityOption[];
  onChange: (patch: Partial<ShopProfile>) => void;
}) {
  const t = useTranslations("onboarding");
  const tStores = useTranslations("stores");
  const errorId = (name: ApplicationField) => `${id}-${name}-error`;
  // Story 14-02: the name, tagline, district and address become the storefront's: a contact detail is said
  // while typing (the name looks for phones and emails only; owner, 12/12/2026).
  const contact: Partial<Record<ApplicationField, ContactReason | null>> = {
    name: useContactWarning(values.name, false, SHOP_NAME_CONTACT_KINDS),
    tagline: useContactWarning(values.tagline),
    district: useContactWarning(values.district),
    address: useContactWarning(values.address),
  };
  const refusedContact = (name: ApplicationField) => {
    const error = errors[name];
    return error?.startsWith("contact:") ? (error.slice("contact:".length) as ContactReason) : null;
  };
  const fieldError = (name: ApplicationField) =>
    name in contact && (!errors[name] || refusedContact(name)) ? (
      <ContactWarning id={errorId(name)} reason={contact[name] ?? refusedContact(name)} />
    ) : errors[name] ? (
      <p key={attempt} id={errorId(name)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {t(`errors.${errors[name]}`)}
      </p>
    ) : null;
  const text = (name: "name" | "tagline" | "district" | "address", max: number, extra?: ReactNode) => (
    <TextField
      id={`${id}-${name}`}
      name={name}
      label={t(`fields.${name}`)}
      value={values[name]}
      onChange={(event) => onChange({ [name]: event.target.value })}
      maxLength={max}
      invalid={Boolean(errors[name] || contact[name])}
      describedBy={errorId(name)}
      autoComplete={name === "name" ? "organization" : name === "address" ? "street-address" : "off"}
    >
      {extra}
      {fieldError(name)}
    </TextField>
  );

  return (
    <div className="flex flex-col gap-5">
      {text("name", SHOP_RULES.nameMax)}
      {text(
        "tagline",
        SHOP_RULES.taglineMax,
        <span aria-live="polite" className="mt-1.5 block text-[12px] text-muted">
          {t("fields.taglineCount", { count: values.tagline.length, max: SHOP_RULES.taglineMax })}
        </span>,
      )}
        <FieldSet aria-describedby={errors.city ? errorId("city") : undefined} className="block min-w-0">
          <FieldLegend variant="label" id={`${id}-city-legend`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
            {t("fields.city")}
          </FieldLegend>
          <ToggleGroup
            type="single"
            value={values.city}
            // One city, never none once chosen (the group's « off » click keeps it).
            onValueChange={(city) => city && onChange({ city })}
            spacing={2}
            aria-labelledby={`${id}-city-legend`}
            aria-invalid={errors.city ? true : undefined}
            className="flex-wrap"
          >
            {cities.map((option) => (
              <ToggleGroupItem key={option.value} value={option.value} variant="outline" className={chipClass}>
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {fieldError("city")}
        </FieldSet>
        {text("district", SHOP_RULES.districtMax)}
      {text("address", SHOP_RULES.addressMax)}
      <FieldSet aria-describedby={errors.specialities ? errorId("specialities") : undefined} className="block">
        <FieldLegend variant="label" id={`${id}-specialities-legend`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("fields.specialities")}
        </FieldLegend>
        <ToggleGroup
          type="multiple"
          value={values.specialities}
          // Kept in the board's order, whatever the order of the taps.
          onValueChange={(chosen) => onChange({ specialities: SHOP_RULES.specialities.filter((s) => chosen.includes(s)) as ShopSpeciality[] })}
          spacing={2}
          aria-labelledby={`${id}-specialities-legend`}
          aria-invalid={errors.specialities ? true : undefined}
          className="flex-wrap"
        >
          {SHOP_RULES.specialities.map((speciality) => (
            <ToggleGroupItem key={speciality} value={speciality} variant="outline" className={chipClass}>
              {tStores(`specialities.${speciality}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {fieldError("specialities")}
      </FieldSet>
      <FieldSet aria-describedby={errors.activityType ? errorId("activityType") : undefined} className="block">
        <FieldLegend variant="label" id={`${id}-activity-legend`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("fields.activityType")}
        </FieldLegend>
        <ToggleGroup
          type="single"
          value={values.activityType ?? ""}
          onValueChange={(activityType) => activityType && onChange({ activityType: activityType as ShopActivityType })}
          aria-labelledby={`${id}-activity-legend`}
          aria-invalid={errors.activityType ? true : undefined}
          className="flex w-full flex-col items-stretch gap-2.5"
        >
          {SHOP_RULES.activityTypes.map((type) => (
            <ToggleGroupItem
              key={type}
              value={type}
              variant="outline"
              className={cn(
                "group/choice flex h-auto w-full items-start justify-start gap-3.5 rounded-tile border-line bg-surface p-4.5 text-left font-normal whitespace-normal text-ink",
                "data-[state=on]:border-ink data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:ring-1 data-[state=on]:ring-ink data-[state=on]:hover:bg-surface",
              )}
            >
              <span
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 rounded-full ring-[1.5px] ring-muted ring-inset group-data-[state=on]/choice:ring-[6px] group-data-[state=on]/choice:ring-ink"
              />
              <span className="min-w-0">
                <b className="block text-[15px] font-semibold">{t(`activityTypes.${type}.title`)}</b>
                <span className="block text-[13.5px] text-muted">{t(`activityTypes.${type}.hint`)}</span>
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {fieldError("activityType")}
      </FieldSet>
    </div>
  );
}
