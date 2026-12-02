"use client";

import type { SellerStore, StoreChangeRequest } from "@binah/openapi-client";
import { SHOP_REVIEW_RULES, type StoreChangeField } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { eyebrowClass } from "@/components/home/section-head";
import { StoreCover } from "@/components/stores/storefront";
import { initialsOf } from "@/lib/initials";
import {
  cancelChangeRequest,
  changedFields,
  changesOf,
  reasonFits,
  sendChangeRequest,
  type StorefrontValues,
  valuesOf,
} from "@/lib/seller-store";
import { routes } from "@/lib/navigation";
import { type Block, BLOCK_FIELDS, BlockEditor, type BlockEditorHandle, Editable } from "./block-editor";
import { useLeaveGuard } from "./use-leave-guard";
import { type ChangeValue, useShownValue } from "./use-shown-value";

/** Dates read in the platform's country. */
const TIME_ZONE = "Africa/Douala";
const sectionTitle = "font-serif text-[30px] leading-tight font-normal text-ink desktop:text-[40px]";
const rowTitle = "text-[15px] font-semibold text-ink";
const rowValue = "mt-0.5 block text-[13.5px] break-words text-muted";

/**
 * « Ma vitrine » (story 03-07, boards Vendeur-vitrine and Vendeur-vitrine-mobile): the shop as
 * its clients see it, each element changeable. The changes are not published: « Envoyer pour
 * validation · N » asks « Pourquoi ce changement ? » and sends one request the team validates
 * (décision humaine du 01/12/2026); the live shop keeps its values until then. A pending request
 * makes the storefront read-only and shows what was asked, with « Annuler la demande »; a refused
 * one shows the team's reason until the next request. Left out for lack of data: the daily summary
 * (epics 05, 07, 11), the banner and « Vos coups de cœur » (epic 04), the figures, the reviews,
 * the delivery line (epic 07).
 */
export function StorefrontEditor({ store, greeting, cityNames }: { store: SellerStore; greeting: string; cityNames: Record<string, string> }) {
  const t = useTranslations("storefront");
  const stores = useTranslations("stores");
  const router = useRouter();
  const [values, setValues] = useState<StorefrontValues>(() => valuesOf(store));
  const [editing, setEditing] = useState<Block | null>(null);
  /** The open editor's copy, applied or not: unapplied text counts as unsent too. */
  const [draft, setDraft] = useState<StorefrontValues | null>(null);
  const editor = useRef<BlockEditorHandle>(null);
  const [sending, setSending] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  /** After a send started from the leave prompt: where to go once it is sent. */
  const [then, setThen] = useState<string | null>(null);
  const pending = store.request?.status === "PENDING";
  const changed = pending ? [] : changedFields(store, values);
  const unsent = pending ? [] : changedFields(store, draft ?? values);
  const isChanged = (block: Block) => BLOCK_FIELDS[block].some((field) => changed.includes(field));
  // Not `storeHref` (lib/stores.ts reads the server's API client): the same address.
  const page = `${routes.stores}/${encodeURIComponent(store.slug)}`;

  useLeaveGuard(unsent.length > 0 && !sending, useCallback((href: string) => setLeaving(href), []));

  function closeEditor() {
    setEditing(null);
    setDraft(null);
  }

  function go(href: string) {
    if (href.startsWith("/")) router.push(href);
    else window.location.assign(href);
  }

  const editable = (block: Block, children: React.ReactNode, className?: string) => (
    <Editable editLabel={t(`edit.${block}`)} disabled={pending} changed={isChanged(block)} onOpen={() => setEditing(block)} className={className}>
      {children}
      {editing === block ? (
        <BlockEditor
          block={block}
          values={values}
          cityNames={cityNames}
          onApply={(next) => {
            setValues(next);
            closeEditor();
          }}
          onClose={closeEditor}
          onDraft={setDraft}
          handle={editor}
        />
      ) : null}
    </Editable>
  );

  const place = stores("place", { district: values.district, city: cityNames[values.city] ?? values.city });
  const empty = <span className="text-muted italic">{t("empty")}</span>;

  return (
    <div data-slot="storefront" className="flex flex-col">
      <section aria-labelledby="storefront-title" className="pt-6 pb-8 desktop:pt-12 desktop:pb-10">
        <p className={eyebrowClass}>{greeting}</p>
        <h1 id="storefront-title" className="mt-4 max-w-[1100px] font-serif text-[clamp(34px,4.4vw,60px)] leading-[1.06] font-normal text-ink">
          {t("online")}{" "}
          <Link href={page} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
            {t("viewPage")}
          </Link>
        </h1>
        <RequestStatus request={store.request} edited={unsent.length > 0} cityNames={cityNames} onCancelled={() => router.refresh()} />
      </section>

      <div className="glass sticky top-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-sheet px-4 py-3 desktop:top-[84px] desktop:rounded-full desktop:py-2 desktop:pr-2 desktop:pl-5">
        <p className="min-w-0 flex-[1_1_260px] text-[14px] text-ink">
          <b>{t("bar.label")}</b> · {pending ? t("bar.pendingHint") : t("bar.hint")}
        </p>
        <span className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-10 px-4 text-[13.5px]">
            <Link href={page}>{t("bar.asClient")}</Link>
          </Button>
          {pending ? null : (
            <Button type="button" variant="ink" className="h-10 px-4 text-[13.5px]" disabled={changed.length === 0} onClick={() => setSending(true)}>
              {t("bar.send", { count: changed.length })}
            </Button>
          )}
        </span>
      </div>

      <section aria-label={t("title")} className="pt-7">
        <StoreCover slug={store.slug} />
        {/* The avatar overlaps the cover (board: `.idrow`, -46 px); the editable texts start under it. */}
        <div className="relative z-[1] -mt-[34px] flex flex-wrap items-start gap-x-[22px] gap-y-10 px-1 desktop:-mt-[46px] desktop:px-[30px]">
          <span
            aria-hidden="true"
            className="inline-flex size-20 shrink-0 items-center justify-center rounded-full bg-sky font-serif text-[28px] text-ink ring-[6px] ring-paper desktop:size-[110px] desktop:text-[40px]"
          >
            {initialsOf(values.name)}
          </span>
          <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-10 pb-1.5 desktop:pt-[64px]">
            {editable(
              "name",
              <h2 className="font-serif text-[clamp(40px,5vw,72px)] leading-none font-normal break-words text-ink">{values.name}</h2>,
              "self-start",
            )}
            {editable(
              "place",
              <p className="text-[14.5px] text-ink-2">
                {values.activityType ? `${stores(`activityTypes.${values.activityType}`)} · ${place}` : place}
              </p>,
              "self-start",
            )}
            {editable("tagline", <p className="max-w-[620px] text-base break-words text-ink-2">{values.tagline || empty}</p>, "max-w-[620px]")}
          </div>
        </div>
      </section>

      <section className="grid gap-12 pt-14 pb-16 desktop:grid-cols-2 desktop:gap-14 desktop:pt-[60px] desktop:pb-[100px]">
        <div className="flex flex-col gap-12">
          {editable(
            "about",
            <div>
              <h2 className={sectionTitle}>{t("about")}</h2>
              <p className="mt-3.5 text-base break-words whitespace-pre-line text-ink-2">{values.about || <span className="text-muted">{t("aboutEmpty")}</span>}</p>
            </div>,
          )}
          {editable(
            "specialities",
            <div>
              <p className="text-[13px] text-muted">{t("fields.specialities")}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {values.specialities.map((speciality) => (
                  <li key={speciality} className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-3.5 text-[13.5px] text-ink-2">
                    {stores(`specialities.${speciality}`)}
                  </li>
                ))}
              </ul>
            </div>,
          )}
        </div>
        <div>
          <h2 className="font-serif text-[26px] leading-tight font-normal text-ink desktop:text-[30px]">{t("practical")}</h2>
          <div className="mt-3.5 flex flex-col gap-10 border-t-2 border-ink pt-10">
            {editable(
              "address",
              <p>
                <span className={rowTitle}>{t("address")}</span>
                <span className={rowValue}>{values.address || empty}</span>
              </p>,
            )}
            {editable(
              "hours",
              <p>
                <span className={rowTitle}>{t("hours")}</span>
                <span className={rowValue}>{values.hours || empty}</span>
              </p>,
            )}
          </div>
        </div>
      </section>

      {sending ? (
        <SendOverlay
          store={store}
          values={values}
          changed={changed}
          cityNames={cityNames}
          onClose={() => {
            setSending(false);
            setThen(null);
          }}
          onSent={() => {
            setSending(false);
            router.refresh();
            if (then) go(then);
          }}
          onStale={() => {
            // Another request already waits, or the shop is gone: stay, the page says why.
            setSending(false);
            setThen(null);
            router.refresh();
          }}
        />
      ) : null}

      <AlertOverlay
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={t("leave.title", { count: unsent.length })}
        description={t("leave.description")}
        cancelLabel={t("leave.close")}
        alternative={{
          label: t("leave.drop"),
          onSelect: () => {
            const href = leaving;
            setLeaving(null);
            setValues(valuesOf(store));
            closeEditor();
            if (href) go(href);
          },
        }}
        confirmLabel={t("leave.send")}
        onConfirm={() => {
          const href = leaving;
          setLeaving(null);
          // Text typed but not applied: applied first, or the editor shows what is wrong and nothing leaves.
          if (editing && !(editor.current?.apply() ?? true)) return;
          setThen(href);
          setSending(true);
        }}
      />
    </div>
  );
}

/** « Modification en attente de validation » with what was asked, or the last answer of the team. */
function RequestStatus({
  request,
  edited,
  cityNames,
  onCancelled,
}: {
  request: StoreChangeRequest | null;
  /** The seller has started new changes: the last approval is old news. */
  edited: boolean;
  cityNames: Record<string, string>;
  onCancelled: () => void;
}) {
  const t = useTranslations("storefront");
  const format = useFormatter();
  const shown = useShownValue(cityNames, t("empty"));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!request || request.status === "CANCELLED") return null;

  async function cancel() {
    if (busy) return;
    setBusy(true);
    const outcome = await cancelChangeRequest();
    setBusy(false);
    if (outcome.ok) toast.success(t("cancel.done"));
    else if (outcome.error === "none") toast.info(t("cancel.none"));
    else toast.error(t("cancel.failed"));
    onCancelled();
  }

  // Approved: said until the seller starts new changes (the spec asks only for pending and refused).
  if (request.status === "APPROVED")
    return edited ? null : ( <p className="mt-5 border-l-2 border-ok pl-4 text-[14.5px] text-ink-2">{t("status.approved")}</p>
    );
  if (request.status === "REFUSED")
    return (
      <div className="mt-5 max-w-[760px] border-l-2 border-danger pl-4 text-[14.5px]">
        <p className="font-semibold text-ink">{t("status.refused")}</p>
        <p className="mt-1 break-words text-ink-2">{t("status.refusedWhy", { reason: request.reviewNote ?? "" })}</p>
        <p className="mt-1 text-muted">{t("status.refusedNext")}</p>
      </div>
    );

  const fields = Object.keys(request.proposed) as StoreChangeField[];
  const date = format.dateTime(new Date(request.createdAt), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
  return (
    <div className="mt-5 max-w-[760px] border-l-2 border-accent pl-4 text-[14.5px]">
      <p className="font-semibold text-ink">{t("status.pending")}</p>
      <p className="text-[13px] text-muted">{t("status.pendingSince", { date })}</p>
      <dl className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 desktop:grid-cols-[180px_minmax(0,1fr)]">
        {fields.map((field) => (
          <div key={field} className="contents">
            <dt className="text-muted">{t(`fields.${field}`)}</dt>
            <dd className="break-words whitespace-pre-line text-ink">{shown(field, request.proposed[field] as ChangeValue)}</dd>
          </div>
        ))}
      </dl>
      <Button type="button" variant="outline" className="mt-3.5 h-10 px-4 text-[13.5px]" disabled={busy} onClick={() => setAsking(true)}>
        {t("status.cancel")}
      </Button>
      <AlertOverlay
        open={asking}
        onOpenChange={setAsking}
        title={t("cancel.title")}
        description={t("cancel.description")}
        cancelLabel={t("cancel.keep")}
        confirmLabel={t("cancel.confirm")}
        destructive
        onConfirm={cancel}
      />
    </div>
  );
}

/** « Pourquoi ce changement ? »: the reason, required, then the request is sent. */
function SendOverlay({
  store,
  values,
  changed,
  cityNames,
  onClose,
  onSent,
  onStale,
}: {
  store: SellerStore;
  values: StorefrontValues;
  changed: StoreChangeField[];
  cityNames: Record<string, string>;
  onClose: () => void;
  onSent: () => void;
  /** Sent too late: a request already waits, or the shop is no longer the seller's. */
  onStale: () => void;
}) {
  const t = useTranslations("storefront");
  const shown = useShownValue(cityNames, t("empty"));
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const changes = changesOf(store, values);

  async function submit() {
    if (busy) return;
    if (!reasonFits(reason)) {
      setShort(true);
      document.getElementById(`${id}-reason`)?.focus();
      return;
    }
    setBusy(true);
    const outcome = await sendChangeRequest(changes, reason);
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("send.sent"));
      onSent();
      return;
    }
    if (outcome.error === "pending" || outcome.error === "noStore") {
      toast.info(t(`send.errors.${outcome.error}`));
      onStale();
    } else toast.error(t(`send.errors.${outcome.error}`));
  }

  return (
    <Overlay
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("send.title")}
      description={t("send.description")}
      closeLabel={t("send.cancel")}
      footer={
        <>
          <Button type="button" variant="outline" className="h-12 px-5 text-[14.5px]" onClick={onClose}>
            {t("send.cancel")}
          </Button>
          <Button type="button" variant="ink" className="h-12 px-5 text-[14.5px]" disabled={busy} aria-busy={busy || undefined} onClick={submit}>
            {t("send.submit")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6 text-[14.5px]">
        <section aria-labelledby={`${id}-changes`}>
          <h3 id={`${id}-changes`} className="font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase">
            {t("send.changes", { count: changed.length })}
          </h3>
          <dl className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 desktop:grid-cols-[160px_minmax(0,1fr)]">
            {changed.map((field) => (
              <div key={field} className="contents">
                <dt className="text-muted">{t(`fields.${field}`)}</dt>
                <dd className="break-words whitespace-pre-line text-ink">{shown(field, changes[field] as ChangeValue)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div>
          <label htmlFor={`${id}-reason`} className="text-[13px] text-ink-2">
            {t("send.label")}
          </label>
          <Textarea
            id={`${id}-reason`}
            value={reason}
            rows={3}
            maxLength={SHOP_REVIEW_RULES.reasonMax}
            aria-invalid={short || undefined}
            aria-describedby={`${id}-hint${short ? ` ${id}-short` : ""}`}
            onChange={(event) => {
              setReason(event.target.value);
              setShort(false);
            }}
            className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
          />
          <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
            {t("send.hint", { min: SHOP_REVIEW_RULES.reasonMin, max: SHOP_REVIEW_RULES.reasonMax })}{" "}
            <span aria-live="polite">{t("send.count", { count: reason.length, max: SHOP_REVIEW_RULES.reasonMax })}</span>
          </p>
          {short ? (
            <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
              {t("send.short", { min: SHOP_REVIEW_RULES.reasonMin })}
            </p>
          ) : null}
        </div>
      </div>
    </Overlay>
  );
}
