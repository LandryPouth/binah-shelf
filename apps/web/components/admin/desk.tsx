"use client";

import type { CallbackRequest, QueuedShop, QueuedStoreChange } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { cn } from "@binah/ui/lib/utils";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { markCallbackDone } from "@/lib/admin-shops";
import { ApplicationDetail } from "./application-detail";
import { ChangeRequestDetail } from "./change-request-detail";

export type DeskFilter = "all" | "shops";

/** A chip of the board (`.chip`, `.chip.on`): outlined, ink when chosen. */
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
/** A row of board Admin-guichet (`.q`): kind and wait, what it is, what is checked, the actions; one column on a phone. */
const rowClass = "grid grid-cols-[minmax(0,1fr)] gap-3 border-b border-line px-1 py-5 wide:grid-cols-[150px_minmax(0,1fr)_190px_210px] wide:items-center wide:gap-6";
const kindClass = "font-mono text-[11.5px] font-medium tracking-[0.05em] uppercase";
const actionClass = "h-11 px-4 text-[14px]";
/** Past a day, the wait is shown in the accent: it is late (board: « depuis 31 h »). */
const LATE_MS = 24 * 60 * 60 * 1000;

/** « depuis 31 h »: minutes under an hour, hours under three days, then days. */
function useWait(now: number) {
  const t = useTranslations("adminDesk.wait");
  return (since: string | null) => {
    const ms = Math.max(0, now - (since ? Date.parse(since) : now));
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 60) return { label: t("minutes", { count: minutes }), late: false };
    const hours = Math.floor(minutes / 60);
    if (hours < 72) return { label: t("hours", { count: hours }), late: ms > LATE_MS };
    return { label: t("days", { count: Math.floor(hours / 24) }), late: true };
  };
}

/**
 * The guichet's queue (story 03-04, boards Admin-guichet and Admin-guichet-mobile): the chips
 * « Tout · N » and « Boutiques · N », then one row per shop waiting (oldest first) and per
 * callback requested, and per storefront change request (story 03-07: « Modification · <shop> »).
 * « Vérifier » opens the application's or the request's detail, where the admin decides.
 * The filter is the URL's `?kind=shops`, so the bar's « Boutiques », the chips and the list
 * always agree (review P2-2). `now` comes from the server, so the waits read the same on both
 * sides of hydration.
 */
export function Desk({
  shops,
  changes = [],
  callbacks,
  now,
  cityNames,
}: {
  shops: QueuedShop[];
  /** The storefronts' change requests waiting (story 03-07), oldest first; shown under « Boutiques » too. */
  changes?: QueuedStoreChange[];
  callbacks: CallbackRequest[];
  now: string;
  cityNames: Record<string, string>;
}) {
  const t = useTranslations("adminDesk");
  const router = useRouter();
  const pathname = usePathname();
  const filter: DeskFilter = useSearchParams().get("kind") === "shops" ? "shops" : "all";
  const [openId, setOpenId] = useState<string | null>(null);
  const [openChange, setOpenChange] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const focusNext = useRef<HTMLElement | null>(null);
  const wait = useWait(Date.parse(now));
  const shopCount = shops.length + changes.length;
  const total = shopCount + callbacks.length;
  const open = shops.find((shop) => shop.id === openId) ?? null;
  const change = changes.find((row) => row.id === openChange) ?? null;
  const listed = rows(shops, changes, filter === "all" ? callbacks : []);

  // The detail is gone (closed or decided): focus goes where `focusNext` says, never to <body>.
  useEffect(() => {
    if (openId !== null || openChange !== null || !focusNext.current) return;
    focusNext.current.focus();
    focusNext.current = null;
  }, [openId, openChange]);

  function openDetail(id: string, button: HTMLElement) {
    opener.current = button;
    setOpenId(id);
  }

  function openChangeDetail(id: string, button: HTMLElement) {
    opener.current = button;
    setOpenChange(id);
  }

  /** Closed without a decision: back to the row's button. */
  function closeDetail() {
    focusNext.current = opener.current?.isConnected ? opener.current : document.getElementById("desk-title");
    setOpenId(null);
    setOpenChange(null);
  }

  /** Decided (or decided elsewhere): the row leaves; focus goes to the next row's button, else the heading. */
  function decided() {
    const next = opener.current?.closest("li")?.nextElementSibling?.querySelector<HTMLElement>("a, button");
    focusNext.current = next ?? document.getElementById("desk-title");
    setOpenId(null);
    setOpenChange(null);
    router.refresh();
  }

  function choose(value: string) {
    if (!value) return;
    router.replace(value === "shops" ? `${pathname}?kind=shops` : pathname, { scroll: false });
  }

  if (total === 0)
    return <EmptyState level={2} label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />;

  return (
    <>
      <ToggleGroup type="single" value={filter} onValueChange={choose} spacing={2} aria-label={t("filters.label")} className="mb-3.5 flex-wrap">
        <ToggleGroupItem value="all" variant="outline" className={chipClass}>
          {t("filters.all", { count: total })}
        </ToggleGroupItem>
        <ToggleGroupItem value="shops" variant="outline" className={chipClass}>
          {t("filters.shops", { count: shopCount })}
        </ToggleGroupItem>
      </ToggleGroup>
      {listed.length === 0 ? (
        <EmptyState level={2} label={t("empty.shops.label")} title={t("empty.shops.title")} description={t("empty.shops.description")} />
      ) : (
        <ul id="queue" className="border-t-2 border-ink">
          {listed.map((row) =>
            row.kind === "shop" ? (
              <ShopRow key={row.shop.id} shop={row.shop} wait={wait(row.shop.submittedAt)} onOpen={(button) => openDetail(row.shop.id, button)} />
            ) : row.kind === "change" ? (
              <ChangeRow key={row.change.id} change={row.change} wait={wait(row.change.createdAt)} onOpen={(button) => openChangeDetail(row.change.id, button)} />
            ) : (
              <CallbackRow key={row.callback.id} callback={row.callback} wait={wait(row.callback.requestedAt)} />
            ),
          )}
        </ul>
      )}
      {open ? <ApplicationDetail key={open.id} shop={open} cityNames={cityNames} onClose={closeDetail} onDecided={decided} /> : null}
      {change ? <ChangeRequestDetail key={change.id} change={change} cityNames={cityNames} onClose={closeDetail} onDecided={decided} /> : null}
    </>
  );
}

type Wait = { label: string; late: boolean };
type Row =
  | { kind: "shop"; shop: QueuedShop; at: number }
  | { kind: "change"; change: QueuedStoreChange; at: number }
  | { kind: "callback"; callback: CallbackRequest; at: number };

/** Shops, change requests and callbacks in one queue, the oldest first (each list already comes sorted). */
function rows(shops: QueuedShop[], changes: QueuedStoreChange[], callbacks: CallbackRequest[]): Row[] {
  return [
    ...shops.map((shop): Row => ({ kind: "shop", shop, at: shop.submittedAt ? Date.parse(shop.submittedAt) : 0 })),
    ...changes.map((change): Row => ({ kind: "change", change, at: Date.parse(change.createdAt) })),
    ...callbacks.map((callback): Row => ({ kind: "callback", callback, at: Date.parse(callback.requestedAt) })),
  ].sort((a, b) => a.at - b.at);
}

function KindAndWait({ kind, wait, className }: { kind: string; wait: Wait; className: string }) {
  return (
    <span>
      <span className={cn(kindClass, className)}>{kind}</span>
      <span className={cn("mt-1.5 block font-mono text-[13px] font-medium", wait.late ? "text-accent-strong" : "text-muted")}>{wait.label}</span>
    </span>
  );
}

/** A shop waiting: its name and district, its kind, the checks line; « Vérifier » (or « Voir » on one's own). */
function ShopRow({ shop, wait, onOpen }: { shop: QueuedShop; wait: Wait; onOpen: (button: HTMLElement) => void }) {
  const t = useTranslations("adminDesk.row");
  const checks = [
    ...(shop.phoneVerified ? [t("phoneVerified")] : []),
    ...shop.checks.map(({ check, seen }) => t(`checks.${check}.${seen ? "seen" : "todo"}`)),
  ];
  return (
    <li className={rowClass} data-shop-row={shop.id}>
      <KindAndWait kind={t("kind")} wait={wait} className="text-phase2" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{t("title", { name: shop.name, district: shop.district })}</span>
        <span className="mt-1 block text-[13.5px] text-muted">
          {shop.ownerDeleted ? `${t("ownerDeleted")} · ` : ""}
          {t(`activityTypes.${shop.activityType ?? "none"}`)}
        </span>
        {shop.ownedByYou ? <span className="mt-1.5 block text-[13.5px] font-medium text-accent-strong">{t("own")}</span> : null}
      </span>
      <span className="text-[13.5px] text-ink-2">{checks.join(" · ")}</span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        <Button
          type="button"
          variant={shop.ownedByYou ? "outline" : "ink"}
          className={actionClass}
          aria-label={shop.ownedByYou ? t("viewNamed", { name: shop.name }) : t("verifyNamed", { name: shop.name })}
          onClick={(event) => onOpen(event.currentTarget)}
        >
          {shop.ownedByYou ? t("view") : t("verify")}
        </Button>
      </span>
    </li>
  );
}

/** « Modification · <shop> » (story 03-07): the fields it changes; « Vérifier » (or « Voir » on one's own shop). */
function ChangeRow({ change, wait, onOpen }: { change: QueuedStoreChange; wait: Wait; onOpen: (button: HTMLElement) => void }) {
  const t = useTranslations("adminDesk.change");
  const row = useTranslations("adminDesk.row");
  return (
    <li className={rowClass} data-change-row={change.id}>
      <KindAndWait kind={t("kind")} wait={wait} className="text-accent-strong" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{t("title", { name: change.store.name })}</span>
        <span className="mt-1 block text-[13.5px] text-muted">{change.store.district}</span>
        {change.ownedByYou ? <span className="mt-1.5 block text-[13.5px] font-medium text-accent-strong">{t("own")}</span> : null}
      </span>
      <span className="text-[13.5px] text-ink-2">{t("fields", { fields: change.fields.map((field) => t(`fieldNames.${field}`)).join(", ") })}</span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        <Button
          type="button"
          variant={change.ownedByYou ? "outline" : "ink"}
          className={actionClass}
          aria-label={change.ownedByYou ? t("viewNamed", { name: change.store.name }) : t("verifyNamed", { name: change.store.name })}
          onClick={(event) => onOpen(event.currentTarget)}
        >
          {change.ownedByYou ? row("view") : row("verify")}
        </Button>
      </span>
    </li>
  );
}

/** « Rappel demandé »: « Appeler » dials the full number, « Fait » closes it (journaled with the admin). */
function CallbackRow({ callback, wait }: { callback: CallbackRequest; wait: Wait }) {
  const t = useTranslations("adminDesk");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const row = useRef<HTMLLIElement>(null);

  async function done() {
    if (pending) return;
    setPending(true);
    const outcome = await markCallbackDone(callback.id);
    setPending(false);
    if (outcome.ok) toast.success(t("callback.doneToast", { name: callback.name }));
    else toast[outcome.error === "closed" ? "info" : "error"](t(`errors.${outcome.error}`));
    // The row leaves the list: focus goes to the queue's next row, else to the page's heading.
    const next = row.current?.nextElementSibling?.querySelector<HTMLElement>("a, button") ?? document.getElementById("desk-title");
    router.refresh();
    next?.focus();
  }

  return (
    <li ref={row} className={rowClass} data-callback-row={callback.id}>
      <KindAndWait kind={t("callback.kind")} wait={wait} className="text-accent" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] text-ink">{t("callback.title", { phone: callback.phoneMasked })}</span>
        <span className="mt-1 block text-[13.5px] break-words text-muted">{t("callback.detail", { name: callback.name })}</span>
      </span>
      <span className="font-mono text-[13.5px] text-ink-2">{formatCameroonPhone(callback.phone)}</span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        <a
          href={`tel:${callback.phone}`}
          aria-label={t("callback.callNamed", { phone: formatCameroonPhone(callback.phone) })}
          className="inline-flex h-11 items-center rounded-button bg-ink px-4 text-[14px] font-medium whitespace-nowrap text-paper no-underline hover:bg-ink-2 hover:text-paper focus-visible:ring-3 focus-visible:ring-accent/50 focus-visible:outline-none"
        >
          {t("callback.call")}
        </a>
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={pending}
          aria-busy={pending || undefined}
          aria-label={t("callback.doneNamed", { name: callback.name })}
          onClick={done}
        >
          {t("callback.done")}
        </Button>
      </span>
    </li>
  );
}
