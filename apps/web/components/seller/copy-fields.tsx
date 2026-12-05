"use client";

import type { BookCondition } from "@binah/openapi-client";
import { LISTING_RULES } from "@binah/shared";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { TextField } from "@/components/auth/fields";
import { type CopyErrors, type CopyField, type CopyValues, clampQuantity } from "@/lib/seller-listings";
import { PriceHint } from "./price-hint";

/** A chip of the board (`.chip`, `.chip.on`): outlined, ink when chosen. */
export const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";

/** The − and + of `.qty`. */
const stepClass = cn(
  "inline-flex size-12 items-center justify-center rounded-full text-lg font-medium text-ink transition-colors hover:bg-mist disabled:text-line-strong disabled:hover:bg-transparent",
  focusRing,
);

/**
 * Section 02 « Votre exemplaire » (boards Vendeur-ajout, Vendeur-ajout-mobile): the condition
 * (five chips), « Défauts à signaler » (required for « Acceptable », said before sending), the
 * price in whole francs with the other shops' range under it (`PriceHint`, story 04-06), the
 * opening quantity (− 1 +, 1 to 99) and « Votre référence ». In the edit view (`quantityLocked`,
 * story 04-06) the quantity is only read: epic 05 corrects stock.
 */
export function CopyFields({
  id,
  values,
  errors,
  attempt,
  onChange,
  editionId = null,
  quantityLocked = false,
}: {
  id: string;
  values: CopyValues;
  errors: CopyErrors;
  attempt: number;
  onChange: (patch: Partial<CopyValues>) => void;
  /** The edition chosen, for the price hint. */
  editionId?: string | null;
  quantityLocked?: boolean;
}) {
  const t = useTranslations("listingForm.copy");
  const tForm = useTranslations("listingForm");
  const tBook = useTranslations("book");
  const tEditor = useTranslations("myBooks.editor");
  const errorId = (field: CopyField) => `${id}-${field}-error`;
  // The price hint, once shown, describes the price input too (review P3-8).
  const [hintShown, setHintShown] = useState(false);
  const hintId = `${id}-price-hint`;
  const priceDescribedBy = [errors.price ? errorId("price") : null, hintShown ? hintId : null].filter(Boolean).join(" ") || undefined;
  const errorLine = (field: CopyField) =>
    errors[field] ? (
      <p key={attempt} id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {tForm(`errors.${errors[field]}`)}
      </p>
    ) : null;
  const defectsRequired = values.condition === LISTING_RULES.defectsRequiredFor;

  return (
    <div className="mt-4 flex flex-col gap-5">
      <fieldset aria-describedby={errors.condition ? errorId("condition") : undefined} className="min-w-0">
        <legend id={`${id}-condition-legend`} className="mb-2 text-[13px] text-ink-2">
          {t("condition")}
        </legend>
        <ToggleGroup
          type="single"
          value={values.condition ?? ""}
          // One condition, never none once chosen.
          onValueChange={(condition) => condition && onChange({ condition: condition as BookCondition })}
          spacing={2}
          aria-labelledby={`${id}-condition-legend`}
          aria-invalid={errors.condition ? true : undefined}
          className="flex-wrap"
        >
          {LISTING_RULES.conditions.map((condition) => (
            <ToggleGroupItem key={condition} value={condition} variant="outline" className={chipClass}>
              {tBook(`conditions.${condition}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {errorLine("condition")}
      </fieldset>

      <TextField
        id={`${id}-description`}
        label={defectsRequired ? t("defectsRequired") : t("defects")}
        placeholder={t("defectsPlaceholder")}
        value={values.description}
        onChange={(event) => onChange({ description: event.target.value })}
        maxLength={LISTING_RULES.descriptionMax * 2}
        aria-required={defectsRequired || undefined}
        invalid={Boolean(errors.description)}
        describedBy={errorId("description")}
        autoComplete="off"
      >
        {defectsRequired && !errors.description ? (
          <p data-slot="defects-rule" className="mt-1.5 text-[12.5px] text-muted">
            {t("defectsRule")}
          </p>
        ) : null}
        {errorLine("description")}
      </TextField>

      <div className="grid gap-5 wide:grid-cols-3 wide:gap-3.5">
        <TextField
          id={`${id}-price`}
          label={t("price")}
          labelAside={<span className="text-[12px] text-muted">{t("priceUnit")}</span>}
          inputMode="numeric"
          placeholder="2 500"
          value={values.price}
          onChange={(event) => onChange({ price: event.target.value })}
          invalid={Boolean(errors.price)}
          aria-describedby={priceDescribedBy}
          autoComplete="off"
          className="font-mono"
        >
          {errorLine("price")}
          <PriceHint id={hintId} editionId={editionId} condition={values.condition} onShown={setHintShown} />
        </TextField>
        {quantityLocked ? (
          <div className="min-w-0">
            <p className="mb-2 text-[13px] text-ink-2">{tEditor("quantity")}</p>
            <p data-slot="quantity" className="flex h-12 items-center font-mono text-[15px] text-ink">
              {values.quantity}
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted">{tEditor("quantityLater")}</p>
          </div>
        ) : (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[13px] text-ink-2">{t("quantity")}</legend>
          <span className="inline-flex h-12 items-center rounded-full ring-1 ring-line-strong ring-inset">
            <button
              type="button"
              className={stepClass}
              aria-label={t("less")}
              disabled={values.quantity <= LISTING_RULES.quantityMin}
              onClick={() => onChange({ quantity: clampQuantity(values.quantity - 1) })}
            >
              −
            </button>
            <output aria-live="polite" className="min-w-8 text-center font-mono text-[15px] text-ink">
              {values.quantity}
            </output>
            <button
              type="button"
              className={stepClass}
              aria-label={t("more")}
              disabled={values.quantity >= LISTING_RULES.quantityMax}
              onClick={() => onChange({ quantity: clampQuantity(values.quantity + 1) })}
            >
              +
            </button>
          </span>
        </fieldset>
        )}
        <TextField
          id={`${id}-ref`}
          label={t("ref")}
          value={values.sellerRef}
          onChange={(event) => onChange({ sellerRef: event.target.value })}
          maxLength={LISTING_RULES.sellerRefMax * 2}
          invalid={Boolean(errors.sellerRef)}
          describedBy={errorId("sellerRef")}
          autoComplete="off"
          className="font-mono"
        >
          <p className="mt-1.5 text-[12.5px] text-muted">{t("refHint")}</p>
          {errorLine("sellerRef")}
        </TextField>
      </div>
    </div>
  );
}
