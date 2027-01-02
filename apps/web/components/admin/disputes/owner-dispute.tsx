"use client";

import type { OwnerDispute } from "@binah/openapi-client";
import { DISPUTE_DECISION_RULES, type DisputeDecidedAgainstName, type DisputeDecisionOutcome } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { CopyLanguage } from "@/components/catalog/copy-language";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { Label } from "@binah/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { Textarea } from "@binah/ui/components/textarea";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { DisputeThread } from "@/components/disputes/dispute-thread";
import { Link, useRouter } from "@/i18n/navigation";
import { decideDispute, decisionReasonFits, sidesOf } from "@/lib/admin-disputes";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import type { OrderRefund } from "@/lib/refunds";

const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";

/**
 * One dispute as the owner reads it (story 09-05, board Admin-litige): the order's steps, « Annoncé, puis
 * reçu » (the listing's photo beside the reader's), « Ce que chacun dit » (the thread and each party's
 * counts over 12 months), then « Décision » while it is escalated: an outcome, the books for « Rembourser
 * ces livres », whom it favours, and a reason of 10 to 500 characters, confirmed in an AlertOverlay
 * (a bottom drawer on a phone). Decided: the outcome, the side and the reason, read only.
 */
export function OwnerDisputeView({ dispute, refunds }: { dispute: OwnerDispute; refunds?: readonly OrderRefund[] }) {
  const t = useTranslations("adminDisputes.detail");
  const tDisputes = useTranslations("disputes");
  const format = useFormat();
  const when = (at: string | null) => (at ? `${format.dayMonth(at)} · ${format.clockAt(at)}` : t("steps.none"));
  const steps: [string, string][] = [
    [t("steps.createdAt"), when(dispute.order.createdAt)],
    [t("steps.paidAt"), when(dispute.order.paidAt)],
    [t("steps.acceptedAt"), when(dispute.order.acceptedAt)],
    [t("steps.readyAt"), when(dispute.order.readyAt)],
    [t("steps.handedOverAt"), `${when(dispute.order.handedOverAt)}${dispute.order.handedOverByAdmin ? ` · ${t("steps.byAdmin")}` : ""}`],
  ];
  const readerPhotos = dispute.entries.filter((entry) => entry.side === "READER").flatMap((entry) => entry.photos);

  return (
    <article aria-labelledby="owner-dispute-title" className="flex flex-col gap-9">
      <header className="border-t-2 border-ink pt-5">
        <h2 id="owner-dispute-title" className="font-mono text-[22px] text-ink">
          {t("order", { ref: dispute.orderRef })}
        </h2>
        <p className="mt-1 text-[15px] text-ink-2">{t("parties", { reader: dispute.readerName ?? t("deletedReader"), shop: dispute.storeName })}</p>
        <p className="mt-1 text-[15px] font-semibold text-ink">{t("reason", { reason: tDisputes(`reasons.${dispute.reason}`) })}</p>
      </header>

      <section aria-labelledby="owner-dispute-steps">
        <h3 id="owner-dispute-steps" className={sectionTitle}>
          {t("steps.title")} · {t(`status.${dispute.order.status}`)}
        </h3>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4 desktop:grid-cols-5">
          {steps.map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-[13px] text-muted">{term}</dt>
              <dd className="mt-0.5 font-mono text-[13.5px] text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {dispute.order.status === "READY_FOR_HANDOVER" ? (
          <p className="mt-3 text-[14.5px] text-ink-2">
            {t("stillReady")}{" "}
            <Link href={`${routes.adminOrders}/${dispute.orderRef}`} className={cn("rounded-sm font-medium text-accent-strong underline underline-offset-4", focusRing)}>
              {t("openOrder")}
            </Link>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="owner-dispute-books">
        <h3 id="owner-dispute-books" className={sectionTitle}>
          {t("books.title")}
        </h3>
        <div className="mt-3 grid gap-6 desktop:grid-cols-2">
          <ul aria-label={t("books.listing")} className="divide-y divide-line border-y border-line">
            {dispute.items.map((item) => (
              <li key={item.id} className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3 py-3">
                <Photo url={item.photoUrl ?? item.copyPhotos[0] ?? null} alt={item.title} empty={t("books.noPhoto")} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] text-ink">{item.title}</span>
                  <CopyLanguage language={item.language} className="block text-[13px] text-muted" />
                  <span className="block text-[13px] text-muted">
                    {format.price(item.unitPriceXaf)}
                    {dispute.itemIds.includes(item.id) ? <b className="ml-2 font-semibold text-accent-strong">{t("books.concerned")}</b> : null}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div>
            <p className="text-[13px] text-muted">{t("books.reader")}</p>
            {readerPhotos.length > 0 ? (
              <ul aria-label={t("books.reader")} className="mt-2 flex flex-wrap gap-2">
                {readerPhotos.map((url, index) => (
                  <li key={url}>
                    <a href={url} target="_blank" rel="noreferrer" className={cn("block rounded-tile", focusRing)}>
                      <Photo url={url} alt={`${t("books.reader")} ${index + 1}`} empty={t("books.noPhoto")} size="large" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[14px] text-ink-2">{t("books.noPhoto")}</p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="owner-dispute-said">
        <h3 id="owner-dispute-said" className={sectionTitle}>
          {t("said")}
        </h3>
        <History history={dispute.history} />
        <DisputeThread dispute={dispute} items={dispute.items} storeName={dispute.storeName} refunds={refunds} />
      </section>

      {dispute.status === "DECIDED" ? <Decided dispute={dispute} /> : dispute.status === "ESCALATED" ? <DecisionForm dispute={dispute} /> : <p className="text-[14.5px] text-ink-2">{t("notEscalated")}</p>}
    </article>
  );
}

/** A photo of the order, or « Pas de photo » in its place; Cloudinary photos seen by the admin only: not for next/image's cache. */
function Photo({ url, alt, empty, size = "small" }: { url: string | null; alt: string; empty: string; size?: "small" | "large" }) {
  const box = size === "small" ? "size-16" : "size-[86px] desktop:size-[110px]";
  if (!url)
    return (
      <span className={cn("flex items-center justify-center rounded-tile bg-mist text-[11px] text-muted", box)}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{empty}</span>
      </span>
    );
  // oxlint-disable-next-line nextjs/no-img-element
  return <img src={url} alt={alt} className={cn("rounded-tile bg-mist object-cover", box)} />;
}

/** Each party's counts over 12 months: numbers only, no label nor score. */
function History({ history }: { history: OwnerDispute["history"] }) {
  const t = useTranslations("adminDisputes.detail.history");
  const rows = [
    { who: t("reader"), values: [t("opened", { count: history.reader.opened }), t("refunded", { count: history.reader.refunded }), t("against", { count: history.reader.decidedAgainst })] },
    { who: t("shop"), values: [t("received", { count: history.shop.received }), t("refunded", { count: history.shop.refunded }), t("againstShop", { count: history.shop.decidedAgainst })] },
  ];
  return (
    <dl aria-label={t("title")} className="mt-3 grid gap-3 border-y border-line py-4 desktop:grid-cols-2">
      {rows.map((row) => (
        <div key={row.who}>
          <dt className="text-[13px] text-muted">
            {row.who} · {t("title")}
          </dt>
          <dd className="mt-0.5 text-[14.5px] text-ink">{row.values.join(" · ")}</dd>
        </div>
      ))}
    </dl>
  );
}

function Decided({ dispute }: { dispute: OwnerDispute }) {
  const t = useTranslations("adminDisputes");
  const format = useFormat();
  return (
    <section aria-labelledby="owner-dispute-decided" className="border-t-2 border-ink pt-5">
      <h3 id="owner-dispute-decided" className="font-serif text-[26px] text-ink">
        {t("detail.decided.title")}
      </h3>
      <p className="mt-2 text-[15.5px] font-semibold text-ink">
        {dispute.outcome ? t(`decision.outcomes.${dispute.outcome}`) : null}
        {dispute.decidedAgainst ? ` · ${t(`detail.decided.against.${dispute.decidedAgainst}`)}` : null}
      </p>
      {dispute.badFaith ? <p className="mt-1 text-[15px] text-ink">{t("detail.decided.badFaith")}</p> : null}
      {dispute.decisionReason ? <p className="mt-1 text-[15px] whitespace-pre-line text-ink-2">{dispute.decisionReason}</p> : null}
      {dispute.decidedAt ? <p className="mt-2 font-mono text-[12.5px] text-muted">{t("detail.decided.on", { day: format.dayMonth(dispute.decidedAt), time: format.clockAt(dispute.decidedAt) })}</p> : null}
    </section>
  );
}

/** « Décision »: the outcome, the books (« Rembourser ces livres »), the side, the reason; checked here, then by the API. */
function DecisionForm({ dispute }: { dispute: OwnerDispute }) {
  const t = useTranslations("adminDisputes.decision");
  const tAdmin = useTranslations("adminDisputes");
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const concerned = dispute.items.filter((item) => dispute.itemIds.includes(item.id));
  const outcomes = DISPUTE_DECISION_RULES.outcomes.filter((outcome) => outcome !== "REFUND_ITEMS" || concerned.length > 0);
  // Nothing chosen at first (review 09-05 round 1): a verdict is never recorded by a radio left as it was.
  const [outcome, setOutcome] = useState<DisputeDecisionOutcome | null>(null);
  const [side, setSide] = useState<DisputeDecidedAgainstName | null>(null);
  // « Fausse déclaration » (story 18-01): of the side chosen now, never carried to the other one.
  const [badFaith, setBadFaith] = useState(false);
  const [books, setBooks] = useState<string[]>(() => concerned.map((item) => item.id));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<"outcome" | "side" | "short" | "books" | null>(null);
  const [asking, setAsking] = useState(false);
  const sides = outcome ? sidesOf(outcome) : [];
  const quantityOf = (ids: readonly string[]) => dispute.items.filter((item) => ids.includes(item.id)).reduce((sum, item) => sum + item.quantity, 0);
  // Every line of the order ticked is the whole order: the API stores REFUND_ALL, so the confirmation says it (review 09-05 round 2).
  const wholeOrder = outcome === "REFUND_ITEMS" && dispute.items.every((item) => books.includes(item.id));
  const shownOutcome = wholeOrder ? "REFUND_ALL" : outcome;
  const refunded = outcome === "REFUND_ALL" ? quantityOf(dispute.items.map((item) => item.id)) : outcome === "REFUND_ITEMS" ? quantityOf(books) : 0;

  function choose(next: DisputeDecisionOutcome) {
    setOutcome(next);
    // A side that does not go with the new outcome is dropped, never replaced by another: the owner picks it.
    if (side && !sidesOf(next).includes(side)) chooseSide(null);
    setProblem(null);
  }

  function chooseSide(next: DisputeDecidedAgainstName | null) {
    if (next !== side) setBadFaith(false);
    setSide(next);
  }

  function ask() {
    if (!outcome) return setProblem("outcome");
    if (outcome === "REFUND_ITEMS" && books.length === 0) return setProblem("books");
    if (!decisionReasonFits(reason)) {
      setProblem("short");
      field.current?.focus();
      return;
    }
    if (!side) return setProblem("side");
    setAsking(true);
  }

  async function send() {
    if (!outcome || !side) return;
    const answer = await trackLoading(decideDispute(dispute.id, { outcome, decidedAgainst: side, reason, ...(badFaith ? { badFaith } : {}), ...(outcome === "REFUND_ITEMS" ? { itemIds: books } : {}) }));
    if (answer.ok) toast.success(t("done", { ref: dispute.orderRef }));
    // Refused by the desk's gate: the page read again shows the 404 or the code screen, nothing to say here.
    else if (answer.error !== "refused") toast[answer.error === "failed" || answer.error === "invalid" ? "error" : "info"](tAdmin(`errors.${answer.error}`));
    router.refresh();
  }

  return (
    <section aria-labelledby="owner-dispute-decision" className="border-t-2 border-ink pt-5">
      <h3 id="owner-dispute-decision" className="font-serif text-[26px] text-ink">
        {t("title")}
      </h3>
      <div className="mt-4 grid gap-7 desktop:grid-cols-2">
        <FieldSet className="gap-0">
          <FieldLegend variant="label" className="mb-0 text-[13px] font-normal text-muted">{t("outcome")}</FieldLegend>
          <RadioGroup value={outcome ?? ""} onValueChange={(value) => choose(value as DisputeDecisionOutcome)} aria-label={t("outcome")} className="mt-2 gap-0 border-t border-line">
            {outcomes.map((value) => (
              <Label key={value} htmlFor={`${id}-${value}`} className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
                <RadioGroupItem id={`${id}-${value}`} value={value} />
                <span className="text-[15px] font-semibold text-ink">{t(`outcomes.${value}`)}</span>
              </Label>
            ))}
          </RadioGroup>
          {problem === "outcome" ? (
            <p role="alert" className="mt-1.5 text-[13px] text-danger">
              {t("outcomeNone")}
            </p>
          ) : null}
          {outcome === "REFUND_ITEMS" ? (
            <FieldSet className="mt-4 gap-0">
              <FieldLegend variant="label" className="mb-0 text-[13px] font-normal text-muted">
                {t("books")}
              </FieldLegend>
              <ul className="mt-2 flex flex-col gap-2.5">
                {concerned.map((item) => (
                  <li key={item.id}>
                    <Label htmlFor={`${id}-book-${item.id}`} className="flex cursor-pointer items-center gap-3 text-[15px] font-normal text-ink">
                      <Checkbox
                        id={`${id}-book-${item.id}`}
                        checked={books.includes(item.id)}
                        onCheckedChange={(checked) => {
                          setBooks((ids) => (checked === true ? [...ids, item.id] : ids.filter((book) => book !== item.id)));
                          setProblem(null);
                        }}
                      />
                      <span>
                        {item.title}
                        <CopyLanguage language={item.language} className="block text-[13px] text-muted" />
                      </span>
                    </Label>
                  </li>
                ))}
              </ul>
              {problem === "books" ? (
                <p role="alert" className="mt-1.5 text-[13px] text-danger">
                  {t("booksNone")}
                </p>
              ) : null}
            </FieldSet>
          ) : null}
        </FieldSet>
        <div>
          {outcome ? (
            <FieldSet className="gap-0">
              <FieldLegend variant="label" className="mb-0 text-[13px] font-normal text-muted">{t("side")}</FieldLegend>
              <RadioGroup value={side ?? ""} onValueChange={(value) => chooseSide(value as DisputeDecidedAgainstName)} aria-label={t("side")} className="mt-2 gap-0 border-t border-line">
                {sides.map((value) => (
                  <Label key={value} htmlFor={`${id}-side-${value}`} className="grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
                    <RadioGroupItem id={`${id}-side-${value}`} value={value} />
                    <span className="text-[15px] text-ink">{t(`sides.${value}`)}</span>
                  </Label>
                ))}
              </RadioGroup>
              <p className="mt-1.5 text-[12.5px] text-muted">{t("sideHelp")}</p>
              {side === "SHOP" || side === "READER" ? (
                <Label htmlFor={`${id}-bad-faith`} className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-normal text-ink">
                  <Checkbox id={`${id}-bad-faith`} checked={badFaith} onCheckedChange={(checked) => setBadFaith(checked === true)} />
                  {t(`badFaith.${side}`)}
                </Label>
              ) : null}
              {problem === "side" ? (
                <p role="alert" className="mt-1.5 text-[13px] text-danger">
                  {t("sideNone")}
                </p>
              ) : null}
            </FieldSet>
          ) : null}
          <Label htmlFor={`${id}-reason`} className="mt-5 block text-[13px] font-normal text-muted">
            {t("reason")}
          </Label>
          <Textarea
            ref={field}
            id={`${id}-reason`}
            value={reason}
            maxLength={DISPUTE_DECISION_RULES.reasonMax}
            rows={4}
            aria-invalid={problem === "short" || undefined}
            aria-describedby={`${id}-hint${problem === "short" ? ` ${id}-short` : ""}`}
            onChange={(event) => {
              setReason(event.target.value);
              setProblem(null);
            }}
            className="mt-2 min-h-28 rounded-field border-line bg-surface px-3.5 py-3 text-[15px] text-ink"
          />
          <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-muted">
            {t("reasonHint", { min: DISPUTE_DECISION_RULES.reasonMin, max: DISPUTE_DECISION_RULES.reasonMax })}
          </p>
          {problem === "short" ? (
            <p id={`${id}-short`} role="alert" className="mt-1.5 text-[13px] text-danger">
              {t("reasonShort", { min: DISPUTE_DECISION_RULES.reasonMin })}
            </p>
          ) : null}
        </div>
      </div>
      <p className="mt-5 text-[14px] text-ink-2">{t("money")}</p>
      <Button type="button" variant="ink" size="lg" className="mt-4 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8" onClick={ask}>
        {t("submit")}
      </Button>
      <AlertOverlay
        open={asking}
        onOpenChange={setAsking}
        title={t("confirm.title", { ref: dispute.orderRef })}
        description={
          shownOutcome && side
            ? `${t("confirm.choice", { outcome: t(`outcomes.${shownOutcome}`), count: refunded, side: tAdmin(`detail.decided.against.${side}`) })} ${badFaith ? `${t("confirm.badFaith")} ` : ""}${t("confirm.description")} ${shownOutcome === "NO_REFUND" ? t("confirm.noRefund") : t("money")}`
            : t("confirm.description")
        }
        cancelLabel={t("confirm.cancel")}
        confirmLabel={t("confirm.action")}
        onConfirm={() => {
          void send();
          return true;
        }}
      />
    </section>
  );
}
