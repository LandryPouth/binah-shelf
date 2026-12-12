"use client";

import type { Checkout, CheckoutOptions, CheckoutZone, SavedAddress } from "@binah/openapi-client";
import { formatCameroonPhone, normalizeCameroonPhone } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { TapRow } from "@binah/ui/components/tap-row";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { errorText, refusedFields, validationText } from "@/lib/api-errors";
import { useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { eyebrowClass } from "@/components/home/section-head";
import { orderHref } from "@/lib/cart";
import {
  type AddressDraft,
  addressesFor,
  cartKeyOf,
  EMPTY_DRAFT,
  feeOf,
  firstMode,
  type ModeChoice,
  type OrderInput,
  orderBody,
  placeOrder,
  zoneServes,
} from "@/lib/checkout";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { useFormat } from "@/lib/format";

/**
 * `/checkout` (story 07-04, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile): how to
 * receive the books among the shop's modes, where to deliver (a saved address or a new one, with
 * a phone) or when to come, the summary and « Payer ». Every amount is the API's: the page sends
 * the choice and the fee it shows, and a 409 HANDOVER_CHANGED brings the shop's options as they
 * are now. « Payer avec » is epic 08: « Payer » creates the order awaiting payment.
 */

type Errors = Partial<Record<keyof AddressDraft | "slot", string>>;
const chipClass =
  "h-10 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
const blockTitle = "flex items-baseline gap-3.5 font-serif text-[28px] leading-none font-normal text-ink desktop:text-[34px]";
const blockNumber = "font-mono text-[13px] text-muted";

const modeValue = (mode: ModeChoice | null) => (!mode ? "" : mode.kind === "pickup" ? "pickup" : `zone:${mode.zoneId}`);
const modeOf = (value: string): ModeChoice => (value === "pickup" ? { kind: "pickup" } : { kind: "zone", zoneId: value.slice(5) });

export function CheckoutView({ checkout }: { checkout: Checkout }) {
  const format = useFormat();
  const slotLabel = useSlotLabel();
  const t = useTranslations("checkout");
  const tAll = useTranslations();
  const tStates = useTranslations("states");
  const router = useRouter();
  const { openModal } = useOverlays();
  const { cart, addresses } = checkout;
  const shop = cart.store?.name ?? "";
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  const [options, setOptions] = useState<CheckoutOptions>(checkout.options!);
  // The server page's options as last seen: a `router.refresh()` (after a 409) hands newer ones (a
  // pause, a new fee), which replace the page's own (review round 2).
  const [seenOptions, setSeenOptions] = useState(checkout.options);
  if (checkout.options !== seenOptions) {
    setSeenOptions(checkout.options);
    if (checkout.options) setOptions(checkout.options);
  }
  const [mode, setMode] = useState<ModeChoice | null>(() => firstMode(checkout.options!));
  const last = addresses[0];
  const [savedId, setSavedId] = useState<string>(() => (mode?.kind === "zone" ? (addressesFor(options, mode.zoneId, addresses)[0]?.id ?? "new") : "new"));
  const [draft, setDraft] = useState<AddressDraft>(() => ({ ...EMPTY_DRAFT, name: last?.recipientName ?? "", phone: last ? formatCameroonPhone(last.phone) : "" }));
  const [slot, setSlot] = useState<string>(() => checkout.options!.pickup.slots[0]?.key ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  // One key per visit of the checkout (per mount: an order made leaves the page, and the next
  // visit mounts a new view): a retry after a lost answer never makes a second order.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [sheet, setSheet] = useState<"" | "mode" | "address" | "slot">("");

  const zone = mode?.kind === "zone" ? options.zones.find((z) => z.id === mode.zoneId) : undefined;
  const fee = feeOf(options, mode);
  const total = cart.booksXaf + (fee ?? 0);
  const usable = zone ? addressesFor(options, zone.id, addresses) : [];
  const saved = savedId === "new" ? undefined : usable.find((a) => a.id === savedId);

  function chooseMode(next: ModeChoice) {
    setMode(next);
    setErrors({});
    if (next.kind === "zone") {
      const matching = addressesFor(options, next.zoneId, addresses);
      setSavedId(matching[0]?.id ?? "new");
      const nextZone = options.zones.find((z) => z.id === next.zoneId);
      // A district typed for another zone stays only if this one serves it.
      if (nextZone && draft.district && !zoneServes(options.zones, nextZone, nextZone.city, draft.district)) setDraft((d) => ({ ...d, district: "" }));
    }
  }

  function check(): OrderInput | null {
    if (!mode) return null;
    const found: Errors = {};
    const need = (field: keyof AddressDraft) => {
      if (!draft[field].trim()) found[field] = t("errors.required");
    };
    if (mode.kind === "pickup") {
      need("name");
      need("phone");
      if (!found.phone && !normalizeCameroonPhone(draft.phone)) found.phone = t("errors.phone");
      if (!options.pickup.slots.some((s) => s.key === slot)) found.slot = t("errors.slot");
      setErrors(found);
      return Object.keys(found).length ? null : { mode, slot, recipient: { name: draft.name.trim(), phone: draft.phone } };
    }
    if (saved) {
      setErrors({});
      return { mode, addressId: saved.id };
    }
    need("name");
    need("phone");
    need("district");
    need("addressLine");
    if (!found.phone && !normalizeCameroonPhone(draft.phone)) found.phone = t("errors.phone");
    if (!found.district && zone && !zoneServes(options.zones, zone, zone.city, draft.district)) found.district = t("errors.district");
    setErrors(found);
    return Object.keys(found).length ? null : { mode, address: draft };
  }

  async function pay() {
    const input = check();
    if (!input) {
      // On a phone the form lives in a drawer: open the one holding the first mistake.
      if (window.matchMedia?.("(max-width: 700px)").matches) setSheet(mode?.kind === "pickup" ? "slot" : "address");
      return;
    }
    const body = orderBody(options, input, idempotencyKey, { booksXaf: cart.booksXaf, cartKey: cartKeyOf(cart) });
    if (!body) return;
    setBusy(true);
    const outcome = await placeOrder(body);
    if (outcome.ok) {
      // « Payer » stays busy while the order page loads: this view is left, never paid twice.
      router.push(orderHref(outcome.order.ref));
      return;
    }
    setBusy(false);
    if (outcome.error === "signedOut") openModal("login", { next: routes.checkout });
    else if (outcome.error === "changed") {
      // The shop's options now: the page shows the new fee or slots, the reader checks again.
      toast.error(errorText(tAll, outcome.failure));
      setOptions(outcome.options);
      const still = mode?.kind === "zone" ? outcome.options.zones.find((z) => z.id === mode.zoneId) : mode;
      if (!still) setMode(firstMode(outcome.options));
      if (mode?.kind === "pickup" && !outcome.options.pickup.slots.some((s) => s.key === slot)) setSlot(outcome.options.pickup.slots[0]?.key ?? "");
      router.refresh();
    } else if (outcome.error === "cartChanged") {
      // A line or a price changed since the page: it reloads the cart and its total, the reader
      // checks « Payer » again. The key stays: the 409 wrote nothing under it.
      toast.error(errorText(tAll, outcome.failure));
      router.refresh();
    } else if (outcome.error === "paused") {
      // The shop paused while the page was open: the page reloads, and its summary says until when
      // in place of « Payer ».
      toast.error(errorText(tAll, outcome.failure));
      router.refresh();
    } else if (outcome.error === "unavailable") {
      toast.error(errorText(tAll, outcome.failure));
      router.push(routes.cart);
    } else if (outcome.error === "refused") {
      // A refused phone is said under its field, by its rule (story 12-02, R2); anything else in a toast.
      const phone = refusedFields(outcome.failure).find((f) => f.field.endsWith(".phone"));
      if (phone) setErrors({ phone: validationText(tAll, phone) });
      else toast.error(errorText(tAll, outcome.failure));
      // Too many attempts (story 14-03): nothing was written, the key stays for the next « Payer ».
    } else if (outcome.error === "rateLimited") toast.error(tStates("rateLimited"));
    else toast.error(t("errors.failed"));
  }

  const paused = options.paused;
  const modeLabel = mode ? (mode.kind === "pickup" ? t("modes.CUSTOMER_PICKUP") : zone ? t(`modes.${zone.mode}`) : "") : "";
  const payLabel = t("pay", { total: format.price(total) });

  const modes = <ModeOptions options={options} mode={mode} onChange={chooseMode} />;
  const where =
    zone && mode?.kind === "zone" ? (
      <AddressChoice zone={zone} zones={options.zones} usable={usable} savedId={savedId} onSaved={setSavedId} draft={draft} onDraft={setDraft} errors={errors} />
    ) : null;
  const when = mode?.kind === "pickup" ? <PickupChoice options={options} slot={slot} onSlot={setSlot} draft={draft} onDraft={setDraft} errors={errors} /> : null;

  return (
    <div data-slot="checkout" className="pb-40 desktop:pb-24">
      {/* Desktop: the steps, the title and the three blocks beside the summary. */}
      <header className="hidden pb-[30px] desktop:block">
        <ol aria-label={t("steps.label")} className="flex flex-wrap gap-7 text-[14px] text-muted">
          <li className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-flex size-6.5 items-center justify-center rounded-full bg-ink font-mono text-[13px] text-paper">
              ✓
            </span>
            {t("steps.cart")}
          </li>
          <li aria-current="step" className="inline-flex items-center gap-2 font-semibold text-ink">
            <span aria-hidden="true" className="inline-flex size-6.5 items-center justify-center rounded-full font-mono text-[13px] ring-[1.5px] ring-ink ring-inset">
              2
            </span>
            {t("steps.handover")}
          </li>
          <li className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-flex size-6.5 items-center justify-center rounded-full font-mono text-[13px] ring-1 ring-line ring-inset">
              3
            </span>
            {t("steps.confirmation")}
          </li>
        </ol>
        <h1 className="mt-6 font-serif text-[48px] leading-[1.02] text-ink">{t("title", { shop })}</h1>
      </header>

      {/* Phone: « Commander · Chez Page 237 · 2 livres » and the covers. */}
      <header className="pb-4 desktop:hidden">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 className="mt-2 font-serif text-[34px] leading-[1.02] text-ink">{t("mobileTitle")}</h1>
        <p className="mt-1 text-[14px] text-muted">{t("mobileSubtitle", { shop, count })}</p>
        <ul aria-hidden="true" className="mt-4 flex gap-2.5 overflow-hidden">
          {cart.items.map((item) => (
            <li key={item.copy.listingId} className="flex aspect-[2/3] w-14 flex-none items-center justify-center overflow-hidden rounded-tile bg-mist">
              <BookCover
                title={item.copy.book.title}
                author={item.copy.book.author}
                photo={item.copy.photoUrl ? { src: item.copy.photoUrl, alt: "" } : undefined}
                className={item.copy.photoUrl ? "w-full" : "w-[70%]"}
              />
            </li>
          ))}
        </ul>
      </header>

      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_380px] desktop:items-start desktop:gap-14">
        <div className="hidden min-w-0 desktop:block">
          <section aria-labelledby="checkout-how">
            <h2 id="checkout-how" className={blockTitle}>
              <span className={blockNumber}>01</span>
              {t("how")}
            </h2>
            <div className="mt-5">{modes}</div>
          </section>
          {where ? (
            <section aria-labelledby="checkout-where" className="mt-11">
              <h2 id="checkout-where" className={blockTitle}>
                <span className={blockNumber}>02</span>
                {t("where")}
              </h2>
              <div className="mt-5">{where}</div>
            </section>
          ) : null}
          {when ? (
            <section aria-labelledby="checkout-when" className="mt-11">
              <h2 id="checkout-when" className={blockTitle}>
                <span className={blockNumber}>02</span>
                {t("when")}
              </h2>
              <div className="mt-5">{when}</div>
            </section>
          ) : null}
          <p className="mt-11 max-w-[560px] rounded-tile bg-mist px-4 py-3.5 text-[13.5px] text-ink-2">{t("hold", { count })}</p>
        </div>

        {/* Phone: one row per decision, each opening its drawer (board Checkout-recevoir-mobile). */}
        <div className="border-t border-line desktop:hidden">
          <TapRow
            label={t("receive")}
            value={modeLabel || t("choose")}
            extra={fee === null ? undefined : fee === 0 ? t("free") : format.price(fee)}
            onClick={() => setSheet("mode")}
          />
          {mode?.kind === "zone" ? (
            <TapRow
              label={t("address")}
              value={saved ? `${saved.district}, ${saved.addressLine}` : draft.addressLine ? `${draft.district}, ${draft.addressLine}` : t("choose")}
              hint={saved ? saved.recipientName : draft.name || undefined}
              onClick={() => setSheet("address")}
            />
          ) : null}
          {mode?.kind === "pickup" ? (
            <TapRow label={t("slot")} value={(() => { const chosen = options.pickup.slots.find((s) => s.key === slot); return chosen ? slotLabel(chosen) : t("choose"); })()} onClick={() => setSheet("slot")} />
          ) : null}
          {Object.keys(errors).length ? (
            <p role="alert" className="mt-2 text-[13px] text-destructive">
              {Object.values(errors)[0]}
            </p>
          ) : null}
        </div>

        <aside aria-labelledby="checkout-summary" className="rounded-dialog border border-line bg-surface p-4.5 desktop:sticky desktop:top-24 desktop:p-6">
          <h2 id="checkout-summary" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
            {t("summary")}
          </h2>
          <ul aria-label={t("lines")} className="mt-2 hidden divide-y divide-line desktop:block">
            {cart.items.map((item) => (
              <SummaryLine key={item.copy.listingId} title={item.copy.book.title} condition={item.copy.condition} quantity={item.quantity} amount={item.copy.priceXaf * item.quantity} />
            ))}
          </ul>
          <dl className="mt-2 text-[14.5px]">
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-ink-2">{t("books")}</dt>
              <dd className="font-mono text-ink">{format.price(cart.booksXaf)}</dd>
            </div>
            {mode ? (
              <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
                <dt className="text-ink-2">{modeLabel}</dt>
                <dd data-slot="checkout-fee" className="font-mono text-ink">
                  {fee === 0 ? t("free") : format.price(fee ?? 0)}
                </dd>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="font-semibold text-ink">{t("total")}</dt>
              <dd data-slot="checkout-total" className="font-mono text-[22px] text-ink">
                {format.price(total)}
              </dd>
            </div>
          </dl>
          {!paused && mode ? (
            <Button type="button" onClick={pay} disabled={busy} aria-busy={busy || undefined} className="mt-3 hidden h-12 w-full text-[15px] desktop:inline-flex">
              {payLabel}
            </Button>
          ) : null}
          {paused ? (
            <p data-slot="checkout-paused" className="mt-3 text-[14px] text-ink">
              <b className="block font-semibold">{t("paused", { date: format.calendarDay(paused.until) })}</b>
              <span className="text-ink-2">{t("pausedText", { shop })}</span>
            </p>
          ) : null}
          {!mode ? <p className="mt-3 text-[13.5px] text-ink-2">{t("noMode")}</p> : null}
          <p className="mt-3.5 text-[12.5px] text-muted">{t("terms", { shop })}</p>
          <p className="mt-3 text-[12.5px] text-muted desktop:hidden">{t("holdMobile")}</p>
        </aside>
      </div>

      {!paused && mode ? (
        <GlassBar className="inset-x-3.5 bottom-[calc(96px+env(safe-area-inset-bottom))] rounded-dialog pb-3 desktop:hidden">
          <span className="flex-1">
            <span className="block text-xs text-muted">{t("totalShort")}</span>
            <b className="font-serif text-2xl font-normal">{format.price(total)}</b>
          </span>
          <Button type="button" onClick={pay} disabled={busy} aria-busy={busy || undefined} className="h-11.5 px-5.5">
            {payLabel}
          </Button>
        </GlassBar>
      ) : null}

      <Overlay open={sheet === "mode"} onOpenChange={(open) => setSheet(open ? "mode" : "")} title={t("receive")} closeLabel={t("close")} footer={<DoneButton onClick={() => setSheet("")} />}>
        {modes}
      </Overlay>
      <Overlay open={sheet === "address"} onOpenChange={(open) => setSheet(open ? "address" : "")} title={t("address")} closeLabel={t("close")} footer={<DoneButton onClick={() => setSheet("")} />}>
        {where}
      </Overlay>
      <Overlay open={sheet === "slot"} onOpenChange={(open) => setSheet(open ? "slot" : "")} title={t("when")} closeLabel={t("close")} footer={<DoneButton onClick={() => setSheet("")} />}>
        {when}
      </Overlay>
    </div>
  );
}

function DoneButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("checkout");
  return (
    <Button type="button" variant="ink" className="h-12 w-full desktop:w-auto" onClick={onClick}>
      {t("done")}
    </Button>
  );
}

function SummaryLine({ title, condition, quantity, amount }: { title: string; condition: string; quantity: number; amount: number }) {
  const format = useFormat();
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  return (
    <li className="flex items-baseline justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block truncate text-ink">{title}</span>
        <span className="block text-[12.5px] text-muted">{t("line", { condition: tBook(`conditions.${condition}`), count: quantity })}</span>
      </span>
      <span className="font-mono text-ink">{format.price(amount)}</span>
    </li>
  );
}

/** « 01 Comment recevoir vos livres ? »: one radio row per zone, then pickup when the shop has a slot. */
function ModeOptions({ options, mode, onChange }: { options: CheckoutOptions; mode: ModeChoice | null; onChange: (mode: ModeChoice) => void }) {
  const format = useFormat();
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  const slotLabel = useSlotLabel();
  const id = useId();
  const rows = [
    ...options.zones.map((zone) => ({
      value: `zone:${zone.id}`,
      title: t(`modes.${zone.mode}`),
      hint: t("zoneHint", { place: zone.restOfCity ? t("restOf", { city: t(`cities.${zone.city}`) }) : zone.districts.join(", "), delay: tBook(`receive.delays.${zone.delay}`) }),
      price: zone.feeXaf === 0 ? t("free") : format.price(zone.feeXaf),
    })),
    ...(options.pickup.slots.length
      ? [
          {
            value: "pickup",
            title: t("modes.CUSTOMER_PICKUP"),
            hint: t("pickupHint", { address: options.pickup.address ?? options.pickup.district, first: slotLabel(options.pickup.slots[0]!) }),
            price: t("free"),
          },
        ]
      : []),
  ];
  return (
    <RadioGroup value={modeValue(mode)} onValueChange={(value) => onChange(modeOf(value))} aria-label={t("how")} className="gap-0 border-t border-line">
      {rows.map((row) => (
        <Label
          key={row.value}
          htmlFor={`${id}-${row.value}`}
          className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-line py-4 font-normal"
        >
          <RadioGroupItem id={`${id}-${row.value}`} value={row.value} />
          <span className="min-w-0">
            <span className="block text-[15.5px] font-semibold text-ink">{row.title}</span>
            <span className="block text-[13px] text-muted">{row.hint}</span>
          </span>
          <span className="font-mono text-[15px] whitespace-nowrap text-ink">{row.price}</span>
        </Label>
      ))}
    </RadioGroup>
  );
}

type DraftProps = { draft: AddressDraft; onDraft: (update: (draft: AddressDraft) => AddressDraft) => void; errors: Errors };

function Field({ name, label, draft, onDraft, errors, ...input }: DraftProps & { name: keyof AddressDraft; label: string; inputMode?: "tel" | "text"; autoComplete?: string; maxLength?: number }) {
  const id = useId();
  const error = errors[name];
  return (
    <TextField id={id} label={label} value={draft[name]} invalid={!!error} describedBy={`${id}-error`} onChange={(event) => onDraft((d) => ({ ...d, [name]: event.target.value }))} {...input}>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
    </TextField>
  );
}

/** « 02 Où vous livrer ? »: a saved address the zone serves, or a new one with its phone. */
function AddressChoice({
  zone,
  zones,
  usable,
  savedId,
  onSaved,
  ...form
}: DraftProps & { zone: CheckoutZone; zones: CheckoutZone[]; usable: SavedAddress[]; savedId: string; onSaved: (id: string) => void }) {
  const t = useTranslations("checkout");
  const id = useId();
  const { draft, onDraft, errors } = form;
  return (
    <div className="flex flex-col gap-5">
      {usable.length ? (
        <RadioGroup value={savedId} onValueChange={onSaved} aria-label={t("saved")} className="gap-0 border-t border-line">
          {usable.map((address) => (
            <Label key={address.id} htmlFor={`${id}-${address.id}`} className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
              <RadioGroupItem id={`${id}-${address.id}`} value={address.id} />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">
                  {address.label} · {address.district}
                </span>
                <span className="block text-[13px] text-muted">
                  {address.addressLine}
                  {address.landmark ? `, ${address.landmark}` : ""} · {address.recipientName} · {formatCameroonPhone(address.phone)}
                </span>
              </span>
            </Label>
          ))}
          <Label htmlFor={`${id}-new`} className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-semibold text-ink">
            <RadioGroupItem id={`${id}-new`} value="new" />
            {t("newAddress")}
          </Label>
        </RadioGroup>
      ) : null}
      {savedId === "new" || !usable.length ? (
        <div data-slot="address-form" className="flex flex-col gap-4">
          <div className="grid gap-4 desktop:grid-cols-2">
            <Field name="name" label={t("fields.name")} autoComplete="name" maxLength={80} {...form} />
            <Field name="phone" label={t("fields.phone")} inputMode="tel" autoComplete="tel" maxLength={32} {...form} />
          </div>
          {zone.restOfCity ? (
            <Field name="district" label={t("fields.district")} maxLength={40} {...form} />
          ) : (
            <div>
              <p id={`${id}-districts`} className="mb-2 text-[13px] text-ink-2">
                {t("fields.district")}
              </p>
              <ToggleGroup
                type="single"
                value={zone.districts.find((d) => d === draft.district) ?? ""}
                onValueChange={(district) => onDraft((d) => ({ ...d, district }))}
                spacing={2}
                aria-labelledby={`${id}-districts`}
                className="flex-wrap"
              >
                {zone.districts
                  .filter((district) => zoneServes(zones, zone, zone.city, district))
                  .map((district) => (
                    <ToggleGroupItem key={district} value={district} variant="outline" className={chipClass}>
                      {district}
                    </ToggleGroupItem>
                  ))}
              </ToggleGroup>
              {errors.district ? <p className="mt-1.5 text-[13px] text-destructive">{errors.district}</p> : null}
            </div>
          )}
          <Field name="addressLine" label={t("fields.addressLine")} autoComplete="street-address" maxLength={120} {...form} />
          <Field name="landmark" label={t("fields.landmark")} maxLength={160} {...form} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * A pickup half-day in the page's language, from its fields (story 12-03): « Samedi 12 déc. · 9 h –
 * 12 h », « Saturday 12 Dec · 9:00 – 12:00 »; the API's French `label` is never shown.
 */
function useSlotLabel() {
  const t = useTranslations("checkout");
  const format = useFormat();
  return (slot: CheckoutOptions["pickup"]["slots"][number]) =>
    t("slotLabel", {
      day: slot.today ? t("today") : t(`weekdays.${String(slot.weekday) as "1"}`),
      date: format.calendarDay(slot.date),
      hours: format.clockRange(slot.from, slot.to),
    });
}

/** « 02 Quand passez-vous ? »: the shop's address, its next half-days, and who comes. */
function PickupChoice({ options, slot, onSlot, ...form }: DraftProps & { options: CheckoutOptions; slot: string; onSlot: (slot: string) => void }) {
  const t = useTranslations("checkout");
  const slotLabel = useSlotLabel();
  const id = useId();
  const { address, district, note } = options.pickup;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[15px] text-ink">{[address ?? district, note].filter(Boolean).join(" · ")}</p>
      <div>
        <p id={`${id}-slots`} className="mb-2 text-[13px] text-ink-2">
          {t("fields.slots")}
        </p>
        <ToggleGroup type="single" value={slot} onValueChange={(value) => value && onSlot(value)} spacing={2} aria-labelledby={`${id}-slots`} className="flex-wrap">
          {options.pickup.slots.map((s) => (
            <ToggleGroupItem key={s.key} value={s.key} variant="outline" className={cn(chipClass)}>
              {slotLabel(s)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {form.errors.slot ? <p className="mt-1.5 text-[13px] text-destructive">{form.errors.slot}</p> : null}
      </div>
      <div className="grid gap-4 desktop:grid-cols-2">
        <Field name="name" label={t("fields.name")} autoComplete="name" maxLength={80} {...form} />
        <Field name="phone" label={t("fields.pickupPhone")} inputMode="tel" autoComplete="tel" maxLength={32} {...form} />
      </div>
    </div>
  );
}
