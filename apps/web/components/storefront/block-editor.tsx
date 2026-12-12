"use client";

import { SHOP_RULES, STORE_CHANGE_RULES, type ShopActivityType, type ShopSpeciality, type StoreChangeField } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { FieldSet, FieldLegend } from "@binah/ui/components/field";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useIsDesktop } from "@binah/ui/hooks/use-is-desktop";
import { useTranslations } from "next-intl";
import { type ReactNode, type Ref, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { TextField } from "@/components/auth/fields";
import { ContactWarning, useContactWarning } from "@/components/seller/contact-warning";
import { SHOP_NAME_CONTACT_KINDS } from "@/lib/plain-text-guard";
import { checkValues, type StorefrontError, type StorefrontValues } from "@/lib/seller-store";

/** What one tap on the storefront edits: one field, or the place with the kind of shop. */
export type Block = "name" | "tagline" | "place" | "about" | "specialities" | "address" | "hours";

export const BLOCK_FIELDS: Record<Block, StoreChangeField[]> = {
  name: ["name"],
  tagline: ["tagline"],
  place: ["city", "district", "activityType"],
  about: ["about"],
  specialities: ["specialities"],
  address: ["address"],
  hours: ["hours"],
};

/** A chip of the board (`.chip`, `.chip.on`): outlined, ink when chosen. */
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
const STOREFRONT_ERRORS: readonly string[] = ["aboutLong", "aboutHidden", "hoursLong", "hoursHidden"];

/**
 * An element of the storefront the seller may change (board Vendeur-vitrine: the dashed
 * outline `.edit`, and the glass pill `.pen` laid on it, top right). « Modifier » opens its
 * editor: in place on a desktop, in the shared Overlay (a bottom drawer) on a phone.
 */
export function Editable({
  editLabel,
  changed,
  onOpen,
  children,
  className,
}: {
  editLabel: string;
  changed: boolean;
  onOpen: () => void;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations("storefront.edit");
  return (
    <div
      data-editable
      className={`group/edit relative rounded-check outline-[1.5px] outline-offset-[6px] outline-accent/55 outline-dashed ${className ?? ""}`}
    >
      {children}
      {changed ? <p className="mt-2 text-[12.5px] font-medium text-accent-strong">{t("changed")}</p> : null}
      <Button
        type="button"
        variant="outline"
        className="glass absolute -top-[30px] right-2 z-[3] h-[30px] gap-1.5 rounded-full border-0 px-2.5 text-[12px] font-semibold text-ink"
        aria-label={editLabel}
        onClick={onOpen}
      >
        ✎ {t("modify")}
      </Button>
    </div>
  );
}

/** What the storefront may ask of an open editor: apply its draft as « Appliquer » would. */
export type BlockEditorHandle = { apply: () => boolean };

/**
 * The fields of `block`, edited on a copy; « Appliquer » checks them and hands them back. The copy
 * is reported as it is typed (`onDraft`), so leaving with unapplied text is guarded too.
 */
export function BlockEditor({
  block,
  values,
  cityNames,
  onApply,
  onClose,
  onDraft,
  handle,
}: {
  block: Block;
  values: StorefrontValues;
  cityNames: Record<string, string>;
  onApply: (next: StorefrontValues) => void;
  onClose: () => void;
  onDraft?: (draft: StorefrontValues) => void;
  handle?: Ref<BlockEditorHandle>;
}) {
  const t = useTranslations("storefront");
  const desktop = useIsDesktop();
  const heading = block === "place" ? t("edit.placeTitle") : t(`fields.${block}`);
  const [draft, setDraft] = useState(values);
  const [errors, setErrors] = useState<Partial<Record<StoreChangeField, StorefrontError>>>({});
  const id = useId();
  const first = useRef<HTMLDivElement>(null);

  // In place: focus the first field when it opens.
  useEffect(() => {
    if (desktop) first.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
  }, [desktop]);

  function apply(): boolean {
    const found = checkValues(draft);
    const own = Object.fromEntries(BLOCK_FIELDS[block].flatMap((field) => (found[field] ? [[field, found[field]]] : [])));
    setErrors(own);
    if (Object.keys(own).length) return false;
    onApply(draft);
    return true;
  }
  useImperativeHandle(handle, () => ({ apply }));
  useEffect(() => onDraft?.(draft), [draft, onDraft]);

  const fields = (
    <div ref={first} className="flex flex-col gap-5">
      <Fields block={block} id={id} draft={draft} errors={errors} cityNames={cityNames} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
    </div>
  );
  const actions = (
    <>
      <Button type="button" variant="outline" className="h-11 px-4 text-[14px]" onClick={onClose}>
        {t("edit.cancel")}
      </Button>
      <Button type="button" variant="ink" className="h-11 px-4 text-[14px]" onClick={apply}>
        {t("edit.apply")}
      </Button>
    </>
  );

  if (!desktop)
    return (
      <Overlay open onOpenChange={(open) => !open && onClose()} title={heading} closeLabel={t("edit.close")} footer={actions}>
        {fields}
      </Overlay>
    );
  return (
    <FieldSet aria-label={heading} className="glass-panel mt-3 flex max-w-[620px] min-w-0 flex-col gap-5 rounded-tile p-5 text-left">
      {fields}
      <div className="flex flex-wrap justify-end gap-2.5">{actions}</div>
    </FieldSet>
  );
}

function Fields({
  block,
  id,
  draft,
  errors,
  cityNames,
  onChange,
}: {
  block: Block;
  id: string;
  draft: StorefrontValues;
  errors: Partial<Record<StoreChangeField, StorefrontError>>;
  cityNames: Record<string, string>;
  onChange: (patch: Partial<StorefrontValues>) => void;
}) {
  const t = useTranslations("storefront");
  const onboarding = useTranslations("onboarding");
  const stores = useTranslations("stores");
  const errorId = (field: StoreChangeField) => `${id}-${field}-error`;
  // Story 14-02: a phone, link, email or HTML in a text readers see, said while typing; the API decides.
  const contact: Partial<Record<StoreChangeField, ReturnType<typeof useContactWarning>>> = {
    // The name looks for phones and emails only, the district and the address for all (owner, 12/12/2026).
    name: useContactWarning(draft.name, false, SHOP_NAME_CONTACT_KINDS),
    tagline: useContactWarning(draft.tagline),
    about: useContactWarning(draft.about, true),
    district: useContactWarning(draft.district),
    address: useContactWarning(draft.address),
    hours: useContactWarning(draft.hours),
  };
  const error = (field: StoreChangeField) => {
    const key = errors[field];
    if (!key) return <ContactWarning id={errorId(field)} reason={contact[field] ?? null} />;
    return (
      <p id={errorId(field)} role="alert" className="mt-1.5 text-[13px] text-danger">
        {STOREFRONT_ERRORS.includes(key) ? t(`errors.${key as "aboutLong"}`) : onboarding(`errors.${key as "nameMissing"}`)}
      </p>
    );
  };
  const count = (value: string, max: number) => (
    <span aria-live="polite" className="mt-1.5 block text-[12px] text-muted">
      {t("edit.count", { count: value.length, max })}
    </span>
  );
  const text = (field: "name" | "tagline" | "district" | "address" | "hours", max: number, extra?: ReactNode) => (
    <TextField
      id={`${id}-${field}`}
      name={field}
      label={t(`fields.${field}`)}
      value={draft[field]}
      onChange={(event) => onChange({ [field]: event.target.value })}
      maxLength={max}
      invalid={Boolean(errors[field] || contact[field])}
      describedBy={errorId(field)}
      autoComplete="off"
    >
      {extra}
      {error(field)}
    </TextField>
  );

  switch (block) {
    case "name":
      return text("name", SHOP_RULES.nameMax);
    case "tagline":
      return text("tagline", SHOP_RULES.taglineMax, count(draft.tagline, SHOP_RULES.taglineMax));
    case "address":
      return text("address", SHOP_RULES.addressMax);
    case "hours":
      return text(
        "hours",
        STORE_CHANGE_RULES.hoursMax,
        <>
          <span className="mt-1.5 block text-[12.5px] text-muted">{t("edit.hoursHint")}</span>
          {count(draft.hours, STORE_CHANGE_RULES.hoursMax)}
        </>,
      );
    case "about":
      return (
        <div>
          <Label htmlFor={`${id}-about`} className="block text-[13px] leading-normal font-normal text-ink-2">
            {t("fields.about")}
          </Label>
          <Textarea
            id={`${id}-about`}
            value={draft.about}
            rows={6}
            maxLength={STORE_CHANGE_RULES.aboutMax}
            aria-invalid={errors.about || contact.about ? true : undefined}
            aria-describedby={`${id}-about-hint${errors.about || contact.about ? ` ${errorId("about")}` : ""}`}
            onChange={(event) => onChange({ about: event.target.value })}
            className="mt-2 min-h-36 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
          />
          <span id={`${id}-about-hint`} className="mt-1.5 block text-[12.5px] text-muted">
            {t("edit.aboutHint")}
          </span>
          {count(draft.about, STORE_CHANGE_RULES.aboutMax)}
          {error("about")}
        </div>
      );
    case "specialities":
      return (
        <FieldSet className="block">
          <FieldLegend variant="label" id={`${id}-specialities`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
            {t("fields.specialities")}
          </FieldLegend>
          <ToggleGroup
            type="multiple"
            value={draft.specialities}
            onValueChange={(chosen) => onChange({ specialities: SHOP_RULES.specialities.filter((s) => chosen.includes(s)) as ShopSpeciality[] })}
            spacing={2}
            aria-labelledby={`${id}-specialities`}
            className="flex-wrap"
          >
            {SHOP_RULES.specialities.map((speciality) => (
              <ToggleGroupItem key={speciality} value={speciality} variant="outline" className={chipClass}>
                {stores(`specialities.${speciality}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {error("specialities")}
        </FieldSet>
      );
    case "place":
      return (
        <>
          <FieldSet className="block">
            <FieldLegend variant="label" id={`${id}-city`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
              {t("fields.city")}
            </FieldLegend>
            <ToggleGroup
              type="single"
              value={draft.city}
              onValueChange={(city) => city && onChange({ city })}
              spacing={2}
              aria-labelledby={`${id}-city`}
              className="flex-wrap"
            >
              {SHOP_RULES.cities.map((city) => (
                <ToggleGroupItem key={city} value={city} variant="outline" className={chipClass}>
                  {cityNames[city] ?? city}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {error("city")}
          </FieldSet>
          {text("district", SHOP_RULES.districtMax)}
          <FieldSet className="block">
            <FieldLegend variant="label" id={`${id}-activity`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
              {t("fields.activityType")}
            </FieldLegend>
            <ToggleGroup
              type="single"
              value={draft.activityType ?? ""}
              onValueChange={(type) => type && onChange({ activityType: type as ShopActivityType })}
              spacing={2}
              aria-labelledby={`${id}-activity`}
              className="flex-wrap"
            >
              {SHOP_RULES.activityTypes.map((type) => (
                <ToggleGroupItem key={type} value={type} variant="outline" className={chipClass}>
                  {stores(`activityTypes.${type}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {error("activityType")}
          </FieldSet>
        </>
      );
  }
}
