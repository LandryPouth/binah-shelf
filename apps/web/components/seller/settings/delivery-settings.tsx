"use client";

import type { DeliveryZone, OrdersPause, PickupDay, SellerDelivery } from "@binah/openapi-client";
import { type ApiFailure, errorText, refusedFields, validationText } from "@/lib/api-errors";
import { DELIVERY_RULES, WEEKDAYS } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { useFormat } from "@/lib/format";
import { eyebrowClass } from "@/components/home/section-head";
import { useContactText } from "@/components/seller/contact-warning";
import { type SaveResult, doualaToday, savePause, savePickup, saveZones } from "@/lib/seller-delivery";
import { PauseEditor } from "./pause-editor";
import { PickupEditor } from "./pickup-editor";
import { ZoneEditor } from "./zone-editor";

type Editing = { kind: "zone"; index: number | null } | { kind: "pickup" } | { kind: "pause" } | null;

export type DeliverySettingsProps = {
  delivery: SellerDelivery;
  /** « Page 237 · Brice Mballa, propriétaire » */
  eyebrow: string;
  cityNames: Record<string, string>;
  /** « Versements » (story 08-05), when the shop's payout number could be read. */
  payout?: ReactNode;
  /** The section `?tab=` names: the notices' links open « Versements ». */
  tab?: "delivery" | "pickup" | "payout";
};

/** The API's own rules of these settings (`validation.*`): each sentence names the setting it refuses. */
const SETTINGS_RULES = new Set(["deliveryRule", "restOfCityNoDistricts", "districtsMissing", "weekdayTwice", "closesAfterOpens", "pauseDates", "districtOnce"]);

const SECTION_TITLE = "font-serif text-[clamp(26px,2.6vw,34px)] leading-tight font-normal text-ink";

/**
 * « Réglages » (story 07-03, board Vendeur-reglages): where the shop delivers, at what price and
 * delay, when one comes to fetch a book, and an exceptional closure. Each block opens its editor
 * in the one Overlay; each save replaces that block on the API, which decides.
 */
export function DeliverySettings({ delivery: initial, eyebrow, cityNames, payout, tab = "delivery" }: DeliverySettingsProps) {
  const t = useTranslations("sellerSettings");
  const receive = useTranslations("book.receive");
  const tAll = useTranslations();
  /**
   * A 400 in the page's language: the rule of the first field it names when it is one of these
   * settings' own (it says which setting), else the code's sentence (story 12-02). A bare bound
   * (« 1440 au plus. ») would read with no field name in this one-line message: the code's sentence
   * instead (review round 2, P2-3).
   */
  const invalidText = (failure: ApiFailure | undefined) => {
    if (!failure) return t("save.errors.failed");
    const [field] = refusedFields(failure);
    return field && field.rules.some((rule) => SETTINGS_RULES.has(rule)) ? validationText(tAll, field) : errorText(tAll, failure);
  };
  const format = useFormat();
  const [delivery, setDelivery] = useState(initial);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const contactText = useContactText();
  const today = doualaToday();
  const formatDay = (date: string) => format.calendarDay(date);

  const close = () => {
    setEditing(null);
    setError(null);
  };
  const run = async (write: () => Promise<SaveResult>) => {
    setBusy(true);
    setError(null);
    const result = await write();
    setBusy(false);
    if (result.ok) {
      setDelivery(result.delivery);
      close();
      toast.success(t("save.saved"));
      return;
    }
    if (result.error === "contact") setError(contactText(result.reason));
    else setError(result.error === "invalid" ? invalidText(result.failure) : t(`save.errors.${result.error}`));
  };

  const zoneTitle = (zone: DeliveryZone) =>
    zone.restOfCity ? t("zones.restOf", { city: cityNames[zone.city] ?? zone.city }) : zone.districts.join(", ");
  const editingZone = editing?.kind === "zone" ? editing.index : undefined;
  const zones = delivery.zones;
  const others = editingZone === undefined ? zones : zones.filter((_, i) => i !== editingZone);
  const pickupAddress = delivery.address ? t("pickup.address", { address: delivery.address, district: delivery.district }) : t("pickup.noAddress");

  return (
    <div data-slot="seller-settings" className="flex flex-col pb-16">
      <section aria-labelledby="settings-title" className="pt-6 pb-6 desktop:pt-12 desktop:pb-10">
        <p className={eyebrowClass}>{eyebrow}</p>
        <h1 id="settings-title" className="mt-4 font-serif text-[clamp(34px,4.4vw,60px)] leading-[1.06] font-normal text-ink">
          {t("title")}
        </h1>
      </section>

      {/* Desktop: the sections in a side column (board's 220 px), the content beside. Written under the
          Tabs' own attribute selectors (`data-horizontal:flex-col`, `group-data-horizontal/tabs:h-8`),
          which a bare `desktop:` class does not beat. */}
      <Tabs defaultValue={tab === "payout" && !payout ? "delivery" : tab} orientation="horizontal" className="gap-6 desktop:gap-12 desktop:data-horizontal:flex-row">
        <TabsList
          aria-label={t("sections")}
          variant="line"
          className="w-full justify-start group-data-horizontal/tabs:h-8 desktop:w-55 desktop:shrink-0 desktop:items-stretch desktop:group-data-horizontal/tabs:h-fit desktop:group-data-horizontal/tabs:flex-col"
        >
          <TabsTrigger value="delivery" className="desktop:justify-start">
            {t("tabs.delivery")}
          </TabsTrigger>
          <TabsTrigger value="pickup" className="desktop:justify-start">
            {t("tabs.pickup")}
          </TabsTrigger>
          {payout ? (
            <TabsTrigger value="payout" className="desktop:justify-start">
              {t("tabs.payout")}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="delivery" className="min-w-0 flex-1">
          <section aria-labelledby="zones-title" className="flex flex-col gap-4">
            <h2 id="zones-title" className={SECTION_TITLE}>
              {t("zones.title")}
            </h2>
            <p className="max-w-[60ch] text-[14.5px] text-ink-2">{t("zones.hint")}</p>
            {zones.length === 0 ? (
              <p className="border-y border-line py-5 text-[14.5px] text-muted">{t("zones.empty")}</p>
            ) : (
              <ul className="border-t border-line">
                {zones.map((zone, index) => (
                  <li key={`${zone.city}-${zoneTitle(zone)}`} className="border-b border-line">
                    <Button
                      type="button"
                      variant="bare"
                      aria-label={t("zones.edit", { title: zoneTitle(zone) })}
                      onClick={() => setEditing({ kind: "zone", index })}
                      className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 bg-transparent py-4 text-left hover:bg-mist/60 focus-visible:bg-mist/60 desktop:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] desktop:px-2"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">{zoneTitle(zone)}</span>
                      </span>
                      <span className="order-3 col-span-2 text-[13.5px] text-ink-2 desktop:order-none desktop:col-span-1">{receive(`delays.${zone.delay}`)}</span>
                      <span className="text-right font-medium whitespace-nowrap text-ink">
                        {format.price(zone.feeXaf)}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {zones.length < DELIVERY_RULES.zonesMax ? (
              <Button type="button" variant="outline" className="h-11 self-start px-5 text-[14.5px]" onClick={() => setEditing({ kind: "zone", index: null })}>
                {t("zones.add")}
              </Button>
            ) : (
              <p className="text-[13.5px] text-muted">{t("zone.full")}</p>
            )}
          </section>
        </TabsContent>

        <TabsContent value="pickup" className="flex min-w-0 flex-1 flex-col gap-10">
          <section aria-labelledby="pickup-title" className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="pickup-title" className={SECTION_TITLE}>
                {t("pickup.title")}
              </h2>
              <Button type="button" variant="link" className="h-auto px-0 text-[14.5px]" onClick={() => setEditing({ kind: "pickup" })}>
                {t("pickup.edit")}
              </Button>
            </div>
            <p className="text-[15px] text-ink">
              {pickupAddress}
              {delivery.pickupNote ? <span className="text-ink-2"> · {delivery.pickupNote}</span> : null}
            </p>
            <ol aria-label={t("pickup.editTitle")} className="grid grid-cols-4 gap-2 desktop:grid-cols-7">
              {WEEKDAYS.map((weekday) => {
                const day = delivery.hours.find((h: PickupDay) => h.weekday === weekday);
                return (
                  <li key={weekday} className="flex min-h-18 flex-col gap-1 border-t border-line pt-2.5">
                    <span className="text-[12px] font-medium tracking-[0.08em] text-muted">
                      <span aria-hidden="true">{t(`pickup.days.${weekday}`)}</span>
                      <span className="sr-only">{t(`pickup.dayNames.${weekday}`)}</span>
                    </span>
                    <span className={day ? "text-[14px] text-ink" : "text-[14px] text-muted"}>
                      {day ? format.clockRange(day.opensAt, day.closesAt) : t("pickup.closed")}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="pause-title" className="flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
            <div className="min-w-0">
              <h2 id="pause-title" className="font-medium text-ink">
                {t("pause.title")}
              </h2>
              <p className="text-[14px] text-ink-2">
                {delivery.pause
                  ? t("pause.range", { from: formatDay(delivery.pause.from), until: formatDay(delivery.pause.until) })
                  : t("pause.none")}
                {delivery.pause?.note ? ` · ${delivery.pause.note}` : null}
              </p>
            </div>
            <Button type="button" variant="outline" className="h-10 px-4 text-[14px]" onClick={() => setEditing({ kind: "pause" })}>
              {t("pause.edit")}
            </Button>
          </section>
        </TabsContent>

        {payout ? (
          <TabsContent value="payout" className="min-w-0 flex-1">
            {payout}
          </TabsContent>
        ) : null}
      </Tabs>

      <ZoneEditor
        open={editing?.kind === "zone"}
        zone={editingZone === undefined || editingZone === null ? null : (zones[editingZone] ?? null)}
        others={others}
        cityNames={cityNames}
        busy={busy}
        error={error}
        onSave={(zone) =>
          void run(() => saveZones(editingZone === null || editingZone === undefined ? [...zones, zone] : zones.map((z, i) => (i === editingZone ? zone : z))))
        }
        onDelete={editingZone === null || editingZone === undefined ? null : () => void run(() => saveZones(zones.filter((_, i) => i !== editingZone)))}
        onClose={close}
      />
      <PickupEditor
        open={editing?.kind === "pickup"}
        note={delivery.pickupNote}
        hours={delivery.hours}
        busy={busy}
        error={error}
        onSave={(note, hours) => void run(() => savePickup(note, hours))}
        onClose={close}
      />
      <PauseEditor
        open={editing?.kind === "pause"}
        pause={delivery.pause as OrdersPause | null}
        today={today}
        formatDay={formatDay}
        busy={busy}
        error={error}
        onSave={(pause) => void run(() => savePause(pause))}
        onClose={close}
      />
    </div>
  );
}
