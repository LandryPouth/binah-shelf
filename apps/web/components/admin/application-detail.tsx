"use client";

import type { QueuedShop, ShopApplicationDetail, ShopCheckState } from "@binah/openapi-client";
import { formatCameroonPhone, SHOP_REVIEW_RULES, type ShopCheck } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Skeleton } from "@binah/ui/components/skeleton";
import { ErrorState } from "@binah/ui/components/states";
import { Textarea } from "@binah/ui/components/textarea";
import { useRouter } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  approveShop,
  type DeskOutcome,
  fetchShopDetail,
  reasonFits,
  refuseShop,
  requestShopChanges,
  setShopCheck,
  tidyReason,
} from "@/lib/admin-shops";

const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; detail: ShopApplicationDetail };
type Confirming = "approve" | "refuse" | null;

/**
 * An application opened from the guichet (story 03-04): the shared Overlay (a dialog on desktop,
 * a bottom drawer on a phone) with every field of the application, its owner, the full number,
 * the checks the team ticks after a call or a visit, the note kept from the last review, the
 * history from the journal, and the three decisions. « Refuser » and « Valider » are confirmed
 * by an AlertOverlay; the outcome is a toast, then the queue is read again. The admin's own
 * application shows no decision (décidé par l'humain le 02/12); an owner who deleted their
 * account can only be refused. The API decides every rule again.
 */
export function ApplicationDetail({
  shop,
  cityNames,
  onClose,
  onDecided,
}: {
  shop: QueuedShop;
  cityNames: Record<string, string>;
  /** Closed without a decision (Escape, the backdrop). */
  onClose: () => void;
  /** A decision taken, here or by another admin: the queue moves focus on and is read again. */
  onDecided: () => void;
}) {
  const t = useTranslations("adminDesk");
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const read = useCallback(async (target: string) => {
    const outcome = await fetchShopDetail(target);
    setLoad(outcome.ok ? { kind: "ready", detail: outcome.detail } : { kind: "failed" });
  }, []);

  // Mounted once per application (the queue keys it by id): read it on opening.
  useEffect(() => {
    let live = true;
    void fetchShopDetail(shop.id).then((outcome) => {
      if (live) setLoad(outcome.ok ? { kind: "ready", detail: outcome.detail } : { kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [shop.id]);

  function retry() {
    setLoad({ kind: "loading" });
    void read(shop.id);
  }

  const detail = load.kind === "ready" ? load.detail : null;
  const decidable = Boolean(detail && !detail.ownedByYou && detail.status === "PENDING");
  const ownerGone = Boolean(detail?.owner.deleted);

  /** The outcome of a decision: a toast, then the queue read again (the row leaves it, or is out of date). */
  function settle(outcome: DeskOutcome, success: string) {
    if (outcome.ok) toast.success(success);
    else if (outcome.error === "notPending") toast.info(t("errors.notPending"));
    else if (outcome.error === "ownerNameChanged") {
      // The file shown is out of date: read again, the admin decides on what it says now.
      toast.info(t("errors.ownerNameChanged"));
      retry();
      router.refresh();
    } else toast.error(t(`errors.${outcome.error}`));
    if (outcome.ok || outcome.error === "notPending" || outcome.error === "ownerGone") onDecided();
  }

  /** Refusing and asking for a change need the reason: said under the field, which takes focus. */
  function needsReason(): boolean {
    if (reasonFits(reason)) return false;
    setReasonError(true);
    reasonField.current?.focus();
    return true;
  }

  async function decide(run: () => Promise<DeskOutcome>, success: string) {
    if (pending) return;
    setConfirming(null);
    setPending(true);
    const outcome = await run();
    setPending(false);
    settle(outcome, success);
  }

  async function tick(check: ShopCheck, seen: boolean) {
    if (!detail) return;
    const outcome = await setShopCheck(shop.id, check, seen);
    if (outcome.ok) {
      setLoad({ kind: "ready", detail: { ...detail, checks: outcome.checks } });
      router.refresh();
    } else if (outcome.error === "notPending" || outcome.error === "own") {
      toast.info(t(`errors.${outcome.error}`));
      retry();
      router.refresh();
    } else toast.error(t("decide.checkFailed"));
  }

  const footer = decidable ? (
    <>
      {ownerGone ? null : (
        <Button
          type="button"
          variant="outline"
          className="h-12 px-5 text-[14.5px]"
          disabled={pending}
          onClick={() => !needsReason() && decide(() => requestShopChanges(shop.id, reason), t("decide.changesSent", { name: shop.name }))}
        >
          {t("decide.changes")}
        </Button>
      )}
      <Button
        type="button"
        variant="destructive"
        className="h-12 px-5 text-[14.5px]"
        disabled={pending}
        onClick={() => !needsReason() && setConfirming("refuse")}
      >
        {t("decide.refuse")}
      </Button>
      {ownerGone ? null : (
        <Button type="button" variant="ink" className="h-12 px-5 text-[14.5px]" disabled={pending} onClick={() => setConfirming("approve")}>
          {t("decide.approve")}
        </Button>
      )}
    </>
  ) : undefined;

  return (
    <>
      <Overlay
        open
        onOpenChange={(open) => !open && onClose()}
        title={shop.name}
        description={t("detail.place", { district: shop.district, city: cityNames[shop.city] ?? shop.city })}
        closeLabel={t("detail.close")}
        wide
        footer={footer}
      >
        {load.kind === "loading" ? (
          <DetailLoading label={t("detail.loading")} />
        ) : load.kind === "failed" ? (
          <ErrorState
            level={2}
            label={t("detail.failed.label")}
            title={t("detail.failed.title")}
            description={t("detail.failed.description")}
            retry={{ label: t("detail.failed.retry"), onClick: retry }}
          />
        ) : (
          <DetailBody detail={load.detail} cityNames={cityNames} onTick={tick}>
            {decidable ? (
              <div className="mt-8">
                <Label htmlFor={`${id}-reason`} className="text-[13px] font-normal text-ink-2">
                  {t("detail.reason")}
                </Label>
                <Textarea
                  ref={reasonField}
                  id={`${id}-reason`}
                  value={reason}
                  maxLength={SHOP_REVIEW_RULES.reasonMax}
                  rows={3}
                  aria-invalid={reasonError || undefined}
                  aria-describedby={`${id}-reason-hint${reasonError ? ` ${id}-reason-error` : ""}`}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setReasonError(false);
                  }}
                  className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
                />
                <p id={`${id}-reason-hint`} className="mt-1.5 text-[12.5px] text-muted">
                  {t("detail.reasonHint", { min: SHOP_REVIEW_RULES.reasonMin, max: SHOP_REVIEW_RULES.reasonMax })}{" "}
                  <span aria-live="polite">{t("detail.reasonCount", { count: reason.length, max: SHOP_REVIEW_RULES.reasonMax })}</span>
                </p>
                {reasonError ? (
                  <p id={`${id}-reason-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
                    {t("detail.reasonShort", { min: SHOP_REVIEW_RULES.reasonMin })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </DetailBody>
        )}
      </Overlay>
      <AlertOverlay
        open={confirming === "refuse"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("decide.confirmRefuse.title", { name: shop.name })}
        description={t("decide.confirmRefuse.description")}
        cancelLabel={t("decide.confirmRefuse.cancel")}
        confirmLabel={t("decide.refuse")}
        destructive
        onConfirm={() => decide(() => refuseShop(shop.id, reason), t("decide.refused", { name: shop.name }))}
      />
      <AlertOverlay
        open={confirming === "approve"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("decide.confirmApprove.title", { name: shop.name })}
        description={
          // The one field serves the refusal too: what it holds is emailed with the approval, so it is quoted here (review P3-9).
          tidyReason(reason)
            ? `${t("decide.confirmApprove.description")} ${t("decide.confirmApprove.note", { note: tidyReason(reason) })}`
            : t("decide.confirmApprove.description")
        }
        cancelLabel={t("decide.confirmApprove.cancel")}
        confirmLabel={t("decide.approve")}
        onConfirm={() => decide(() => approveShop(shop.id, fetch, reason, detail?.owner.name), t("decide.approved", { name: shop.name }))}
      />
    </>
  );
}

function DetailLoading({ label }: { label: string }) {
  return (
    <output className="block">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-5 w-3/5" />
        <Skeleton className="mt-4 h-4 w-32" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-2/3" />
      </span>
    </output>
  );
}

/** The application's fields, its checks, the note kept and the history; `children` is the decision's field. */
function DetailBody({
  detail,
  cityNames,
  onTick,
  children,
}: {
  detail: ShopApplicationDetail;
  cityNames: Record<string, string>;
  onTick: (check: ShopCheck, seen: boolean) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminDesk");
  const stores = useTranslations("stores");
  const format = useFormat();
  // « 3 déc. 2026, 11:00 » / « 3 Dec 2026, 11:00 »: the shared module's date and 24-hour time (story 12-03).
  const date = (iso: string) => format.dateTime(iso);
  const id = useId();
  const canTick = !detail.ownedByYou && detail.status === "PENDING";

  return (
    <div className="flex flex-col gap-7 text-[14.5px] text-ink">
      {detail.ownedByYou ? <p className="border-l-2 border-accent pl-4 font-medium text-accent-strong">{t("detail.own")}</p> : null}
      {detail.owner.deleted ? <p className="border-l-2 border-danger pl-4 text-ink">{t("detail.ownerDeleted")}</p> : null}

      <section aria-labelledby={`${id}-applicant`}>
        <h3 id={`${id}-applicant`} className={sectionTitle}>
          {t("detail.applicant")}
        </h3>
        <dl className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 desktop:grid-cols-[170px_minmax(0,1fr)]">
          {detail.owner.deleted ? null : (
            <>
              <dt className="sr-only">{t("detail.applicant")}</dt>
              <dd className="font-medium desktop:col-span-2">{detail.owner.name}</dd>
              <dt className="text-muted">{t("detail.email")}</dt>
              <dd className="break-words">{detail.owner.email}</dd>
            </>
          )}
          <dt className="text-muted">{t("detail.phone")}</dt>
          <dd>
            {detail.phone ? (
              <a href={`tel:${detail.phone}`} className="text-accent-strong underline underline-offset-4">
                {formatCameroonPhone(detail.phone)}
              </a>
            ) : (
              t("detail.noPhone")
            )}
          </dd>
          <dt className="text-muted">{t("detail.submittedLabel")}</dt>
          <dd>{detail.submittedAt ? t("detail.submitted", { date: date(detail.submittedAt) }) : t("detail.draft")}</dd>
        </dl>
      </section>

      <section aria-labelledby={`${id}-shop`}>
        <h3 id={`${id}-shop`} className={sectionTitle}>
          {t("detail.shop")}
        </h3>
        <dl className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 desktop:grid-cols-[170px_minmax(0,1fr)]">
          <dt className="text-muted">{t("detail.tagline")}</dt>
          <dd className="break-words">{detail.tagline ?? "—"}</dd>
          <dt className="text-muted">{t("detail.placeLabel")}</dt>
          <dd>{t("detail.place", { district: detail.district, city: cityNames[detail.city] ?? detail.city })}</dd>
          <dt className="text-muted">{t("detail.address")}</dt>
          <dd className="break-words">{detail.address ?? "—"}</dd>
          <dt className="text-muted">{t("detail.specialities")}</dt>
          <dd>{detail.specialities.length ? detail.specialities.map((s) => stores(`specialities.${s}`)).join(" · ") : "—"}</dd>
          <dt className="text-muted">{t("detail.activityType")}</dt>
          <dd>{t(`row.activityTypes.${detail.activityType ?? "none"}`)}</dd>
        </dl>
      </section>

      <section aria-labelledby={`${id}-checks`}>
        <h3 id={`${id}-checks`} className={sectionTitle}>
          {t("detail.checks")}
        </h3>
        <p className="mt-1.5 text-[13px] text-muted">{t("detail.checksHint")}</p>
        <ul className="mt-3 flex flex-col gap-3">
          <li className="text-ink-2">{detail.phoneVerified ? t("row.phoneVerified") : t("detail.phoneUnverified")}</li>
          {detail.checks.map((check) => (
            <CheckLine key={check.check} check={check} disabled={!canTick} date={date} onTick={onTick} />
          ))}
        </ul>
      </section>

      {detail.previousNote ? (
        <section aria-labelledby={`${id}-previous`}>
          <h3 id={`${id}-previous`} className={sectionTitle}>
            {t("detail.previousNote")}
          </h3>
          <p className="mt-2.5 border-l-2 border-accent pl-4 break-words whitespace-pre-line">{detail.previousNote.note}</p>
          <p className="mt-1.5 pl-4.5 text-[13px] text-muted">{t("detail.previousNoteDate", { date: date(detail.previousNote.at) })}</p>
        </section>
      ) : null}

      <section aria-labelledby={`${id}-history`}>
        <h3 id={`${id}-history`} className={sectionTitle}>
          {t("detail.history")}
        </h3>
        {detail.history.length === 0 ? (
          <p className="mt-2.5 text-muted">{t("detail.historyEmpty")}</p>
        ) : (
          <ol className="mt-2.5 flex flex-col gap-3">
            {detail.history.map((line, index) => (
              <li key={`${line.decision}-${line.at}-${index}`} className="border-l-2 border-line pl-4">
                <p className="font-medium">
                  {t(`detail.decisions.${line.decision}`, { check: line.check ? t(`detail.checkLabels.${line.check}`) : "" })}
                </p>
                <p className="text-[13px] text-muted">
                  {line.by === null ? t("detail.historyBySystem", { date: date(line.at) }) : t("detail.historyBy", { date: date(line.at), name: line.by })}
                </p>
                {line.reason ? <p className="mt-1 break-words text-ink-2">{line.reason}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      {children}
    </div>
  );
}

function CheckLine({
  check,
  disabled,
  date,
  onTick,
}: {
  check: ShopCheckState;
  disabled: boolean;
  date: (iso: string) => string;
  onTick: (check: ShopCheck, seen: boolean) => void;
}) {
  const t = useTranslations("adminDesk.detail");
  const id = useId();
  return (
    <li className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={check.seen}
        disabled={disabled}
        onCheckedChange={(value) => onTick(check.check, value === true)}
        className="mt-0.5 size-5"
        aria-describedby={check.seen ? `${id}-by` : undefined}
      />
      <span>
        <Label htmlFor={id} className="text-[14.5px] font-normal text-ink">
          {t(`checkLabels.${check.check}`)}
        </Label>
        {check.seen && check.seenAt ? (
          <span id={`${id}-by`} className="mt-1 block text-[13px] text-muted">
            {t("seenBy", { name: check.seenBy ?? "", date: date(check.seenAt) })}
          </span>
        ) : null}
      </span>
    </li>
  );
}
