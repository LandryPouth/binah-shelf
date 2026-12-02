"use client";

import type { QueuedStoreChange, StoreChangeDetail } from "@binah/openapi-client";
import { SHOP_REVIEW_RULES, type StoreChangeField } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Skeleton } from "@binah/ui/components/skeleton";
import { ErrorState } from "@binah/ui/components/states";
import { Textarea } from "@binah/ui/components/textarea";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { type ChangeValue, useShownValue } from "@/components/storefront/use-shown-value";
import { approveStoreChange, type DeskOutcome, fetchStoreChange, reasonFits, refuseStoreChange } from "@/lib/admin-shops";

/** Dates of the desk read in the platform's country. */
const TIME_ZONE = "Africa/Douala";
const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; detail: StoreChangeDetail };

/**
 * A storefront's change request opened from the guichet (story 03-07): the shared Overlay with
 * each field « ancien → nouveau » (the live value read now: one already live is said so and
 * skipped at approval), the seller's reason, the shop's earlier requests, and the two decisions,
 * each confirmed by an AlertOverlay. A refusal needs its reason (10–500 characters), emailed to
 * the seller. The admin's own shop shows no decision. The API decides every rule again.
 */
export function ChangeRequestDetail({
  change,
  cityNames,
  onClose,
  onDecided,
}: {
  change: QueuedStoreChange;
  cityNames: Record<string, string>;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations("adminDesk");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<"approve" | "refuse" | null>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const name = change.store.name;

  useEffect(() => {
    let live = true;
    void fetchStoreChange(change.id).then((outcome) => {
      if (live) setLoad(outcome.ok ? { kind: "ready", detail: outcome.detail } : { kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [change.id, attempt]);

  const detail = load.kind === "ready" ? load.detail : null;
  const decidable = Boolean(detail && !detail.ownedByYou && detail.status === "PENDING");

  async function decide(run: () => Promise<DeskOutcome>, success: string) {
    if (pending) return;
    setConfirming(null);
    setPending(true);
    const outcome = await run();
    setPending(false);
    if (outcome.ok) toast.success(success);
    else if (outcome.error === "notPending") toast.info(t("errors.notPending"));
    else toast.error(t(`errors.${outcome.error}`));
    if (outcome.ok || outcome.error === "notPending") onDecided();
  }

  function needsReason(): boolean {
    if (reasonFits(reason)) return false;
    setReasonError(true);
    reasonField.current?.focus();
    return true;
  }

  const footer = decidable ? (
    <>
      <Button type="button" variant="destructive" className="h-12 px-5 text-[14.5px]" disabled={pending} onClick={() => !needsReason() && setConfirming("refuse")}>
        {t("decide.refuse")}
      </Button>
      <Button type="button" variant="ink" className="h-12 px-5 text-[14.5px]" disabled={pending} onClick={() => setConfirming("approve")}>
        {t("decide.approve")}
      </Button>
    </>
  ) : undefined;

  return (
    <>
      <Overlay
        open
        onOpenChange={(open) => !open && onClose()}
        title={t("change.title", { name })}
        description={t("detail.place", { district: change.store.district, city: cityNames[change.store.city] ?? change.store.city })}
        closeLabel={t("detail.close")}
        wide
        footer={footer}
      >
        {load.kind === "loading" ? (
          <output className="block">
            <span className="sr-only">{t("detail.loading")}</span>
            <span aria-hidden="true" className="flex flex-col gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-5 w-3/5" />
            </span>
          </output>
        ) : load.kind === "failed" ? (
          <ErrorState
            level={2}
            label={t("detail.failed.label")}
            title={t("detail.failed.title")}
            description={t("detail.failed.description")}
            retry={{
              label: t("detail.failed.retry"),
              onClick: () => {
                setLoad({ kind: "loading" });
                setAttempt((n) => n + 1);
              },
            }}
          />
        ) : (
          <ChangeBody detail={load.detail} cityNames={cityNames}>
            {decidable ? (
              <div className="mt-8">
                <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
                  {t("change.detail.reason")}
                </Label>
                <Textarea
                  ref={reasonField}
                  id={`${id}-reason`}
                  value={reason}
                  maxLength={SHOP_REVIEW_RULES.reasonMax}
                  rows={3}
                  aria-invalid={reasonError || undefined}
                  aria-describedby={`${id}-hint${reasonError ? ` ${id}-error` : ""}`}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setReasonError(false);
                  }}
                  className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
                />
                <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
                  {t("change.detail.reasonHint", { min: SHOP_REVIEW_RULES.reasonMin, max: SHOP_REVIEW_RULES.reasonMax })}{" "}
                  <span aria-live="polite">{t("detail.reasonCount", { count: reason.length, max: SHOP_REVIEW_RULES.reasonMax })}</span>
                </p>
                {reasonError ? (
                  <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
                    {t("detail.reasonShort", { min: SHOP_REVIEW_RULES.reasonMin })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </ChangeBody>
        )}
      </Overlay>
      <AlertOverlay
        open={confirming === "refuse"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("change.confirmRefuse.title", { name })}
        description={t("change.confirmRefuse.description")}
        cancelLabel={t("change.confirmRefuse.cancel")}
        confirmLabel={t("decide.refuse")}
        destructive
        onConfirm={() => decide(() => refuseStoreChange(change.id, reason), t("change.refused", { name }))}
      />
      <AlertOverlay
        open={confirming === "approve"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("change.confirmApprove.title", { name })}
        description={t("change.confirmApprove.description")}
        cancelLabel={t("change.confirmApprove.cancel")}
        confirmLabel={t("decide.approve")}
        onConfirm={() => decide(() => approveStoreChange(change.id), t("change.approved", { name }))}
      />
    </>
  );
}

function ChangeBody({ detail, cityNames, children }: { detail: StoreChangeDetail; cityNames: Record<string, string>; children: React.ReactNode }) {
  const t = useTranslations("adminDesk.change");
  const format = useFormatter();
  const shown = useShownValue(cityNames, t("detail.empty"));
  const id = useId();
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
  const fields = Object.keys(detail.proposed) as StoreChangeField[];

  return (
    <div className="flex flex-col gap-7 text-[14.5px] text-ink">
      {detail.ownedByYou ? <p className="border-l-2 border-accent pl-4 font-medium text-accent-strong">{t("detail.own")}</p> : null}

      <section aria-labelledby={`${id}-what`}>
        <h3 id={`${id}-what`} className={sectionTitle}>
          {t("detail.what")}
        </h3>
        <dl className="mt-2.5 flex flex-col gap-3.5">
          {fields.map((field) => {
            const before = shown(field, detail.current[field] as ChangeValue);
            const after = shown(field, detail.proposed[field] as ChangeValue);
            return (
              <div key={field} data-diff={field} className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b border-line pb-3 desktop:grid-cols-[150px_minmax(0,1fr)] desktop:gap-x-6">
                <dt className="text-muted">{t(`fieldNames.${field}`)}</dt>
                <dd className="min-w-0">
                  <span className="block break-words whitespace-pre-line text-muted line-through decoration-1">{before}</span>
                  <span className="mt-1 block break-words whitespace-pre-line">
                    <span aria-hidden="true">→ </span>
                    <span className="sr-only">{t("detail.arrow")} </span>
                    <span className="font-medium">{after}</span>
                    {before === after ? <span className="ml-2 text-[13px] text-muted">({t("detail.already")})</span> : null}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <section aria-labelledby={`${id}-why`}>
        <h3 id={`${id}-why`} className={sectionTitle}>
          {t("detail.why")}
        </h3>
        <p className="mt-2.5 border-l-2 border-accent pl-4 break-words">{detail.reason}</p>
        <p className="mt-1.5 pl-4.5 text-[13px] text-muted">
          {detail.ownerName ? t("detail.asked", { date: date(detail.createdAt), name: detail.ownerName }) : t("detail.askedNoName", { date: date(detail.createdAt) })}
        </p>
      </section>

      <section aria-labelledby={`${id}-history`}>
        <h3 id={`${id}-history`} className={sectionTitle}>
          {t("detail.history")}
        </h3>
        {detail.history.length === 0 ? (
          <p className="mt-2.5 text-muted">{t("detail.historyEmpty")}</p>
        ) : (
          <ol className="mt-2.5 flex flex-col gap-3">
            {detail.history.map((line) => (
              <li key={line.id} className="border-l-2 border-line pl-4">
                <p className="font-medium">{t("detail.historyLine", { status: t(`detail.statuses.${line.status}`), date: date(line.reviewedAt ?? line.createdAt) })}</p>
                <p className="text-[13px] text-muted">{(Object.keys(line.proposed) as StoreChangeField[]).map((field) => t(`fieldNames.${field}`)).join(", ")}</p>
                <p className="mt-1 break-words text-ink-2">{line.reason}</p>
                {line.reviewNote ? <p className="mt-1 break-words text-danger">{line.reviewNote}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      {children}
    </div>
  );
}
