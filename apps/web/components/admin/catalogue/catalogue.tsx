"use client";

import type { AdminListing, AdminListingList } from "@binah/openapi-client";
import { LISTING_MODERATION_RULES } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { EmptyState, ErrorState } from "@binah/ui/components/states";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { coverStyle } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { type CatalogueFilter, type CatalogueStatus, fetchCatalogue, removalReasonFits, removeListing, restoreListing } from "@/lib/admin-listings";
import { useFormat } from "@/lib/format";
import { listingHref } from "@/lib/search";
import { actionClass } from "../desk-row";

/** A chip of the board (`.chip`, `.chip.on`), as the queue's. */
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";
/** A row: thumbnail, the book and its copy's facts, the actions; the actions under the text on a phone. */
const rowClass = "grid grid-cols-[48px_minmax(0,1fr)] gap-x-4 gap-y-3 border-b border-line px-1 py-5 wide:grid-cols-[56px_minmax(0,1fr)_auto] wide:items-center wide:gap-6";
/** Typing waits this long before the list is read again. */
const SEARCH_DELAY_MS = 250;

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; items: AdminListing[]; nextCursor: string | null };
type Asking = { copy: AdminListing; action: "remove" | "restore" };

/**
 * « Catalogue » of the guichet (story 10-04, board Admin-guichet): a search (title, author or shop),
 * the chips « En ligne · Retirés », one row per copy (thumbnail, « Ville cruelle · Mongo Beti »,
 * « Feuillets · Bon état · 4 300 F ») with « Voir sur la fiche » (a new tab) and « Retirer » or
 * « Remettre ». Each asks for a reason in an AlertOverlay (a bottom drawer on a phone, a centred
 * dialog on desktop); the outcome is a toast and the list read again. The first page comes from the
 * server, the rest from `@Roles('ADMIN')` routes with the admin's cookies.
 */
export function Catalogue({ initial }: { initial: AdminListingList }) {
  const t = useTranslations("adminCatalogue");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CatalogueFilter>({ q: "", status: "online" });
  const [load, setLoad] = useState<Load>({ kind: "ready", items: initial.items, nextCursor: initial.nextCursor });
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const searchId = useId();
  // Each read takes the next number; an answer no longer the latest is dropped (as « Toutes les boutiques »).
  const latest = useRef(0);
  // The first filter is the server's page: read again only once it changes.
  const first = useRef(true);

  const read = useCallback(async (next: CatalogueFilter) => {
    const asked = ++latest.current;
    setMore(false);
    setLoad({ kind: "loading" });
    const outcome = await fetchCatalogue(next);
    if (asked !== latest.current) return;
    setLoad(outcome.ok ? { kind: "ready", items: outcome.list.items, nextCursor: outcome.list.nextCursor } : { kind: "failed" });
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void read(filter);
  }, [filter, read]);

  // The search is read after a short pause in typing, not at each key.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((current) => (current.q === query ? current : { ...current, q: query })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  async function readMore() {
    if (load.kind !== "ready" || !load.nextCursor || more) return;
    const asked = ++latest.current;
    setMore(true);
    const outcome = await fetchCatalogue(filter, load.nextCursor);
    if (asked !== latest.current) return;
    setMore(false);
    if (outcome.ok) setLoad({ kind: "ready", items: [...load.items, ...outcome.list.items], nextCursor: outcome.list.nextCursor });
    else toast.error(t("errors.failed"));
  }

  return (
    <div>
      <div className="flex flex-col gap-3 wide:flex-row wide:items-center">
        <Label htmlFor={searchId} className="sr-only">
          {t("search")}
        </Label>
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder={t("searchPlaceholder")}
          maxLength={LISTING_MODERATION_RULES.searchMax}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink wide:max-w-[360px]"
        />
        <ToggleGroup
          type="single"
          value={filter.status}
          // A chip is always on: tapping the chosen one again keeps it.
          onValueChange={(value) => {
            if (value === "online" || value === "removed") setFilter((current) => ({ ...current, status: value as CatalogueStatus }));
          }}
          spacing={2}
          aria-label={t("filters")}
          className="flex-wrap"
        >
          <ToggleGroupItem value="online" variant="outline" className={chipClass}>
            {t("online")}
          </ToggleGroupItem>
          <ToggleGroupItem value="removed" variant="outline" className={chipClass}>
            {t("removedChip")}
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
          filter.q.trim() ? (
            <EmptyState level={2} label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />
          ) : (
            <EmptyState level={2} label={t("none.label")} title={t("none.title")} description={t("none.description")} />
          )
        ) : (
          <>
            <ul className="border-t-2 border-ink">
              {load.items.map((copy) => (
                <CopyRow key={copy.id} copy={copy} onAsk={(action) => setAsking({ copy, action })} />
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
          key={`${asking.copy.id}-${asking.action}`}
          asking={asking}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            void read(filter);
          }}
        />
      ) : null}
    </div>
  );
}

/** The copy's main photo, else its spine in its generated cover's colour (as « Mes livres »). */
function Thumbnail({ copy }: { copy: AdminListing }) {
  if (copy.photoUrl)
    return (
      // A small thumbnail of the seller's own photo: nothing for next/image to gain here.
      // oxlint-disable-next-line nextjs/no-img-element
      <img src={copy.photoUrl} alt="" className="h-16 w-12 rounded-cover-spine object-cover ring-1 ring-ink/40 ring-inset wide:h-[74px] wide:w-14" />
    );
  return <span aria-hidden="true" className={cn("block h-16 w-12 rounded-cover-spine ring-1 ring-ink/40 ring-inset wide:h-[74px] wide:w-14", coverStyle(copy.title).surface)} />;
}

function CopyRow({ copy, onAsk }: { copy: AdminListing; onAsk: (action: Asking["action"]) => void }) {
  const t = useTranslations("adminCatalogue.row");
  const tBook = useTranslations("book");
  const format = useFormat();
  const removed = copy.status === "REMOVED";
  const named = { title: copy.title, shop: copy.shopName };
  return (
    <li className={rowClass} data-admin-listing={copy.id} data-status={copy.status}>
      <Thumbnail copy={copy} />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{copy.author ? t("byline", { title: copy.title, author: copy.author }) : copy.title}</span>
        <span className="mt-1 block text-[13.5px] text-muted">
          {t("facts", { shop: copy.shopName, condition: tBook(`conditions.${copy.condition}`), price: format.price(copy.priceXaf) })}
        </span>
        {removed && copy.removal ? (
          <span data-slot="removal-reason" className="mt-1 block text-[13.5px] text-danger">
            {t("removedOn", { date: format.dayMonth(copy.removal.removedAt), reason: copy.removal.reason })}
          </span>
        ) : null}
      </span>
      <span className="col-span-2 flex flex-wrap items-center gap-3 wide:col-span-1 wide:justify-end">
        {removed ? null : (
          <Link
            href={listingHref(copy.bookSlug, copy.id)}
            target="_blank"
            rel="noopener"
            aria-label={t("seeNamed", named)}
            className={cn("inline-flex min-h-11 items-center rounded-sm text-[14px] font-medium text-accent underline-offset-4 hover:underline", focusRing)}
          >
            {t("see")}
          </Link>
        )}
        <Button
          type="button"
          variant={removed ? "ink" : "outline"}
          className={actionClass}
          aria-label={removed ? t("restoreNamed", named) : t("removeNamed", named)}
          onClick={() => onAsk(removed ? "restore" : "remove")}
        >
          {removed ? t("restore") : t("remove")}
        </Button>
      </span>
    </li>
  );
}

/** The reason asked before removing or restoring: said under the field when too short, the overlay stays open. */
function ReasonOverlay({ asking, onClose, onDone }: { asking: Asking; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("adminCatalogue");
  const { copy, action } = asking;
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const removing = action === "remove";
  const named = { title: copy.title, shop: copy.shopName };

  async function send() {
    const outcome = removing ? await removeListing(copy.id, reason) : await restoreListing(copy.id, reason);
    if (outcome.ok) toast.success(removing ? t("removedToast", named) : t("restoredToast", named));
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
      title={removing ? t("removeAsk.title", named) : t("restoreAsk.title", named)}
      description={removing ? t("removeAsk.description", named) : t("restoreAsk.description", named)}
      cancelLabel={t("cancel")}
      confirmLabel={removing ? t("row.remove") : t("row.restore")}
      destructive={removing}
      onConfirm={() => {
        if (!removalReasonFits(reason)) {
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
        maxLength={LISTING_MODERATION_RULES.reasonMax}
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
        {t("reasonHint", { min: LISTING_MODERATION_RULES.reasonMin, max: LISTING_MODERATION_RULES.reasonMax })}
      </p>
      {short ? (
        <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
          {t("reasonShort", { min: LISTING_MODERATION_RULES.reasonMin })}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
