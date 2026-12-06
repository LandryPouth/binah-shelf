"use client";

import type { MergeLevel, QueuedReference, ReferenceDetail as Detail, SellerEdition } from "@binah/openapi-client";
import { formatXaf, SHOP_REVIEW_RULES } from "@binah/shared";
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
import {
  approveReference,
  checkCorrection,
  correctionChanges,
  correctionForm,
  type CorrectionForm,
  correctReference,
  fetchReference,
  mergeReference,
  refuseReference,
} from "@/lib/admin-references";
import { type DeskError, type DeskOutcome, reasonFits } from "@/lib/admin-shops";
import type { ProposalErrors } from "@/lib/edition-proposals";
import { ReferenceFields } from "@/components/seller/reference-fields";
import { MergePicker } from "./merge-picker";

/** The refusals with something to change in the form or the choice: said in place, the detail stays open. */
const SAID_IN_PLACE: DeskError[] = ["isbnInvalid", "isbnExists", "isbnPending", "workApproved", "workHasEditions", "nothingToCorrect", "targetGone"];

/** What the detail opens on: the reference, its correction, or its merge. */
export type ReferenceMode = "view" | "correct" | "merge";

/** Dates of the desk read in the platform's country. */
const TIME_ZONE = "Africa/Douala";
const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";
const rowGrid = "grid grid-cols-[minmax(0,1fr)] gap-1 border-b border-line pb-3 desktop:grid-cols-[150px_minmax(0,1fr)] desktop:gap-x-6";
const footerButton = "h-12 px-5 text-[14.5px]";

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; detail: Detail };

/**
 * A book reference opened from the guichet (story 04-05): the shared Overlay with every field of
 * the work and the edition, the proposing shop, the attached copies, the possible duplicate side
 * by side and the history. Its decisions: « Valider », « Corriger » (the fields, then « Corriger
 * et valider »), « Fusionner » (the merge picker, confirmed by an AlertOverlay) and « Refuser »
 * (a reason of 10–500 characters, confirmed by an AlertOverlay). The admin's own shop's reference
 * and a reference already decided show no decision. The API decides every rule again.
 */
export function ReferenceDetail({
  reference,
  initialMode,
  onClose,
  onDecided,
}: {
  reference: QueuedReference;
  initialMode: ReferenceMode;
  onClose: () => void;
  onDecided: () => void;
}) {
  const t = useTranslations("adminDesk.reference");
  const desk = useTranslations("adminDesk");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<ReferenceMode>(initialMode);
  const [form, setForm] = useState<CorrectionForm | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ProposalErrors>({});
  const [attemptFields, setAttemptFields] = useState(0);
  const [target, setTarget] = useState<{ level: MergeLevel; edition: SellerEdition } | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<"refuse" | "merge" | null>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const named = { title: reference.title };

  useEffect(() => {
    let live = true;
    void fetchReference(reference.id).then((outcome) => {
      if (!live) return;
      setLoad(outcome.ok ? { kind: "ready", detail: outcome.detail } : { kind: "failed" });
      if (outcome.ok) setForm(correctionForm(outcome.detail));
    });
    return () => {
      live = false;
    };
  }, [reference.id, attempt]);

  const detail = load.kind === "ready" ? load.detail : null;
  const decidable = Boolean(detail && !detail.ownedByYou && detail.edition.status === "PENDING_REVIEW");

  async function decide(run: () => Promise<DeskOutcome>, success: string) {
    if (pending) return;
    setConfirming(null);
    setNotice(null);
    setPending(true);
    const outcome = await run();
    setPending(false);
    if (outcome.ok) toast.success(success);
    else if (outcome.error === "notPending" || outcome.error === "crossed") toast.info(desk(`errors.${outcome.error}`));
    else if (SAID_IN_PLACE.includes(outcome.error))
      // Something to change in the form or the choice: said in place, the detail stays open.
      setNotice(desk(`errors.${outcome.error}`));
    else toast.error(desk(`errors.${outcome.error}`));
    if (outcome.ok || outcome.error === "notPending" || outcome.error === "crossed") onDecided();
  }

  function correct() {
    if (!detail || !form) return;
    // The rules of 04-04, said at their field before anything is sent (P3-12).
    const errors = checkCorrection(detail, form);
    setFieldErrors(errors);
    setAttemptFields((n) => n + 1);
    if (Object.keys(errors).length > 0) return;
    const changes = correctionChanges(detail, form);
    if (Object.keys(changes).length === 0) {
      setNotice(t("correction.nothing"));
      return;
    }
    void decide(() => correctReference(reference.id, changes), t("corrected", named));
  }

  function needsReason(): boolean {
    if (reasonFits(reason)) return false;
    setReasonError(true);
    reasonField.current?.focus();
    return true;
  }

  const footer = !decidable ? undefined : mode === "correct" ? (
    <>
      <Button type="button" variant="outline" className={footerButton} disabled={pending} onClick={() => setMode("view")}>
        {t("correction.cancel")}
      </Button>
      <Button type="button" variant="ink" className={footerButton} disabled={pending} onClick={correct}>
        {t("correction.submit")}
      </Button>
    </>
  ) : mode === "merge" ? (
    <>
      <Button type="button" variant="outline" className={footerButton} disabled={pending} onClick={() => setMode("view")}>
        {t("mergePicker.cancel")}
      </Button>
      <Button type="button" variant="ink" className={footerButton} disabled={pending} onClick={() => (target ? setConfirming("merge") : setNotice(t("mergePicker.pick")))}>
        {t("mergePicker.submit")}
      </Button>
    </>
  ) : (
    <>
      <Button type="button" variant="destructive" className={footerButton} disabled={pending} onClick={() => !needsReason() && setConfirming("refuse")}>
        {desk("decide.refuse")}
      </Button>
      <Button type="button" variant="outline" className={footerButton} disabled={pending} onClick={() => setMode("merge")}>
        {t("merge")}
      </Button>
      <Button type="button" variant="outline" className={footerButton} disabled={pending} onClick={() => setMode("correct")}>
        {t("correct")}
      </Button>
      <Button type="button" variant="ink" className={footerButton} disabled={pending} onClick={() => decide(() => approveReference(reference.id), t("approved", named))}>
        {t("approve")}
      </Button>
    </>
  );

  return (
    <>
      <Overlay
        open
        onOpenChange={(open) => !open && onClose()}
        title={t("title", { title: reference.title, author: reference.author })}
        description={t("createdBy", { shop: reference.shop.name })}
        closeLabel={desk("detail.close")}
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
            label={desk("detail.failed.label")}
            title={desk("detail.failed.title")}
            description={desk("detail.failed.description")}
            retry={{
              label: desk("detail.failed.retry"),
              onClick: () => {
                setLoad({ kind: "loading" });
                setAttempt((n) => n + 1);
              },
            }}
          />
        ) : (
          <div className="flex flex-col gap-7 text-[14.5px] text-ink">
            {load.detail.ownedByYou ? <p className="border-l-2 border-accent pl-4 font-medium text-accent-strong">{t("own")}</p> : null}
            {notice ? (
              <p role="alert" className="border-l-2 border-danger pl-4 text-danger">
                {notice}
              </p>
            ) : null}
            {decidable && mode === "correct" && form ? (
              <CorrectionFields
                detail={load.detail}
                form={form}
                errors={fieldErrors}
                attempt={attemptFields}
                onChange={(patch) => {
                  setForm({ ...form, ...patch });
                  setNotice(null);
                }}
              />
            ) : decidable && mode === "merge" ? (
              <MergePicker
                detail={load.detail}
                chosen={target}
                onChoose={(level, edition) => {
                  setNotice(null);
                  setTarget({ level, edition });
                }}
              />
            ) : null}
            <ReferenceBody detail={load.detail} />
            {decidable && mode === "view" ? (
              <div>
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
                  aria-describedby={`${id}-hint${reasonError ? ` ${id}-error` : ""}`}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setReasonError(false);
                  }}
                  className="mt-2 min-h-24 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
                />
                <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
                  {t("detail.reasonHint", { min: SHOP_REVIEW_RULES.reasonMin, max: SHOP_REVIEW_RULES.reasonMax })}{" "}
                  <span aria-live="polite">{desk("detail.reasonCount", { count: reason.length, max: SHOP_REVIEW_RULES.reasonMax })}</span>
                </p>
                {reasonError ? (
                  <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
                    {desk("detail.reasonShort", { min: SHOP_REVIEW_RULES.reasonMin })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </Overlay>
      <AlertOverlay
        open={confirming === "refuse"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("confirmRefuse.title", named)}
        description={t("confirmRefuse.description")}
        cancelLabel={t("confirmRefuse.cancel")}
        confirmLabel={desk("decide.refuse")}
        destructive
        onConfirm={() => decide(() => refuseReference(reference.id, reason), t("refused", named))}
      />
      <AlertOverlay
        open={confirming === "merge"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("confirmMerge.title", { title: reference.title, target: target?.edition.title ?? "" })}
        description={t("confirmMerge.description")}
        cancelLabel={t("confirmMerge.cancel")}
        confirmLabel={t("mergePicker.submit")}
        onConfirm={() =>
          target && decide(() => mergeReference(reference.id, target.level, target.level === "WORK" ? target.edition.workId : target.edition.id), t("merged", named))
        }
      />
    </>
  );
}

/** The correction form: every field of the work for a new book, the edition's always, with 04-04's rules (P3-11). */
function CorrectionFields({
  detail,
  form,
  errors,
  attempt,
  onChange,
}: {
  detail: Detail;
  form: CorrectionForm;
  errors: ProposalErrors;
  attempt: number;
  onChange: (patch: Partial<CorrectionForm>) => void;
}) {
  const t = useTranslations("adminDesk.reference");
  const id = useId();
  return (
    <section aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className={sectionTitle}>
        {t("correction.title")}
      </h3>
      <p className="mt-1.5 text-[13px] text-muted">{detail.newWork ? t("correction.hint") : t("detail.otherEdition")}</p>
      <ReferenceFields id={id} withWork={detail.newWork} values={form} errors={errors} attempt={attempt} onChange={onChange} allOpen />
    </section>
  );
}

/** Every field, the shop, the copies, the duplicate side by side, the history. */
function ReferenceBody({ detail }: { detail: Detail }) {
  const t = useTranslations("adminDesk.reference.detail");
  const book = useTranslations("book");
  const filters = useTranslations("search.filters");
  const format = useFormatter();
  const id = useId();
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
  const shown = (value: string | number | null | undefined) => (value === null || value === undefined || value === "" ? t("empty") : String(value));
  const formatName = (value: string | null) => (value ? t(`formats.${value as "POCHE"}`) : t("empty"));

  const work: [string, string][] = [
    [t("fields.title"), detail.work.title],
    [t("fields.author"), detail.work.author],
    [t("fields.language"), shown(detail.work.language)],
    [t("fields.rayon"), detail.work.rayon ? filters(`rayonNames.${detail.work.rayon}`) : t("empty")],
    [t("fields.summary"), shown(detail.work.summary)],
    [t("status"), t(`statuses.${detail.work.status}`)],
  ];
  const edition: [string, string][] = [
    [t("fields.isbn"), shown(detail.edition.isbn)],
    ...(detail.edition.refusedIsbn ? [[t("fields.refusedIsbn"), detail.edition.refusedIsbn] as [string, string]] : []),
    [t("fields.publisher"), shown(detail.edition.publisher)],
    [t("fields.publishedYear"), shown(detail.edition.publishedYear)],
    [t("fields.format"), formatName(detail.edition.format)],
    [t("fields.pages"), shown(detail.edition.pages)],
    [t("status"), t(`statuses.${detail.edition.status}`)],
  ];
  const dup = detail.duplicate;

  return (
    <>
      <p className="text-[13px] text-muted">{t("submitted", { date: date(detail.submittedAt), shop: detail.shop.name })}</p>
      {[
        ["work", t("work"), work],
        ["edition", t("edition"), edition],
      ].map(([key, title, rows]) => (
        <section key={key as string} aria-labelledby={`${id}-${key as string}`}>
          <h3 id={`${id}-${key as string}`} className={sectionTitle}>
            {title as string}
          </h3>
          <dl className="mt-2.5 flex flex-col gap-3">
            {(rows as [string, string][]).map(([label, value]) => (
              <div key={label} className={rowGrid}>
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
              </div>
            ))}
          </dl>
          {key === "edition" && detail.edition.reviewNote ? <p className="mt-3 border-l-2 border-danger pl-4 break-words text-danger">{detail.edition.reviewNote}</p> : null}
        </section>
      ))}

      <section aria-labelledby={`${id}-copies`}>
        <h3 id={`${id}-copies`} className={sectionTitle}>
          {t("copies", { count: detail.copies.length })}
        </h3>
        {detail.copies.length === 0 ? (
          <p className="mt-2.5 text-muted">{t("copiesEmpty")}</p>
        ) : (
          <ul className="mt-2.5 flex flex-col gap-2.5">
            {detail.copies.map((copy) => (
              <li key={copy.id} className="flex flex-col gap-2">
                <span className="min-w-0 break-words">
                  {t("copy", { condition: book(`conditions.${copy.condition}`), price: formatXaf(copy.priceXaf), shop: copy.shopName })}
                  <span className="text-muted"> · {t(`copyStatuses.${copy.status}`)}</span>
                </span>
                {/* Every photo of the copy, in its order (story 04-03); the legacy main photo alone for an older copy. */}
                <span className="flex flex-wrap gap-1.5" data-slot="copy-photos">
                  {(copy.photos.length ? copy.photos : copy.photoUrl ? [copy.photoUrl] : []).map((src, index) => (
                    // Already allowed URLs (the API's allowedPhotoUrl), drawn as BookCover draws one.
                    <img
                      key={`${src}-${index}`}
                      src={src}
                      alt={t("copyPhoto", { position: index + 1 })}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-[96px] w-[72px] shrink-0 rounded-cover bg-mist object-cover"
                    />
                  ))}
                  {copy.photos.length === 0 && !copy.photoUrl ? <span className="text-[13px] text-muted">{t("copyNoPhoto")}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {dup ? (
        <section aria-labelledby={`${id}-dup`}>
          <h3 id={`${id}-dup`} className={sectionTitle}>
            {t("duplicate", { score: dup.score })}
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-4">
            {[
              [t("thisOne"), detail.work.title, detail.work.author, detail.edition.isbn, detail.edition.publisher, detail.edition.publishedYear, null],
              [t("existing"), dup.title, dup.author, dup.isbn, dup.publisher, dup.publishedYear, t(`duplicateStatuses.${dup.status}`)],
            ].map(([heading, title, author, isbn, publisher, year, status]) => (
              <div key={heading as string} className="min-w-0 border-l-2 border-line pl-3">
                <p className="text-[12.5px] text-muted">{heading as string}</p>
                <p className="mt-1 font-serif text-lg leading-tight break-words">{title as string}</p>
                <p className="break-words text-ink-2">{author as string}</p>
                <p className="mt-1 text-[13px] break-words text-muted">
                  {[shown(isbn as string | null), shown(publisher as string | null), shown(year as number | null)].join(" · ")}
                </p>
                {status ? <p className="mt-1 text-[13px] text-accent-strong">{status as string}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby={`${id}-history`}>
        <h3 id={`${id}-history`} className={sectionTitle}>
          {t("history")}
        </h3>
        {detail.history.length === 0 ? (
          <p className="mt-2.5 text-muted">{t("historyEmpty")}</p>
        ) : (
          <ol className="mt-2.5 flex flex-col gap-3">
            {detail.history.map((line, index) => (
              <li key={`${line.at}-${index}`} className="border-l-2 border-line pl-4">
                <p className="font-medium">{t(`decisions.${line.decision}`)}</p>
                <p className="text-[13px] text-muted">{t("historyBy", { date: date(line.at), name: line.by })}</p>
                {line.reason ? <p className="mt-1 break-words text-ink-2">{line.reason}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
