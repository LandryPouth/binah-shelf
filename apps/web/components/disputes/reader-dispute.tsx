"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { BookCover } from "@binah/ui/components/book-cover";
import { Button } from "@binah/ui/components/button";
import { CopyLanguage } from "@/components/catalog/copy-language";
import { Checkbox } from "@binah/ui/components/checkbox";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { Label } from "@binah/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { EmptyState } from "@binah/ui/components/states";
import { DISPUTE_RULES, type DisputeReason } from "@binah/shared";
import { ChevronLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { allItemsOf, type DisputeView, disputeIsOpen, disputeTextFits, escalateDispute, openDispute, photosNeeded, resolveDispute, sendDisputeMessage } from "@/lib/disputes";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { REQUEST_COVERS } from "@/lib/photo-upload";
import { DisputePhotos, type DisputePhotosState } from "./dispute-photos";
import { DisputeReply, DisputeText, sendRoom, useDisputeRefusal } from "./dispute-reply";
import { DisputeStatusLine, DisputeThread } from "./dispute-thread";
import type { OrderRefund } from "@/lib/refunds";

/**
 * « Un souci avec cette commande ? » (story 09-04, boards Litige and Litige-mobile): the reader's
 * form while the window is open (a reason of the closed list, the books concerned, a few words, a
 * photo only when the reason needs one), then the dispute's thread with « Répondre », « Marquer
 * comme résolu » and « Demander l'aide de Binah Shelf » (from 24 h after the opening). Every write
 * answers the view read again. No money moves here: a refund is sent with the payment (epic 08).
 */
export function ReaderDispute({ view: initial, refunds }: { view: DisputeView; refunds?: readonly OrderRefund[] }) {
  const t = useTranslations("disputes");
  const [view, setView] = useState(initial);
  const open = disputeIsOpen(view.dispute);
  // A settled dispute stays shown (its thread is the record); another may be opened from it while the window lasts.
  const [asking, setAsking] = useState(false);
  const canOpen = !open && view.openable.length > 0;
  const showForm = canOpen && (view.dispute === null || asking);
  return (
    <article data-slot="dispute" className="pb-24">
      <header className="pb-5 desktop:pb-[30px]">
        <Link href={`${routes.orders}/${view.orderRef}`} className="inline-flex items-center gap-1 text-[13.5px] text-muted no-underline hover:text-ink">
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
          {t("back", { ref: view.orderRef })}
        </Link>
        <h1 className="mt-4 font-serif text-[34px] leading-[1.02] text-ink desktop:text-[48px]">{showForm ? t("form.title") : t("thread.heading")}</h1>
        {showForm ? (
          <p className="mt-3 max-w-[620px] text-base text-ink-2">{t("form.lede", { shop: view.storeName })}</p>
        ) : view.dispute ? (
          <DisputeStatusLine dispute={view.dispute} side="reader" storeName={view.storeName} className="mt-3 max-w-[620px] text-base" />
        ) : null}
        {showForm ? (
          // The form lists the books only when there are several: one book is named here (story 15-15).
          view.items.length === 1 ? <BooksNamed items={view.items} /> : null
        ) : view.dispute ? (
          <BooksNamed items={disputedItems(view.items, view.dispute.itemIds)} />
        ) : null}
      </header>

      <div className="grid gap-8 desktop:grid-cols-[minmax(0,1fr)_340px] desktop:items-start desktop:gap-11">
        <div className="min-w-0">
          {showForm ? (
            <OpenForm
              view={view}
              onOpened={(next) => {
                setAsking(false);
                setView(next);
              }}
            />
          ) : view.dispute ? (
            <>
              <ReaderThread view={view} refunds={refunds} onView={setView} />
              {canOpen ? (
                <Button type="button" variant="outline" className="mt-8 h-11.5 rounded-full px-5.5" onClick={() => setAsking(true)}>
                  {t("form.another")}
                </Button>
              ) : null}
            </>
          ) : (
            <EmptyState linkAs={Link} level={2} label={t("closed.label")} title={t("closed.title")} description={t("closed.description")} actions={[{ href: `${routes.orders}/${view.orderRef}`, label: t("closed.action"), variant: "ink" }]} />
          )}
        </div>
        <HowItGoes shop={view.storeName} />
      </div>
    </article>
  );
}

/** The books the dispute is about; all of them when it names none. */
function disputedItems(items: DisputeView["items"], ids: string[]) {
  return ids.length > 0 ? items.filter((item) => ids.includes(item.id)) : items;
}

/** A line per book: its title and the language ordered. */
function BooksNamed({ items }: { items: DisputeView["items"] }) {
  return (
    <ul data-slot="dispute-books" className="mt-2 text-[14.5px] text-ink-2">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="font-serif text-[19px] text-ink">{item.title}</span>
          <CopyLanguage language={item.language} className="text-muted" />
        </li>
      ))}
    </ul>
  );
}

/** The form's questions, in the serif of board Litige (`data-[variant=legend]` beats the FieldLegend's own size). */
const legendClass = "mb-3 font-serif font-normal leading-[1.05] text-ink data-[variant=legend]:text-[26px] desktop:data-[variant=legend]:text-[30px]";

function OpenForm({ view, onOpened }: { view: DisputeView; onOpened: (view: DisputeView) => void }) {
  const t = useTranslations("disputes");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const price = useFormat().price;
  const id = useId();
  const [reason, setReason] = useState<DisputeReason | null>(view.openable.length === 1 ? (view.openable[0] as DisputeReason) : null);
  // A one-book order has its book ticked.
  const [itemIds, setItemIds] = useState<string[]>(view.items.length === 1 ? [view.items[0]!.id] : []);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<DisputePhotosState>({ ids: [], busy: false });
  const [errors, setErrors] = useState<{ reason?: string; items?: string; text?: string; photos?: string }>({});
  const [busy, setBusy] = useState(false);
  const wholeOrder = reason !== null && allItemsOf(reason);
  const needed = reason ? photosNeeded(reason) : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = {
      reason: reason ? undefined : t("form.errors.reason"),
      items: !reason || wholeOrder || itemIds.length > 0 ? undefined : t("form.errors.items"),
      text: disputeTextFits(text) ? undefined : t("form.errors.text", { min: DISPUTE_RULES.textMin, max: DISPUTE_RULES.textMax }),
      photos: photos.ids.length >= needed ? undefined : t("form.errors.photos"),
    };
    setErrors(found);
    if (!reason || Object.values(found).some(Boolean)) return;
    setBusy(true);
    const outcome = await trackLoading(openDispute(view.orderRef, { reason, text, ...(wholeOrder ? {} : { itemIds }), ...(needed > 0 ? { photoIds: photos.ids } : {}) }));
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("form.sent", { shop: view.storeName }));
      return onOpened(outcome.view);
    }
    const sentence = refusal(outcome);
    if (outcome.contact) setErrors({ text: sentence ?? undefined });
    else if (sentence) toast.error(sentence);
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-9">
      <FieldSet>
        <FieldLegend className={legendClass}>{t("form.reason")}</FieldLegend>
        <RadioGroup
          value={reason ?? ""}
          onValueChange={(value) => {
            setReason(value as DisputeReason);
            setErrors((was) => ({ ...was, reason: undefined, photos: undefined }));
          }}
          aria-label={t("form.reason")}
          aria-invalid={errors.reason ? true : undefined}
          className="gap-0 border-t border-line"
        >
          {view.openable.map((value) => (
            <Label key={value} htmlFor={`${id}-${value}`} className="grid min-h-11 cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
              <RadioGroupItem id={`${id}-${value}`} value={value} />
              <span className="text-[15px] text-ink">{t(`reasons.${value}`)}</span>
            </Label>
          ))}
        </RadioGroup>
        {errors.reason ? (
          <p role="alert" className="mt-2 text-[13px] text-accent-strong">
            {errors.reason}
          </p>
        ) : null}
      </FieldSet>

      {reason && !wholeOrder && view.items.length > 1 ? (
        <FieldSet>
          <FieldLegend className={legendClass}>{t("form.books")}</FieldLegend>
          <ul className="divide-y divide-line border-y border-line">
            {view.items.map((item) => {
              const box = `${id}-item-${item.id}`;
              return (
                <li key={item.id} className="grid min-h-11 grid-cols-[auto_44px_minmax(0,1fr)_auto] items-center gap-3.5 py-3">
                  <Checkbox
                    id={box}
                    className="size-5"
                    checked={itemIds.includes(item.id)}
                    onCheckedChange={(next) => {
                      setItemIds((was) => (next === true ? [...was, item.id] : was.filter((other) => other !== item.id)));
                      setErrors((was) => ({ ...was, items: undefined }));
                    }}
                  />
                  <Label htmlFor={box} className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-tile bg-mist">
                    <BookCover title={item.title} author={item.author} photo={item.photoUrl ? { src: item.photoUrl, alt: "" } : undefined} className={item.photoUrl ? "w-full" : "w-[70%]"} />
                  </Label>
                  <Label htmlFor={box} className="block min-w-0 font-normal">
                    <span className="block font-serif text-[19px] leading-[1.15] text-ink">{item.title}</span>
                    <span className="block text-[13px] text-muted">{item.author}</span>
                    <CopyLanguage language={item.language} className="block text-[13px] text-muted" />
                  </Label>
                  <span className="self-start font-mono text-[15px] whitespace-nowrap text-ink">{price(item.unitPriceXaf * item.quantity)}</span>
                </li>
              );
            })}
          </ul>
          {errors.items ? (
            <p role="alert" className="mt-2 text-[13px] text-accent-strong">
              {errors.items}
            </p>
          ) : null}
        </FieldSet>
      ) : null}

      <FieldSet className="gap-5">
        <FieldLegend className={legendClass}>{t("form.tell")}</FieldLegend>
        <DisputeText
          id={`${id}-text`}
          label={t("form.textLabel")}
          placeholder={t("form.textPlaceholder")}
          value={text}
          onChange={(value) => {
            setText(value);
            setErrors((was) => ({ ...was, text: undefined }));
          }}
          error={errors.text}
        />
        {needed > 0 ? (
          <div>
            <DisputePhotos base={REQUEST_COVERS} label={t("form.photos")} hint={t("form.photosHint")} onChange={setPhotos} />
            {errors.photos ? (
              <p role="alert" className="mt-1.5 text-[13px] text-accent-strong">
                {errors.photos}
              </p>
            ) : null}
          </div>
        ) : null}
      </FieldSet>

      <div className={sendRoom}>
        <Button type="submit" variant="ink" className="h-12 w-full rounded-full px-8 text-[15px] desktop:w-auto" disabled={busy || photos.busy} aria-busy={busy || undefined}>
          {busy ? t("form.busy") : t("form.send")}
        </Button>
        <p className="mt-4 max-w-[560px] text-[13px] text-muted">
          {t.rich("form.footnote", { faq: (chunks) => <Link href={`${routes.help}#faq-title`} className="text-ink-2 underline underline-offset-2 hover:text-ink">{chunks}</Link> })}
        </p>
      </div>
    </form>
  );
}

function ReaderThread({ view, refunds, onView }: { view: DisputeView; refunds?: readonly OrderRefund[]; onView: (view: DisputeView) => void }) {
  const t = useTranslations("disputes");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const format = useFormat();
  const [confirming, setConfirming] = useState<"resolve" | "escalate" | null>(null);
  const [busy, setBusy] = useState(false);
  const dispute = view.dispute!;
  const open = disputeIsOpen(dispute);
  const escalated = dispute.status === "ESCALATED";

  async function act(kind: "resolve" | "escalate") {
    setBusy(true);
    const outcome = await trackLoading(kind === "resolve" ? resolveDispute("reader", view.orderRef) : escalateDispute("reader", view.orderRef));
    setBusy(false);
    if (outcome.ok) {
      toast.success(kind === "resolve" ? t("resolve.done") : t("escalate.done"));
      return onView(outcome.view);
    }
    const sentence = refusal(outcome);
    if (sentence) toast.error(sentence);
  }

  return (
    <section aria-labelledby="dispute-thread" className="grid gap-8">
      <div>
        <h2 id="dispute-thread" className="font-serif text-[26px] leading-[1.05] text-ink desktop:text-[30px]">
          {t("thread.title")}
        </h2>
        <DisputeThread dispute={dispute} items={view.items} storeName={view.storeName} refunds={refunds} />
      </div>
      {open && !escalated ? (
        <div className="flex flex-wrap gap-2.5">
          <Button type="button" variant="ink" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setConfirming("resolve")}>
            {t("resolve.action")}
          </Button>
          {dispute.canEscalate ? (
            <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setConfirming("escalate")}>
              {t("escalate.action")}
            </Button>
          ) : (
            <p className="self-center text-[13px] text-muted">{t("escalate.from", { day: format.dayMonth(dispute.escalatesFrom), time: format.clockAt(dispute.escalatesFrom) })}</p>
          )}
        </div>
      ) : null}
      {open ? (
        <div className="border-t border-line pt-6">
          <DisputeReply photoBase={REQUEST_COVERS} send={(body) => sendDisputeMessage("reader", view.orderRef, body)} onSent={onView} />
        </div>
      ) : null}
      <AlertOverlay
        open={confirming !== null}
        onOpenChange={(next) => !next && setConfirming(null)}
        title={confirming === "escalate" ? t("escalate.title") : t("resolve.title")}
        description={confirming === "escalate" ? t("escalate.description") : t("resolve.description")}
        cancelLabel={t("cancel")}
        confirmLabel={confirming === "escalate" ? t("escalate.confirm") : t("resolve.confirm")}
        onConfirm={() => {
          const kind = confirming;
          setConfirming(null);
          if (kind) void act(kind);
        }}
      />
    </section>
  );
}

/** « Comment ça se passe » (board Litige): the steps, never accusing either side. */
function HowItGoes({ shop }: { shop: string }) {
  const t = useTranslations("disputes");
  const steps = ["you", "shop", "binah", "refund"] as const;
  return (
    <aside aria-labelledby="dispute-how" className="rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
      <h2 id="dispute-how" className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        {t("how.title")}
      </h2>
      <ol className="mt-4 grid gap-4">
        {steps.map((step, index) => (
          <li key={step} className="grid grid-cols-[24px_minmax(0,1fr)] gap-3">
            <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full bg-mist font-mono text-[12px] text-ink">
              {index + 1}
            </span>
            <span>
              <b className="block text-[14.5px] font-semibold text-ink">{t(`how.${step}.title`, { shop })}</b>
              <span className="block text-[13.5px] text-muted">{t(`how.${step}.hint`, { shop })}</span>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
