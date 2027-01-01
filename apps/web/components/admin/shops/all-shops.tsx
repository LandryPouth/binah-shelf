"use client";

import type { AdminShop, PayablePayoutNumber } from "@binah/openapi-client";
import { SHOP_SUSPENSION_RULES } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { EmptyState, ErrorState } from "@binah/ui/components/states";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { blockPayoutNumber, fetchPayableNumbers, PAYOUT_REASON_MAX, payoutReasonFits } from "@/lib/admin-payouts";
import { fetchAdminShops, reinstateShop, type ShopListFilter, suspendShop, suspensionReasonFits } from "@/lib/admin-shops";
import { unbroken, useFormat } from "@/lib/format";
import { deskFilter } from "../desk";
import { actionClass, kindClass } from "../desk-row";

/** A chip of the board (`.chip`, `.chip.on`), as the queue's. */
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
/** A row: name and place, owner and copies, status, the action; one column on a phone. */
const rowClass = "grid grid-cols-[minmax(0,1fr)] gap-2 border-b border-line px-1 py-5 wide:grid-cols-[minmax(0,1fr)_220px_200px_150px] wide:items-center wide:gap-6";
/** Typing waits this long before the list is read again. */
const SEARCH_DELAY_MS = 250;

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; items: AdminShop[]; nextCursor: string | null };
type Asking = { shop: AdminShop; action: "suspend" | "reinstate" };
type Blocking = { shop: AdminShop; number: PayablePayoutNumber };

/**
 * « Toutes les boutiques » under the queue of `/admin?kind=shops` (story 10-03): a search, the
 * chips « Validées · Suspendues » (none chosen: both), one row per shop with « Suspendre » or
 * « Réactiver ». Each asks for a reason in an AlertOverlay (a bottom drawer on a phone, a centred
 * dialog on desktop); the outcome is a toast and the list read again. Under a shop's row, its
 * payout numbers paid or about to be (story 08-05), each with « Bloquer le numéro », which asks a
 * reason too. Everything comes from `@Roles('ADMIN')` routes with the admin's cookies.
 */
export function AllShops({ cityNames }: { cityNames: Record<string, string> }) {
  const t = useTranslations("adminDesk.shops");
  const shown = deskFilter(useSearchParams().get("kind")) === "shops";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ShopListFilter>({ q: "", status: null });
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [blocking, setBlocking] = useState<Blocking | null>(null);
  const [payable, setPayable] = useState<PayablePayoutNumber[]>([]);
  const searchId = useId();
  // Each read of the list (a new filter, a page more) takes the next number; an answer whose number
  // is no longer the latest is dropped, so a slow older answer never replaces a newer one (review 10-03 P3).
  const latest = useRef(0);
  const router = useRouter();
  // `read` stays the same function across renders (its effect reads the list once per filter): the router through a ref.
  const refreshRef = useRef(() => router.refresh());
  useEffect(() => {
    refreshRef.current = () => router.refresh();
  }, [router]);

  const read = useCallback(async (next: ShopListFilter) => {
    const asked = ++latest.current;
    setMore(false);
    setLoad({ kind: "loading" });
    setPayable([]);
    const outcome = await fetchAdminShops(next);
    if (asked !== latest.current) return;
    // The gate refused (story 10-07): a refresh brings the code screen or the 404 back in place of the guichet.
    if (!outcome.ok && outcome.error === "signedOut") return refreshRef.current();
    setLoad(outcome.ok ? { kind: "ready", items: outcome.list.items, nextCursor: outcome.list.nextCursor } : { kind: "failed" });
  }, []);

  useEffect(() => {
    if (shown) void read(filter);
  }, [shown, filter, read]);

  // The numbers of the shops listed, read once the list is there (and again with each new one).
  const items = load.kind === "ready" ? load.items : null;
  const unread = t("payout.errors.read");
  useEffect(() => {
    if (!items?.length) return;
    let live = true;
    void fetchPayableNumbers(items.map((shop) => shop.id)).then((outcome) => {
      if (!live) return;
      if (outcome.ok) setPayable(outcome.items);
      else if (outcome.error === "refused") refreshRef.current();
      // Never silent: a row without a number would read as « nothing to block ».
      else toast.error(unread);
    });
    return () => {
      live = false;
    };
  }, [items, unread]);

  // The search is read after a short pause in typing, not at each key.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((current) => (current.q === query ? current : { ...current, q: query })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  async function readMore() {
    if (load.kind !== "ready" || !load.nextCursor || more) return;
    const asked = ++latest.current;
    setMore(true);
    const outcome = await fetchAdminShops(filter, load.nextCursor);
    // The filter changed meanwhile: this page belongs to the old list.
    if (asked !== latest.current) return;
    setMore(false);
    if (outcome.ok) setLoad({ kind: "ready", items: [...load.items, ...outcome.list.items], nextCursor: outcome.list.nextCursor });
    else if (outcome.error === "signedOut") router.refresh();
    else toast.error(t("errors.failed"));
  }

  if (!shown) return null;

  return (
    <section aria-labelledby="all-shops-title" className="mt-12 desktop:mt-16">
      <h2 id="all-shops-title" className="font-serif text-[30px] leading-[1.1] font-normal text-ink">
        {t("title")}
      </h2>
      <div className="mt-4 flex flex-col gap-3 wide:flex-row wide:items-center">
        <Label htmlFor={searchId} className="sr-only">
          {t("search")}
        </Label>
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder={t("searchPlaceholder")}
          maxLength={80}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink wide:max-w-[360px]"
        />
        <ToggleGroup
          type="single"
          value={filter.status ?? ""}
          onValueChange={(value) => setFilter((current) => ({ ...current, status: value === "approved" || value === "suspended" ? value : null }))}
          spacing={2}
          aria-label={t("filters")}
          className="flex-wrap"
        >
          <ToggleGroupItem value="approved" variant="outline" className={chipClass}>
            {t("approved")}
          </ToggleGroupItem>
          <ToggleGroupItem value="suspended" variant="outline" className={chipClass}>
            {t("suspended")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="mt-5" aria-busy={load.kind === "loading" || undefined}>
        {load.kind === "loading" ? (
          <p role="status" className="border-t-2 border-ink py-6 text-muted">
            {t("loading")}
          </p>
        ) : load.kind === "failed" ? (
          <ErrorState
            level={2}
            label={t("failed.label")}
            title={t("failed.title")}
            description={t("failed.description")}
            retry={{ label: t("failed.retry"), onClick: () => void read(filter) }}
          />
        ) : load.items.length === 0 ? (
          filter.q || filter.status ? (
            <EmptyState level={2} label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />
          ) : (
            <EmptyState level={2} label={t("none.label")} title={t("none.title")} description={t("none.description")} />
          )
        ) : (
          <>
            <ul className="border-t-2 border-ink">
              {load.items.map((shop) => (
                <ShopRow
                  key={shop.id}
                  shop={shop}
                  cityNames={cityNames}
                  numbers={payable.filter((number) => number.storeId === shop.id)}
                  onAsk={(action) => setAsking({ shop, action })}
                  onBlock={(number) => setBlocking({ shop, number })}
                />
              ))}
            </ul>
            {load.nextCursor ? (
              <Button type="button" variant="outline" className="mt-5 h-11 px-5 text-[14px]" disabled={more} aria-busy={more || undefined} onClick={readMore}>
                {t("more")}
              </Button>
            ) : null}
          </>
        )}
      </div>
      {asking ? (
        <ReasonOverlay
          key={`${asking.shop.id}-${asking.action}`}
          asking={asking}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            void read(filter);
          }}
        />
      ) : null}
      {blocking ? (
        <BlockOverlay
          key={blocking.number.id}
          blocking={blocking}
          onClose={() => setBlocking(null)}
          onDone={() => {
            setBlocking(null);
            void read(filter);
          }}
        />
      ) : null}
    </section>
  );
}

function ShopRow({
  shop,
  cityNames,
  numbers,
  onAsk,
  onBlock,
}: {
  shop: AdminShop;
  cityNames: Record<string, string>;
  numbers: PayablePayoutNumber[];
  onAsk: (action: Asking["action"]) => void;
  onBlock: (number: PayablePayoutNumber) => void;
}) {
  const t = useTranslations("adminDesk.shops.row");
  const format = useFormat();
  const suspended = shop.status === "SUSPENDED";
  return (
    <li className={rowClass} data-admin-shop={shop.id}>
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{shop.name}</span>
        <span className="mt-1 block text-[13.5px] text-muted">{t("place", { district: shop.district, city: cityNames[shop.city] ?? shop.city })}</span>
      </span>
      <span className="text-[13.5px] text-ink-2">
        <span className="block">{shop.owner ? t("owner", { owner: shop.owner }) : t("noOwner")}</span>
        <span className="block text-muted">{t("copies", { count: shop.publishedCount })}</span>
      </span>
      <span className={suspended ? `${kindClass} text-danger` : `${kindClass} text-muted`}>
        {suspended && shop.suspendedAt ? t("suspendedSince", { date: format.dayMonth(shop.suspendedAt) }) : t("approved")}
      </span>
      <span className="flex wide:justify-end">
        <Button
          type="button"
          variant={suspended ? "ink" : "outline"}
          className={actionClass}
          aria-label={suspended ? t("reinstateNamed", { name: shop.name }) : t("suspendNamed", { name: shop.name })}
          onClick={() => onAsk(suspended ? "reinstate" : "suspend")}
        >
          {suspended ? t("reinstate") : t("suspend")}
        </Button>
      </span>
      {numbers.map((number) => (
        <PayoutLine key={number.id} shop={shop.name} suspended={suspended} number={number} onBlock={() => onBlock(number)} />
      ))}
    </li>
  );
}

/** A payout number of the shop, paid or about to be (masked), and « Bloquer le numéro ». A suspended shop is paid nothing. */
function PayoutLine({ shop, suspended, number, onBlock }: { shop: string; suspended: boolean; number: PayablePayoutNumber; onBlock: () => void }) {
  const t = useTranslations("adminDesk.shops.payout");
  const payouts = useTranslations("adminDesk.payouts");
  const format = useFormat();
  const values = { operator: payouts(`operators.${number.operator}`), number: unbroken(number.phoneMasked) };
  return (
    <span className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 wide:col-span-4" data-payout-number={number.id}>
      <span className="min-w-0 text-[13.5px] break-words text-ink-2">
        {number.status === "ACTIVE" ? (suspended ? t("suspended", values) : t("active", values)) : t("scheduled", { ...values, date: format.date(number.activeFrom) })}
        {number.holderName ? ` · ${number.holderName}` : null}
      </span>
      <Button type="button" variant="outline" className={actionClass} aria-label={t("blockNamed", { number: number.phoneMasked, shop })} onClick={onBlock}>
        {t("block")}
      </Button>
    </span>
  );
}

/** « Bloquer ce numéro ? »: what it does, the reason (10 to 500 characters, the shop reads it), then the block. */
function BlockOverlay({ blocking, onClose, onDone }: { blocking: Blocking; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("adminDesk.shops");
  const payouts = useTranslations("adminDesk.payouts");
  const router = useRouter();
  const { shop, number } = blocking;
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  async function send() {
    const outcome = await blockPayoutNumber(number.id, reason);
    if (outcome.ok) toast.success(t("payout.blockedToast", { shop: shop.name }));
    else if (outcome.error === "refused") router.refresh();
    else toast[outcome.error === "moved" ? "info" : "error"](t(`payout.errors.${outcome.error}`));
    onDone();
  }

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={t("payout.title")}
      description={t("payout.description", { number: unbroken(number.phoneMasked) })}
      cancelLabel={t("cancel")}
      confirmLabel={t("payout.confirm")}
      destructive
      onConfirm={() => {
        if (!payoutReasonFits(reason)) {
          setShort(true);
          field.current?.focus();
          return false;
        }
        void send();
        return true;
      }}
    >
      <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
        {t("reason")}
      </Label>
      <Textarea
        ref={field}
        id={`${id}-reason`}
        value={reason}
        maxLength={PAYOUT_REASON_MAX}
        rows={3}
        aria-invalid={short || undefined}
        aria-describedby={short ? `${id}-short` : undefined}
        onChange={(event) => {
          setReason(event.target.value);
          setShort(false);
        }}
        className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
      />
      {short ? (
        <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
          {payouts("reasonShort")}
        </p>
      ) : null}
    </AlertOverlay>
  );
}

/** The reason asked before suspending or reinstating: said under the field when too short, the overlay stays open. */
function ReasonOverlay({ asking, onClose, onDone }: { asking: Asking; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("adminDesk.shops");
  const router = useRouter();
  const { shop, action } = asking;
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const suspending = action === "suspend";

  async function send() {
    const outcome = suspending ? await suspendShop(shop.id, reason) : await reinstateShop(shop.id, reason);
    if (outcome.ok) toast.success(suspending ? t("suspendedToast", { name: shop.name }) : t("reinstatedToast", { name: shop.name }));
    // The gate refused (story 10-07): a refresh brings the code screen or the 404 back.
    else if (outcome.error === "signedOut") router.refresh();
    else toast[outcome.error === "failed" ? "error" : "info"](t(`errors.${outcome.error}`));
    onDone();
  }

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={suspending ? t("suspendAsk.title", { name: shop.name }) : t("reinstateAsk.title", { name: shop.name })}
      description={suspending ? t("suspendAsk.description") : t("reinstateAsk.description")}
      cancelLabel={t("cancel")}
      confirmLabel={suspending ? t("row.suspend") : t("row.reinstate")}
      destructive={suspending}
      onConfirm={() => {
        if (!suspensionReasonFits(reason)) {
          setShort(true);
          field.current?.focus();
          return false;
        }
        void send();
        return true;
      }}
    >
      <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
        {t("reason")}
      </Label>
      <Textarea
        ref={field}
        id={`${id}-reason`}
        value={reason}
        maxLength={SHOP_SUSPENSION_RULES.reasonMax}
        rows={3}
        aria-invalid={short || undefined}
        aria-describedby={`${id}-hint${short ? ` ${id}-short` : ""}`}
        onChange={(event) => {
          setReason(event.target.value);
          setShort(false);
        }}
        className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
      />
      <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
        {t("reasonHint", { min: SHOP_SUSPENSION_RULES.reasonMin, max: SHOP_SUSPENSION_RULES.reasonMax })}
      </p>
      {short ? (
        <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
          {t("reasonShort", { min: SHOP_SUSPENSION_RULES.reasonMin })}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
