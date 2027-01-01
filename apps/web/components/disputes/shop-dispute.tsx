"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { CopyLanguage } from "@/components/catalog/copy-language";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { DISPUTE_DISAGREE_REASONS, DISPUTE_RULES } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { type DisagreeReason, type DisputeView, disagreeDispute, disputeIsOpen, disputeTextFits, escalateDispute, refundDispute, resolveDispute, sendDisputeMessage } from "@/lib/disputes";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { SHOP_PHOTOS } from "@/lib/photo-upload";
import { DisputeReply, DisputeText, useDisputeRefusal } from "./dispute-reply";
import { DisputeStatusLine, DisputeThread } from "./dispute-thread";
import type { OrderRefund } from "@/lib/refunds";

/**
 * The « Litige » of a parcel (story 09-04, board Vendeur-commande): the banner, the books concerned
 * with the reader's photos beside the copy's own (and the shop's picking tick), the thread, and the
 * shop's answers: « Rembourser » (the whole order or the ticked books: recorded, the refund is sent
 * with the payment, epic 08), « Répondre », « Je ne suis pas d'accord », « Marquer comme résolu »,
 * « Demander l'aide de Binah Shelf » (from 24 h). `readOnly` (a suspended shop): the thread only.
 */
export function ShopDispute({ view: initial, refunds, readOnly = false }: { view: DisputeView; refunds?: readonly OrderRefund[]; readOnly?: boolean }) {
  const t = useTranslations("disputes");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const format = useFormat();
  const [view, setView] = useState(initial);
  const [overlay, setOverlay] = useState<"refund" | "disagree" | "resolve" | "escalate" | null>(null);
  const [busy, setBusy] = useState(false);
  const dispute = view.dispute;
  if (!dispute) return null;
  const open = disputeIsOpen(dispute);
  const canAct = open && !readOnly;
  const escalated = dispute.status === "ESCALATED";
  const concerned = view.items.filter((item) => dispute.itemIds.includes(item.id));
  const readerPhotos = dispute.entries.filter((entry) => entry.side === "READER").flatMap((entry) => entry.photos);

  async function act(kind: "resolve" | "escalate") {
    setBusy(true);
    const outcome = await trackLoading(kind === "resolve" ? resolveDispute("shop", view.orderRef) : escalateDispute("shop", view.orderRef));
    setBusy(false);
    if (outcome.ok) {
      toast.success(kind === "resolve" ? t("resolve.doneShop") : t("escalate.doneShop"));
      return setView(outcome.view);
    }
    const sentence = refusal(outcome);
    if (sentence) toast.error(sentence);
  }

  return (
    <section aria-labelledby="parcel-dispute" data-slot="parcel-dispute" className="mt-8 rounded-dialog border border-line bg-surface p-4.5 desktop:p-6">
      <p className="text-xs font-semibold tracking-[0.12em] text-accent-strong uppercase">{t("banner.label")}</p>
      <h2 id="parcel-dispute" className="mt-2 font-serif text-[26px] leading-[1.1] text-ink desktop:text-[30px]">
        {t(`reasons.${dispute.reason}`)}
      </h2>
      <DisputeStatusLine dispute={dispute} side="shop" storeName={view.storeName} className="mt-2" />
      {open && !dispute.shopAnsweredAt ? <p className="mt-1 text-[13.5px] text-muted">{t("banner.answerBy", { day: format.dayMonth(answerBy(dispute.openedAt)), time: format.clockAt(answerBy(dispute.openedAt)) })}</p> : null}

      <ul aria-label={t("banner.books")} className="mt-5 grid gap-5">
        {concerned.map((item) => (
          <li key={item.id} className="border-t border-line pt-4">
            <p className="font-serif text-[19px] leading-[1.15] text-ink">{item.title}</p>
            <CopyLanguage language={item.language} className="block text-[13px] text-muted" />
            <p className="text-[13px] text-muted">{item.pickedAt ? t("banner.picked", { day: format.dayMonth(item.pickedAt), time: format.clockAt(item.pickedAt) }) : t("banner.notPicked")}</p>
            {/* « Annoncé vs reçu »: only when the reader sent photos (a missing book has none to compare). */}
            {readerPhotos.length > 0 ? (
              <div className="mt-3 grid max-w-[560px] grid-cols-2 gap-3 desktop:gap-4.5">
                <PhotoColumn label={t("banner.copyPhotos")} urls={item.copyPhotos} empty={t("banner.noPhoto")} />
                <PhotoColumn label={t("banner.readerPhotos")} urls={readerPhotos} empty={t("banner.noReaderPhoto")} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <h3 className="mt-7 text-xs font-semibold tracking-[0.12em] text-muted uppercase">{t("thread.title")}</h3>
      <DisputeThread dispute={dispute} items={view.items} storeName={view.storeName} refunds={refunds} />

      {canAct ? (
        <>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {/* Once escalated, Binah Shelf decides (09-05): no refund nor « résolu » from the shop, the API refuses them. */}
            {escalated ? null : (
              <Button type="button" variant="ink" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setOverlay("refund")}>
                {t("refund.action")}
              </Button>
            )}
            <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setOverlay("disagree")}>
              {t("disagree.action")}
            </Button>
            {escalated || dispute.shopProposedResolvedAt ? null : (
              <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setOverlay("resolve")}>
                {t("resolve.actionShop")}
              </Button>
            )}
            {!escalated && dispute.canEscalate ? (
              <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" disabled={busy} onClick={() => setOverlay("escalate")}>
                {t("escalate.action")}
              </Button>
            ) : null}
          </div>
          <div className="mt-6 border-t border-line pt-6">
            <DisputeReply photoBase={SHOP_PHOTOS} send={(body) => sendDisputeMessage("shop", view.orderRef, body)} onSent={setView} />
          </div>
          <RefundOverlay open={overlay === "refund"} onOpenChange={(next) => setOverlay(next ? "refund" : null)} view={view} onDone={setView} />
          <DisagreeOverlay open={overlay === "disagree"} onOpenChange={(next) => setOverlay(next ? "disagree" : null)} view={view} onDone={setView} />
          <AlertOverlay
            open={overlay === "resolve" || overlay === "escalate"}
            onOpenChange={(next) => !next && setOverlay(null)}
            title={overlay === "escalate" ? t("escalate.title") : t("resolve.titleShop")}
            description={overlay === "escalate" ? t("escalate.description") : t("resolve.descriptionShop")}
            cancelLabel={t("cancel")}
            confirmLabel={overlay === "escalate" ? t("escalate.confirm") : t("resolve.confirmShop")}
            onConfirm={() => {
              const kind = overlay;
              setOverlay(null);
              if (kind === "resolve" || kind === "escalate") void act(kind);
            }}
          />
        </>
      ) : null}
    </section>
  );
}

/** The shop is expected to answer within 48 h of the opening (rule R4): past it, the dispute goes to Binah Shelf. */
const answerBy = (openedAt: string) => new Date(new Date(openedAt).getTime() + DISPUTE_RULES.shopSilenceHours * 3_600_000).toISOString();

function PhotoColumn({ label, urls, empty }: { label: string; urls: string[]; empty: string }) {
  return (
    <figure className="m-0 min-w-0">
      <figcaption className="text-[12.5px] text-muted">{label}</figcaption>
      {urls.length === 0 ? (
        <p className="mt-2 flex aspect-[4/3] items-center justify-center rounded-tile bg-mist px-3 text-center text-[12.5px] text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {urls.map((url, index) => (
            <li key={url} className={index === 0 ? "col-span-2" : undefined}>
              <a href={url} target="_blank" rel="noreferrer" className="block aspect-[4/3] overflow-hidden rounded-tile bg-mist">
                {/* A Cloudinary photo shown to the order's parties only: not for next/image's cache. */}
                {/* oxlint-disable-next-line nextjs/no-img-element */}
                <img src={url} alt={`${label} ${index + 1}`} className="size-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

type OverlayProps = { open: boolean; onOpenChange: (open: boolean) => void; view: DisputeView; onDone: (view: DisputeView) => void };

/** « Rembourser »: the whole order, or the books ticked among the dispute's. The call moves no money: the refunds job then does (story 08-07). */
function RefundOverlay({ open, onOpenChange, view, onDone }: OverlayProps) {
  const t = useTranslations("disputes.refund");
  const tAll = useTranslations("disputes");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const price = useFormat().price;
  const id = useId();
  const dispute = view.dispute!;
  const concerned = view.items.filter((item) => dispute.itemIds.includes(item.id));
  const [whole, setWhole] = useState(concerned.length === view.items.length);
  const [ticked, setTicked] = useState<string[]>(concerned.map((item) => item.id));
  const [busy, setBusy] = useState(false);
  const itemIds = whole ? view.items.map((item) => item.id) : ticked;

  async function confirm() {
    setBusy(true);
    const outcome = await trackLoading(refundDispute(view.orderRef, itemIds));
    setBusy(false);
    if (outcome.ok) {
      onOpenChange(false);
      toast.success(t("done"));
      return onDone(outcome.view);
    }
    const sentence = refusal(outcome);
    if (sentence) toast.error(sentence);
  }

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("description")}
      closeLabel={tAll("close")}
      footer={
        <>
          <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" onClick={() => onOpenChange(false)}>
            {tAll("cancel")}
          </Button>
          <Button type="button" variant="ink" className="h-11.5 rounded-full px-5.5" disabled={busy || itemIds.length === 0} aria-busy={busy || undefined} onClick={() => void confirm()}>
            {t("confirm")}
          </Button>
        </>
      }
    >
      <RadioGroup value={whole ? "all" : "items"} onValueChange={(value) => setWhole(value === "all")} aria-label={t("title")} className="gap-0 border-t border-line">
        {(["all", "items"] as const).map((value) => (
          <Label key={value} htmlFor={`${id}-${value}`} className="grid min-h-11 cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
            <RadioGroupItem id={`${id}-${value}`} value={value} />
            <span className="text-[15px] text-ink">{tAll(`refund.${value}`)}</span>
          </Label>
        ))}
      </RadioGroup>
      {whole ? null : (
        <ul aria-label={t("items")} className="mt-3 divide-y divide-line">
          {concerned.map((item) => (
            <li key={item.id} className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3.5 py-3">
              <Checkbox
                id={`${id}-item-${item.id}`}
                className="size-5"
                checked={ticked.includes(item.id)}
                onCheckedChange={(next) => setTicked((was) => (next === true ? [...was, item.id] : was.filter((other) => other !== item.id)))}
              />
              <Label htmlFor={`${id}-item-${item.id}`} className="block min-w-0 font-serif text-[18px] leading-[1.15] font-normal text-ink">
                {item.title}
                <CopyLanguage language={item.language} className="block font-sans text-[13px] text-muted" />
              </Label>
              <span className="font-mono text-[14.5px] text-ink">{price(item.unitPriceXaf * item.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[13px] text-muted">{t("later")}</p>
    </Overlay>
  );
}

/** « Je ne suis pas d'accord »: a reason and a few words, never accusing the reader. */
function DisagreeOverlay({ open, onOpenChange, view, onDone }: OverlayProps) {
  const t = useTranslations("disputes.disagree");
  const tAll = useTranslations("disputes");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [reason, setReason] = useState<DisagreeReason | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!reason) return setError(t("reasonMissing"));
    if (!disputeTextFits(text)) return setError(tAll("form.errors.text", { min: DISPUTE_RULES.textMin, max: DISPUTE_RULES.textMax }));
    setBusy(true);
    const outcome = await trackLoading(disagreeDispute(view.orderRef, { reason, text }));
    setBusy(false);
    if (outcome.ok) {
      onOpenChange(false);
      setText("");
      setReason(null);
      toast.success(t("done"));
      return onDone(outcome.view);
    }
    const sentence = refusal(outcome);
    if (outcome.contact) setError(sentence);
    else if (sentence) toast.error(sentence);
  }

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("description")}
      closeLabel={tAll("close")}
      footer={
        <>
          <Button type="button" variant="outline" className="h-11.5 rounded-full px-5.5" onClick={() => onOpenChange(false)}>
            {tAll("cancel")}
          </Button>
          <Button type="button" variant="ink" className="h-11.5 rounded-full px-5.5" disabled={busy} aria-busy={busy || undefined} onClick={() => void confirm()}>
            {t("confirm")}
          </Button>
        </>
      }
    >
      <RadioGroup
        value={reason ?? ""}
        onValueChange={(value) => {
          setReason(value as DisagreeReason);
          setError(null);
        }}
        aria-label={t("reasonLabel")}
        className="gap-0 border-t border-line"
      >
        {DISPUTE_DISAGREE_REASONS.map((value) => (
          <Label key={value} htmlFor={`${id}-${value}`} className="grid min-h-11 cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-3.5 border-b border-line py-3.5 font-normal">
            <RadioGroupItem id={`${id}-${value}`} value={value} />
            <span className="text-[15px] text-ink">{tAll(`disagreeReasons.${value}`)}</span>
          </Label>
        ))}
      </RadioGroup>
      <div className="mt-5">
        <DisputeText
          id={`${id}-text`}
          label={t("textLabel")}
          value={text}
          onChange={(value) => {
            setText(value);
            setError(null);
          }}
          error={error}
        />
      </div>
    </Overlay>
  );
}
