"use client";

import type { DeliveryZone } from "@binah/openapi-client";
import { DELIVERY_DELAYS, SHOP_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { fieldClass, TextField } from "@/components/auth/fields";
import { ContactWarning, useContactWarning } from "@/components/seller/contact-warning";
import { checkZone, districtsOf, EMPTY_ZONE, type ZoneErrors, type ZoneValues, zoneOf, zoneValues } from "@/lib/seller-delivery";

const ACTION = "h-12 px-5.5 text-[15px]";

export type ZoneEditorProps = {
  open: boolean;
  /** The zone edited, or none to add one. */
  zone: DeliveryZone | null;
  /** The shop's other zones: a district is in one zone only. */
  others: DeliveryZone[];
  cityNames: Record<string, string>;
  busy: boolean;
  /** The API's refusal, in French. */
  error: string | null;
  onSave: (zone: DeliveryZone) => void;
  onDelete: (() => void) | null;
  onClose: () => void;
};

/**
 * One zone in the one Overlay (story 07-03, board Vendeur-reglages): its districts or the rest of
 * the city, who delivers, the delay and the fee. Checked here first, the API decides.
 */
export function ZoneEditor(props: ZoneEditorProps) {
  return props.open ? <ZoneForm key={props.zone ? JSON.stringify(props.zone) : "new"} {...props} /> : null;
}

function ZoneForm({ zone, others, cityNames, busy, error, onSave, onDelete, onClose }: ZoneEditorProps) {
  const t = useTranslations("sellerSettings.zone");
  const receive = useTranslations("book.receive");
  const id = useId();
  const [values, setValues] = useState<ZoneValues>(zone ? zoneValues(zone) : EMPTY_ZONE);
  const [errors, setErrors] = useState<ZoneErrors>({});
  const set = (next: Partial<ZoneValues>) => setValues((v) => ({ ...v, ...next }));
  // Story 14-02: the districts are shown on every book page, so a contact detail in one is said here.
  const districtsContact = useContactWarning(districtsOf(values.districts).join("\n"), true);

  const submit = () => {
    const found = checkZone(values, others);
    setErrors(found);
    if (Object.keys(found).length === 0) onSave(zoneOf(values));
  };

  return (
    <Overlay
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={zone ? t("editTitle") : t("addTitle")}
      description={t("description")}
      closeLabel={t("cancel")}
      footer={
        <>
          {onDelete ? (
            <Button type="button" variant="destructive" className={ACTION} disabled={busy} onClick={onDelete}>
              {t("delete")}
            </Button>
          ) : null}
          <Button type="button" variant="ink" className={ACTION} disabled={busy} aria-busy={busy || undefined} onClick={submit}>
            {t("save")}
          </Button>
        </>
      }
    >
      <form
        data-slot="zone-editor"
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div>
          <Label htmlFor={`${id}-city`} className="mb-2 text-[13px] text-ink-2">
            {t("city")}
          </Label>
          <Select value={values.city} onValueChange={(city) => set({ city: city as ZoneValues["city"] })}>
            <SelectTrigger id={`${id}-city`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SHOP_RULES.cities.map((city) => (
                <SelectItem key={city} value={city}>
                  {cityNames[city] ?? city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2.5">
          <Checkbox id={`${id}-rest`} checked={values.restOfCity} onCheckedChange={(checked) => set({ restOfCity: checked === true })} />
          <Label htmlFor={`${id}-rest`} className="text-[14.5px] text-ink">
            {t("restOfCity")}
          </Label>
        </div>

        {values.restOfCity ? (
          errors.districts ? (
            <p role="alert" className="-mt-3 text-[13px] text-destructive">
              {t(`errors.${errors.districts}`)}
            </p>
          ) : null
        ) : (
          <TextField
            id={`${id}-districts`}
            label={t("districts")}
            value={values.districts}
            placeholder={t("districtsHint")}
            invalid={Boolean(errors.districts) || districtsContact !== null}
            describedBy={errors.districts ? `${id}-districts-error` : `${id}-districts-contact`}
            onChange={(event) => set({ districts: event.target.value })}
          >
            {errors.districts ? (
              <p id={`${id}-districts-error`} role="alert" className="mt-1.5 text-[13px] text-destructive">
                {t(`errors.${errors.districts}`)}
              </p>
            ) : districtsContact ? (
              <ContactWarning id={`${id}-districts-contact`} reason={districtsContact} />
            ) : (
              <p className="mt-1.5 text-[12.5px] text-muted">{t("districtsHint")}</p>
            )}
          </TextField>
        )}

        <div>
          <p id={`${id}-carrier`} className="mb-2 text-[13px] text-ink-2">
            {t("carrier")}
          </p>
          <ToggleGroup
            type="single"
            aria-labelledby={`${id}-carrier`}
            value={values.carrier}
            onValueChange={(carrier) => (carrier ? set({ carrier: carrier as ZoneValues["carrier"] }) : undefined)}
            className="flex flex-wrap gap-2"
          >
            <ToggleGroupItem value="SELLER" variant="outline" className="h-10 rounded-full px-4">
              {t("carrierSeller")}
            </ToggleGroupItem>
            <ToggleGroupItem value="PARTNER" variant="outline" className="h-10 rounded-full px-4">
              {t("carrierPartner")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <TextField
          id={`${id}-carrier-name`}
          label={t("carrierName")}
          value={values.carrierName}
          placeholder={t("carrierNameHint")}
          invalid={Boolean(errors.carrierName)}
          describedBy={`${id}-carrier-name-error`}
          onChange={(event) => set({ carrierName: event.target.value })}
        >
          {errors.carrierName ? (
            <p id={`${id}-carrier-name-error`} role="alert" className="mt-1.5 text-[13px] text-destructive">
              {t(`errors.${errors.carrierName}`)}
            </p>
          ) : null}
        </TextField>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={`${id}-delay`} className="mb-2 text-[13px] text-ink-2">
              {t("delay")}
            </Label>
            <Select value={values.delay} onValueChange={(delay) => set({ delay: delay as ZoneValues["delay"] })}>
              <SelectTrigger id={`${id}-delay`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DELIVERY_DELAYS.map((delay) => (
                  <SelectItem key={delay} value={delay}>
                    {receive(`delays.${delay}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <TextField
            id={`${id}-fee`}
            label={t("fee")}
            inputMode="numeric"
            value={values.fee}
            placeholder="1000"
            invalid={Boolean(errors.fee)}
            describedBy={`${id}-fee-error`}
            onChange={(event) => set({ fee: event.target.value })}
          >
            {errors.fee ? (
              <p id={`${id}-fee-error`} role="alert" className="mt-1.5 text-[13px] text-destructive">
                {t("errors.fee")}
              </p>
            ) : null}
          </TextField>
        </div>
        {error ? (
          <p role="alert" className="text-[13.5px] text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </Overlay>
  );
}
