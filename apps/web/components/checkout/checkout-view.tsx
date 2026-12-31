"use client";

import type { Checkout, CheckoutOptions, SavedAddress } from "@binah/openapi-client";
import { districtKey, formatCameroonPhone, normalizeCameroonPhone } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@binah/ui/components/command";
import { GlassBar } from "@binah/ui/components/glass-bar";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Popover, PopoverContent, PopoverTrigger } from "@binah/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { TapRow } from "@binah/ui/components/tap-row";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useTrackLoading } from "@/lib/loading";
import { ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { errorText, refusedFields, validationText } from "@/lib/api-errors";
import { useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { eyebrowClass } from "@/components/home/section-head";
import { orderHref } from "@/lib/cart";
import {
  type AddressDraft,
  addressPrice,
  cartKeyOf,
  type DistrictPrice,
  EMPTY_DRAFT,
  firstMode,
  gridSpansCities,
  lowestFee,
  type ModeChoice,
  type OrderInput,
  orderBody,
  placeOrder,
  priceOf,
} from "@/lib/checkout";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { useFormat } from "@/lib/format";
import { ServiceFeeLine } from "@/components/orders/service-fee-line";
import { CopyLanguage, CopyLanguagesLine } from "@/components/catalog/copy-language";

/**
 * `/checkout` (story 07-04, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile): how to
 * receive the books, « Livraison » or « Retrait à la boutique » (story 07-08: two modes, the shop
 * delivers itself), where to deliver (a saved address the shop serves, or a new one whose
 * district comes first and gives its price at once) or when to come, the summary and « Payer ». Every amount is the API's: the page sends
 * the choice and the fee it shows, and a 409 HANDOVER_CHANGED brings the shop's options as they
 * are now. « Payer avec » is epic 08: « Payer » creates the order awaiting payment.
 */

type Errors = Partial<Record<keyof AddressDraft | "slot", string>>;
const chipClass =
  "h-10 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
const blockTitle = "flex items-baseline gap-3.5 font-serif text-[28px] leading-none font-normal text-ink desktop:text-[34px]";
const blockNumber = "font-mono text-[13px] text-muted";


/**
 * The district picked in the combobox: `d:<city>:<district>` for a district the shop names,
 * `rest:<city>` for « Autre quartier de <ville> » (then a free district field); "" before a pick.
 */
type Pick = string;
const namedPick = (city: string, district: string): Pick => `d:${city}:${district}`;
const restPick = (city: string): Pick => `rest:${city}`;

/** The combobox is only worth it when there is a choice: a shop with one « Reste de » zone alone gets the free field. */
const hasPicker = (options: CheckoutOptions) => options.grid.districts.length > 0 || options.grid.rests.length > 1;
const firstPick = (options: CheckoutOptions): Pick => (hasPicker(options) || !options.grid.rests[0] ? "" : restPick(options.grid.rests[0].city));

/** The price of a new address: the named district's, or for « Autre quartier » the typed district's (its zone's when a zone names it). */
function pickPrice(options: CheckoutOptions, pick: Pick, typed: string): DistrictPrice | null {
  if (pick.startsWith("d:")) {
    const found = options.grid.districts.find((d) => namedPick(d.city, d.district) === pick);
    return found ? { zoneId: found.zoneId, delay: found.delay, feeXaf: found.feeXaf } : null;
  }
  if (!pick.startsWith("rest:")) return null;
  const rest = options.grid.rests.find((r) => restPick(r.city) === pick);
  if (!rest) return null;
  return (typed.trim() ? priceOf(options, rest.city, typed) : null) ?? { zoneId: rest.zoneId, delay: rest.delay, feeXaf: rest.feeXaf };
}

type ServedAddress = SavedAddress & { price: DistrictPrice | null };

/** The served addresses first, in their order; then the ones the shop does not deliver. */
const servedFirst = (addresses: ServedAddress[]) => [...addresses.filter((a) => a.price), ...addresses.filter((a) => !a.price)];

export function CheckoutView({ checkout }: { checkout: Checkout }) {
  const format = useFormat();
  const slotLabel = useSlotLabel();
  const t = useTranslations("checkout");
  const tAll = useTranslations();
  const tStates = useTranslations("states");
  const router = useRouter();
  const { openModal } = useOverlays();
  const trackLoading = useTrackLoading();
  const { cart, addresses } = checkout;
  const shop = cart.store?.name ?? "";
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  const [options, setOptions] = useState<CheckoutOptions>(checkout.options!);
  // The server page's options as last seen: a `router.refresh()` (after a 409) hands newer ones (a
  // pause, a new fee), which replace the page's own (review round 2).
  const [seenOptions, setSeenOptions] = useState(checkout.options);
  const [mode, setMode] = useState<ModeChoice | null>(() => firstMode(checkout.options!));
  const last = addresses[0];
  // The addresses the shop serves first, each with its price; the others after, not selectable.
  const served: ServedAddress[] = servedFirst(addresses.map((address) => ({ ...address, price: addressPrice(options, address) })));
  const [savedId, setSavedId] = useState<string>(() => served.find((a) => a.price)?.id ?? "new");
  const [pick, setPick] = useState<Pick>(() => firstPick(checkout.options!));
  const [draft, setDraft] = useState<AddressDraft>(() => ({ ...EMPTY_DRAFT, name: last?.recipientName ?? "", phone: last ? formatCameroonPhone(last.phone) : "" }));

  /**
   * New options (a 409's, or the page's after `router.refresh()`): a picked district or a saved
   * address the new grid no longer prices is let go, so « Payer » never stays silent on a price
   * that is gone (review round 1, P2). The saved address falls back to the first served one.
   */
  function adopt(next: CheckoutOptions) {
    setOptions(next);
    if (pick && !pickPrice(next, pick, draft.district)) {
      setPick(firstPick(next));
      setDraft((d) => ({ ...d, district: "" }));
    }
    const chosen = addresses.find((a) => a.id === savedId);
    if (chosen && !addressPrice(next, chosen)) setSavedId(addresses.find((a) => addressPrice(next, a))?.id ?? "new");
  }
  if (checkout.options !== seenOptions) {
    setSeenOptions(checkout.options);
    if (checkout.options) adopt(checkout.options);
  }
  const [slot, setSlot] = useState<string>(() => checkout.options!.pickup.slots[0]?.key ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  // One key per visit of the checkout (per mount: an order made leaves the page, and the next
  // visit mounts a new view): a retry after a lost answer never makes a second order.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [sheet, setSheet] = useState<"" | "mode" | "address" | "slot">("");

  const saved = savedId === "new" ? undefined : served.find((a) => a.id === savedId && a.price);
  const price = mode?.kind === "delivery" ? (saved ? saved.price : pickPrice(options, pick, draft.district)) : null;
  const fee = mode?.kind === "pickup" ? 0 : (price?.feeXaf ?? null);
  const total = cart.totalBeforeDeliveryXaf + (fee ?? 0);
  const lowest = lowestFee(options);

  function chooseMode(next: ModeChoice) {
    setMode(next);
    setErrors({});
  }

  function choosePick(next: Pick) {
    setPick(next);
    setErrors((e) => ({ ...e, district: undefined }));
    // A named district fills the address's district; « Autre quartier » asks for it.
    const named = options.grid.districts.find((d) => namedPick(d.city, d.district) === next);
    setDraft((d) => ({ ...d, district: named ? named.district : "" }));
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
    if (saved?.price) {
      setErrors({});
      return { mode, price: saved.price, addressId: saved.id };
    }
    need("name");
    need("phone");
    need("addressLine");
    if (!found.phone && !normalizeCameroonPhone(draft.phone)) found.phone = t("errors.phone");
    if (!pick) found.district = t("errors.district");
    else need("district");
    // A district no zone prices any more: said, never a silent « Payer ».
    if (!found.district && !price) found.district = t("errors.district");
    setErrors(found);
    return Object.keys(found).length || !price ? null : { mode, price, address: draft };
  }

  async function pay() {
    const input = check();
    if (!input) {
      // On a phone the form lives in a drawer: open the one holding the first mistake.
      if (window.matchMedia?.("(max-width: 700px)").matches) setSheet(mode?.kind === "pickup" ? "slot" : "address");
      return;
    }
    const body = orderBody(input, idempotencyKey, { booksXaf: cart.booksXaf, serviceFeeXaf: cart.serviceFeeXaf, cartKey: cartKeyOf(cart) });
    setBusy(true);
    const outcome = await trackLoading(placeOrder(body));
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
      adopt(outcome.options);
      // The district's new price shows through the new grid; a mode the shop no longer offers goes.
      const still = mode?.kind === "delivery" ? outcome.options.zones.length > 0 : outcome.options.pickup.slots.length > 0;
      if (!still) setMode(firstMode(outcome.options));
      if (mode?.kind === "pickup" && !outcome.options.pickup.slots.some((s) => s.key === slot)) setSlot(outcome.options.pickup.slots[0]?.key ?? "");
      router.refresh();
    } else if (outcome.error === "cartChanged" || outcome.error === "feeChanged") {
      // A line, a price or the service fee (story 08-03) changed since the page: it reloads the cart and its total, the reader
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
      else {
        toast.error(errorText(tAll, outcome.failure));
        // A body this API cannot read (a page newer than it, mid-deploy): the page reloads from it,
        // and what the reader typed stays (story 15-15).
        router.refresh();
      }
      // Too many attempts (story 14-03): nothing was written, the key stays for the next « Payer ».
    } else if (outcome.error === "rateLimited") toast.error(tStates("rateLimited"));
    else toast.error(t("errors.failed"));
  }

  const paused = options.paused;
  const modeLabel = !mode ? "" : mode.kind === "pickup" ? t("modes.CUSTOMER_PICKUP") : t("modes.SELLER_DELIVERY");
  const fromLabel = lowest === null ? "" : (lowest === 0 ? t("fromFree") : t("from", { fee: format.price(lowest) }));
  const feeLabel = fee === null ? fromLabel : fee === 0 ? t("free") : format.price(fee);
  const payLabel = t("pay", { total: format.price(total) });

  const modes = <ModeOptions options={options} mode={mode} price={mode?.kind === "delivery" ? price : null} onChange={chooseMode} />;
  const where =
    mode?.kind === "delivery" ? (
      <AddressChoice options={options} served={served} savedId={savedId} onSaved={setSavedId} pick={pick} onPick={choosePick} price={saved ? null : price} draft={draft} onDraft={setDraft} errors={errors} />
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
        <CopyLanguagesLine languages={cart.items.map((item) => item.copy.language)} className="text-[14px] text-muted" />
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
            extra={mode ? feeLabel : undefined}
            onClick={() => setSheet("mode")}
          />
          {mode?.kind === "delivery" ? (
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
              <SummaryLine key={item.copy.listingId} title={item.copy.book.title} language={item.copy.language} condition={item.copy.condition} quantity={item.quantity} amount={item.copy.priceXaf * item.quantity} />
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
                  {feeLabel}
                </dd>
              </div>
            ) : null}
            <ServiceFeeLine fee={cart.serviceFeeXaf} />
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
          <p className="mt-3.5 text-[12.5px] text-muted">
            {t.rich("terms", {
              terms: (chunks) => (
                <Link href={routes.legalTerms} target="_blank" className="underline underline-offset-2 hover:text-ink">
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <p className="mt-3 text-[12.5px] text-muted desktop:hidden">{t("holdMobile")}</p>
        </aside>
      </div>

      {!paused && mode ? (
        <GlassBar className="inset-x-3.5 bottom-[calc(96px+env(safe-area-inset-bottom))] rounded-dialog pb-3 desktop:hidden">
          <span className="flex-1">
            <span className="block text-xs text-muted">{t("totalShort")}</span>
            <b className="font-serif text-2xl font-normal">{format.price(total)}</b>
            {cart.serviceFeeXaf > 0 ? <span className="block text-xs text-muted">{tAll("serviceFee.included", { fee: format.price(cart.serviceFeeXaf) })}</span> : null}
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

function SummaryLine({ title, language, condition, quantity, amount }: { title: string; language: string | null; condition: string; quantity: number; amount: number }) {
  const format = useFormat();
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  return (
    <li className="flex items-baseline justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block truncate text-ink">{title}</span>
        <CopyLanguage language={language} beforePaying className="block text-[12.5px] text-muted" />
        <span className="block text-[12.5px] text-muted">{t("line", { condition: tBook(`conditions.${condition}`), count: quantity })}</span>
      </span>
      <span className="font-mono text-ink">{format.price(amount)}</span>
    </li>
  );
}

/**
 * « 01 Comment recevoir vos livres ? »: two rows at most (story 07-08), « Livraison » when the shop
 * has a zone (« dès 1 000 F » until a district is picked, then its fee) and « Retrait à la
 * boutique » when it has a slot.
 */
function ModeOptions({ options, mode, price, onChange }: { options: CheckoutOptions; mode: ModeChoice | null; price: DistrictPrice | null; onChange: (mode: ModeChoice) => void }) {
  const format = useFormat();
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  const slotLabel = useSlotLabel();
  const id = useId();
  const lowest = lowestFee(options);
  const rows = [
    ...(lowest !== null
      ? [
          {
            value: "delivery",
            title: t("modes.SELLER_DELIVERY"),
            hint: price ? tBook(`receive.delays.${price.delay}`) : t("deliveryHint"),
            price: price ? (price.feeXaf === 0 ? t("free") : format.price(price.feeXaf)) : (lowest === 0 ? t("fromFree") : t("from", { fee: format.price(lowest) })),
          },
        ]
      : []),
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
    <RadioGroup value={mode?.kind ?? ""} onValueChange={(value) => onChange({ kind: value === "pickup" ? "pickup" : "delivery" })} aria-label={t("how")} className="gap-0 border-t border-line">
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
          <span data-slot="mode-price" className="font-mono text-[15px] whitespace-nowrap text-ink">
            {row.price}
          </span>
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

/**
 * « 02 Où vous livrer ? »: the saved addresses first, each with its price, or « La boutique ne
 * livre pas à <quartier> » and not selectable; then a new address whose district comes first
 * (story 07-08), its price shown at once, then who receives it and where.
 */
function AddressChoice({
  options,
  served,
  savedId,
  onSaved,
  pick,
  onPick,
  price,
  ...form
}: DraftProps & {
  options: CheckoutOptions;
  served: ServedAddress[];
  savedId: string;
  onSaved: (id: string) => void;
  pick: Pick;
  onPick: (pick: Pick) => void;
  price: DistrictPrice | null;
}) {
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  const format = useFormat();
  const id = useId();
  const { errors } = form;
  const anyServed = served.some((a) => a.price);
  const isNew = savedId === "new" || !anyServed;
  const picker = hasPicker(options);
  return (
    <div className="flex flex-col gap-5">
      {served.length ? (
        <RadioGroup value={isNew ? "new" : savedId} onValueChange={onSaved} aria-label={t("saved")} className="gap-0 border-t border-line">
          {served.map((address) => (
            <Label
              key={address.id}
              htmlFor={`${id}-${address.id}`}
              data-served={address.price ? undefined : "false"}
              className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-line py-3.5 font-normal data-[served=false]:cursor-not-allowed data-[served=false]:opacity-60"
            >
              <RadioGroupItem id={`${id}-${address.id}`} value={address.id} disabled={!address.price} />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">
                  {address.label} · {address.district}
                </span>
                <span className="block text-[13px] text-muted">
                  {address.price
                    ? `${address.addressLine}${address.landmark ? `, ${address.landmark}` : ""} · ${address.recipientName} · ${formatCameroonPhone(address.phone)}`
                    : t("notServed", { district: address.district })}
                </span>
              </span>
              <span className="font-mono text-[14px] whitespace-nowrap text-ink">
                {address.price ? (address.price.feeXaf === 0 ? t("free") : format.price(address.price.feeXaf)) : null}
              </span>
            </Label>
          ))}
          <Label htmlFor={`${id}-new`} className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-semibold text-ink">
            <RadioGroupItem id={`${id}-new`} value="new" />
            {t("newAddress")}
          </Label>
        </RadioGroup>
      ) : null}
      {isNew ? (
        <div data-slot="address-form" className="flex flex-col gap-4">
          {picker ? (
            <div>
              <p id={`${id}-districts`} className="mb-2 text-[13px] text-ink-2">
                {t("fields.district")}
              </p>
              <DistrictPicker options={options} pick={pick} onPick={onPick} labelledBy={`${id}-districts`} invalid={!!errors.district && !pick} />
              {errors.district && !pick ? <p className="mt-1.5 text-[13px] text-destructive">{errors.district}</p> : null}
            </div>
          ) : null}
          {pick.startsWith("rest:") ? <Field name="district" label={picker ? t("fields.otherDistrict") : t("fields.district")} maxLength={40} {...form} /> : null}
          {price ? (
            <p data-slot="district-price" className="flex items-baseline justify-between gap-4 rounded-tile bg-mist px-4 py-3 text-[14px] text-ink-2">
              <span>{tBook(`receive.delays.${price.delay}`)}</span>
              <span className="font-mono text-ink">{price.feeXaf === 0 ? t("free") : format.price(price.feeXaf)}</span>
            </p>
          ) : null}
          <div className="grid gap-4 desktop:grid-cols-2">
            <Field name="name" label={t("fields.name")} autoComplete="name" maxLength={80} {...form} />
            <Field name="phone" label={t("fields.phone")} inputMode="tel" autoComplete="tel" maxLength={32} {...form} />
          </div>
          <Field name="addressLine" label={t("fields.addressLine")} autoComplete="street-address" maxLength={120} {...form} />
          <Field name="landmark" label={t("fields.landmark")} maxLength={160} {...form} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The district combobox (shadcn `Command` in a `Popover`): the shop's named districts with their
 * delay and fee, sorted by name, then « Autre quartier de <ville> » for each « Reste de » zone.
 * The search ignores case and accents, as the API does.
 */
function DistrictPicker({ options, pick, onPick, labelledBy, invalid }: { options: CheckoutOptions; pick: Pick; onPick: (pick: Pick) => void; labelledBy: string; invalid: boolean }) {
  const t = useTranslations("checkout");
  const tBook = useTranslations("book");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const cityName = (city: string) => t(`cities.${city}`);
  const format = useFormat();
  const fee = (feeXaf: number) => (feeXaf === 0 ? t("free") : format.price(feeXaf));
  const manyCities = gridSpansCities(options.grid);
  const place = (d: { district: string; city: string }) => (manyCities ? tBook("receive.districtInCity", { district: d.district, city: cityName(d.city) }) : d.district);
  const named = options.grid.districts.find((d) => namedPick(d.city, d.district) === pick);
  const rest = options.grid.rests.find((r) => restPick(r.city) === pick);
  const chosen = named ? place(named) : rest ? t("otherDistrict", { city: cityName(rest.city) }) : "";
  const choose = (next: Pick) => {
    onPick(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-labelledby={labelledBy}
          aria-invalid={invalid || undefined}
          className="h-12 w-full justify-between rounded-tile border-line bg-surface px-4 text-[15px] font-normal text-ink aria-invalid:border-destructive"
        >
          <span className={cn("truncate", !chosen && "text-muted")}>{chosen || t("pickDistrict")}</span>
          <ChevronDownIcon aria-hidden="true" className="size-4 text-muted" />
        </Button>
      </PopoverTrigger>
      <PopoverContent id={listId} align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command filter={(value, search, keywords) => (districtKey([value, ...(keywords ?? [])].join(" ")).includes(districtKey(search)) ? 1 : 0)}>
          <CommandInput placeholder={t("searchDistrict")} />
          <CommandList>
            <CommandEmpty>{t("noDistrict")}</CommandEmpty>
            <CommandGroup>
              {options.grid.districts.map((d) => (
                <CommandItem key={namedPick(d.city, d.district)} value={namedPick(d.city, d.district)} keywords={[d.district]} data-checked={pick === namedPick(d.city, d.district)} onSelect={choose}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ink">{place(d)}</span>
                    <span className="block text-[12.5px] text-muted">{tBook(`receive.delays.${d.delay}`)}</span>
                  </span>
                  <span className="font-mono text-ink">{fee(d.feeXaf)}</span>
                </CommandItem>
              ))}
              {options.grid.rests.map((r) => (
                <CommandItem
                  key={restPick(r.city)}
                  value={restPick(r.city)}
                  keywords={[t("otherDistrict", { city: cityName(r.city) })]}
                  data-checked={pick === restPick(r.city)}
                  onSelect={choose}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-ink">{t("otherDistrict", { city: cityName(r.city) })}</span>
                    <span className="block text-[12.5px] text-muted">{tBook(`receive.delays.${r.delay}`)}</span>
                  </span>
                  <span className="font-mono text-ink">{fee(r.feeXaf)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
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
