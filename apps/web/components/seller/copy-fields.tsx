"use client";

import type { BookCondition } from "@binah/openapi-client";
import { LISTING_RULES, charLength, tidyListingText } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { FieldSet, FieldLegend } from "@binah/ui/components/field";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import type { ContactReason } from "@/lib/plain-text-guard";
import { type ContactError, type CopyError, type CopyErrors, type CopyField, type CopyValues, clampQuantity } from "@/lib/seller-listings";
import { ContactWarning, useContactText, useContactWarning } from "./contact-warning";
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
 * Section 02 « Votre exemplaire » (boards Vendeur-ajout, Vendeur-ajout-mobile; order of story
 * 04-07): the price in whole francs with the other shops' range under it (`PriceHint`, story
 * 04-06, for the work of the suggestion tapped), the opening quantity (− 1 +, 1 to 999), the
 * condition (five chips), « Votre description (facultatif) » for every condition with its count,
 * and « Votre référence ». In the edit view (`quantityLocked`, story 04-06) the quantity is only
 * read: epic 05 corrects stock.
 */
export function CopyFields({
  id,
  values,
  errors,
  attempt,
  onChange,
  editionId = null,
  quantityLocked = false,
  errorTexts = {},
}: {
  id: string;
  values: CopyValues;
  errors: CopyErrors;
  attempt: number;
  onChange: (patch: Partial<CopyValues>) => void;
  /** The suggestion tapped (or the copy's edition), for the price hint. */
  editionId?: string | null;
  quantityLocked?: boolean;
  /** A server refusal's own sentence for a field (its rule and bounds, story 12-02): said instead of the form's. */
  errorTexts?: Partial<Record<CopyField, string>>;
}) {
  const t = useTranslations("listingForm.copy");
  const tForm = useTranslations("listingForm");
  const tBook = useTranslations("book");
  const tEditor = useTranslations("myBooks.editor");
  const contactText = useContactText();
  // Story 14-02: a phone, link, email or HTML in the description, said while typing; the API decides.
  const contact = useContactWarning(values.description);
  const errorId = (field: CopyField) => `${id}-${field}-error`;
  // The price hint, once shown, describes the price input too (review P3-8).
  const [hintShown, setHintShown] = useState(false);
  const hintId = `${id}-price-hint`;
  const priceDescribedBy = [errors.price ? errorId("price") : null, hintShown ? hintId : null].filter(Boolean).join(" ") || undefined;
  const errorText = (error: CopyError | undefined) =>
    error?.startsWith("contact:") ? contactText(error.slice("contact:".length) as ContactReason) : tForm(`errors.${error as Exclude<CopyError, ContactError>}`);
  const errorLine = (field: CopyField) =>
    errors[field] ? (
      <p key={attempt} id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {errors[field]?.startsWith("contact:") ? errorText(errors[field]) : (errorTexts[field] ?? errorText(errors[field]))}
      </p>
    ) : null;
  const descriptionHint = `${id}-description-hint`;
  const contactId = `${id}-description-contact`;

  return (
    <div className="mt-4 flex flex-col gap-5">
      <div className="grid gap-5 wide:grid-cols-3 wide:gap-3.5">
        <TextField
          id={`${id}-price`}
          label={t("price")}
          labelAside={<span className="text-[12px] text-muted">{t("priceUnit")}</span>}
          inputMode="numeric"
          maxLength={32}
          placeholder="2 500"
          value={values.price}
          onChange={(event) => onChange({ price: event.target.value })}
          aria-required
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
          <FieldSet className="block min-w-0">
            <FieldLegend variant="label" className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">{t("quantity")}</FieldLegend>
            <span className="inline-flex h-12 items-center rounded-full ring-1 ring-line-strong ring-inset">
              <Button
                variant="bare"
                type="button"
                className={stepClass}
                aria-label={t("less")}
                disabled={values.quantity <= LISTING_RULES.quantityMin}
                onClick={() => onChange({ quantity: clampQuantity(values.quantity - 1) })}
              >
                −
              </Button>
              <output aria-live="polite" className="min-w-8 text-center font-mono text-[15px] text-ink">
                {values.quantity}
              </output>
              <Button
                variant="bare"
                type="button"
                className={stepClass}
                aria-label={t("more")}
                disabled={values.quantity >= LISTING_RULES.quantityMax}
                onClick={() => onChange({ quantity: clampQuantity(values.quantity + 1) })}
              >
                +
              </Button>
            </span>
          </FieldSet>
        )}
      </div>

      <FieldSet aria-describedby={errors.condition ? errorId("condition") : undefined} className="block min-w-0">
        <FieldLegend variant="label" id={`${id}-condition-legend`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("condition")}
        </FieldLegend>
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
      </FieldSet>

      <div>
        <Label htmlFor={`${id}-description`} className="mb-2 text-[13px] text-ink-2">
          {t("description")}
        </Label>
        <Textarea
          id={`${id}-description`}
          rows={3}
          placeholder={t("descriptionPlaceholder")}
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
          maxLength={LISTING_RULES.descriptionMax * 2}
          aria-invalid={errors.description || contact ? true : undefined}
          aria-describedby={[errors.description ? errorId("description") : contact ? contactId : null, descriptionHint].filter(Boolean).join(" ")}
          className={cn(fieldClass, "h-auto min-h-24 resize-y py-3 leading-[1.45]")}
        />
        <p id={descriptionHint} className="mt-1.5 text-[12px] text-muted">
          {t("descriptionHint", { count: charLength(tidyListingText(values.description)), max: LISTING_RULES.descriptionMax })}
        </p>
        {errors.description ? errorLine("description") : <ContactWarning id={contactId} reason={contact} />}
      </div>

      <div className="wide:max-w-[320px]">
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
