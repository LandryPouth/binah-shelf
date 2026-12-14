"use client";

import type { CallbackRequest, QueuedShop } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { markCallbackDone } from "@/lib/admin-shops";
import { ApplicationDetail } from "./application-detail";
import { actionClass, chipClass, KindAndWait, rowClass, useWait, type Wait } from "./desk-row";

export type DeskFilter = "all" | "shops";

/** The filter the URL's `?kind=` names (the bar's « Boutiques »). */
export function deskFilter(kind: string | null): DeskFilter {
  return kind === "shops" ? kind : "all";
}

/**
 * The guichet's queue (story 03-04, boards Admin-guichet and Admin-guichet-mobile): the chips
 * « Tout · N » and « Boutiques · N », then one row per shop waiting (oldest first) and per
 * callback requested. Storefront changes go online at once (story 04-11) and book sheets are
 * not reviewed (story 04-08): no row for either. « Vérifier » opens the application's detail,
 * where the admin decides. The filter is the URL's `?kind=shops`, so the bar's links, the chips and the list
 * always agree (review P2-2). `now` comes from the server, so the waits read the same on both
 * sides of hydration.
 */
export function Desk({
  shops,
  callbacks,
  now,
  cityNames,
}: {
  shops: QueuedShop[];
  callbacks: CallbackRequest[];
  now: string;
  cityNames: Record<string, string>;
}) {
  const t = useTranslations("adminDesk");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const filter = deskFilter(search.get("kind"));
  // `?shop=<id>`: a shop named in « Journal » (story 10-02) opens its detail when it still waits here.
  const linked = search.get("shop");
  const [openId, setOpenId] = useState<string | null>(() => (linked && shops.some((shop) => shop.id === linked) ? linked : null));
  const opener = useRef<HTMLElement | null>(null);
  const focusNext = useRef<HTMLElement | null>(null);
  const wait = useWait(Date.parse(now));
  const shopCount = shops.length;
  const total = shopCount + callbacks.length;
  const open = shops.find((shop) => shop.id === openId) ?? null;
  const listed = rows(shops, filter === "all" ? callbacks : []);

  // `?shop=` naming a shop the queue does not hold (decided meanwhile, or past the queue's cap): said, and
  // the address drops it, rather than a link that opens nothing (review 1, P3).
  const missing = linked !== null && !shops.some((shop) => shop.id === linked) ? linked : null;
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (missing === null || told.current === missing) return;
    told.current = missing;
    toast.info(t("linkedGone"));
    router.replace(filter === "all" ? pathname : `${pathname}?kind=${filter}`, { scroll: false });
  }, [missing, filter, pathname, router, t]);

  // The detail is gone (closed or decided): focus goes where `focusNext` says, never to <body>.
  useEffect(() => {
    if (openId !== null || !focusNext.current) return;
    focusNext.current.focus();
    focusNext.current = null;
  }, [openId]);

  function openDetail(id: string, button: HTMLElement) {
    opener.current = button;
    setOpenId(id);
  }

  /** Closed without a decision: back to the row's button. */
  function closeDetail() {
    focusNext.current = opener.current?.isConnected ? opener.current : document.getElementById("desk-title");
    setOpenId(null);
    forgetLinked();
  }

  /** The detail a journal link opened is closed: the address no longer names it (back and reload stay on the queue). */
  function forgetLinked() {
    if (!linked) return;
    router.replace(filter === "all" ? pathname : `${pathname}?kind=${filter}`, { scroll: false });
  }

  /** Decided (or decided elsewhere): the row leaves; focus goes to the next row's button, else the heading. */
  function decided() {
    const next = opener.current?.closest("li")?.nextElementSibling?.querySelector<HTMLElement>("a, button");
    focusNext.current = next ?? document.getElementById("desk-title");
    setOpenId(null);
    forgetLinked();
    router.refresh();
  }

  function choose(value: string) {
    if (!value) return;
    router.replace(value === "all" ? pathname : `${pathname}?kind=${value}`, { scroll: false });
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
            ) : (
              <CallbackRow key={row.callback.id} callback={row.callback} wait={wait(row.callback.requestedAt)} />
            ),
          )}
        </ul>
      )}
      {open ? <ApplicationDetail key={open.id} shop={open} cityNames={cityNames} onClose={closeDetail} onDecided={decided} /> : null}
    </>
  );
}

type Row = { kind: "shop"; shop: QueuedShop; at: number } | { kind: "callback"; callback: CallbackRequest; at: number };

/** Shops and callbacks in one queue, the oldest first (each list already comes sorted). */
function rows(shops: QueuedShop[], callbacks: CallbackRequest[]): Row[] {
  return [
    ...shops.map((shop): Row => ({ kind: "shop", shop, at: shop.submittedAt ? Date.parse(shop.submittedAt) : 0 })),
    ...callbacks.map((callback): Row => ({ kind: "callback", callback, at: Date.parse(callback.requestedAt) })),
  ].sort((a, b) => a.at - b.at);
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
