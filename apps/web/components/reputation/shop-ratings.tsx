"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { EmptyState } from "@binah/ui/components/states";
import { tidyRatingText } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { sectionTitleClass } from "@/components/home/section-head";
import { Link } from "@/i18n/navigation";
import { useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { moreSellerRatings, replyRating, type SellerRating, type SellerRatings } from "@/lib/ratings";
import { RatingText, textTooLong, useRatingRefusal } from "./rating-parts";
import { RatingRow } from "./rating-row";
import { RatingSummary } from "./store-ratings";

/**
 * `/seller/ratings` (story 18-04, board Vendeur-vitrine « Derniers avis »): what the shop's public
 * page says, each comment with its order, and one public answer each. `readOnly`: a suspended shop.
 */
export function ShopRatings({ initial, readOnly, now }: { initial: SellerRatings; readOnly: boolean; now: string }) {
  const t = useTranslations("ratings.seller");
  const tRatings = useTranslations("ratings");
  const trackLoading = useTrackLoading();
  const [items, setItems] = useState(initial.items);
  const [next, setNext] = useState(initial.next);
  const [busy, setBusy] = useState(false);
  const [answeredId, setAnsweredId] = useState<string | null>(null);

  async function more() {
    if (busy || !next) return;
    setBusy(true);
    const page = await trackLoading(moreSellerRatings(next));
    setBusy(false);
    if (!page) return void toast.error(tRatings("failed"));
    setItems((shown) => [...shown, ...page.items.filter((item) => !shown.some((other) => other.id === item.id))]);
    setNext(page.next);
  }

  const empty = items.length === 0 && !next;

  if (empty && !initial.summary) return <EmptyState art="empty" level={1} title={t("none")} description={t("noneDetail")} />;

  return (
    <div data-slot="shop-ratings" className="pb-16">
      <header className="pt-2 desktop:pt-6">
        <h1 className={`mt-2 text-ink ${sectionTitleClass}`}>{t("title")}</h1>
      </header>
      <div className="mt-8 grid gap-8 desktop:grid-cols-[340px_minmax(0,1fr)] desktop:items-start desktop:gap-14">
        <div className="border-t-2 border-ink pt-4.5">
          <RatingSummary summary={initial.summary} tags={initial.tags} />
        </div>
        <div className="min-w-0">
          {empty ? (
            <p className="text-[15px] text-ink-2">{t("none")}</p>
          ) : (
            <>
              <ul className="border-t border-line">
                {items.map((rating) => (
                  <RatingRow key={rating.id} rating={rating} now={now} answerLabel={t("replyLabel")} focusReply={rating.id === answeredId}>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
                      <Link href={`${routes.sellerOrders}/${rating.orderRef}`} className="inline-flex min-h-11 items-center font-mono text-[12.5px] text-muted no-underline hover:text-ink">
                        {rating.orderRef}
                      </Link>
                      {!rating.reply && !readOnly ? (
                        <Reply
                          rating={rating}
                          onReplied={(answered) => {
                            setItems((shown) => shown.map((item) => (item.id === answered.id ? answered : item)));
                            setAnsweredId(answered.id);
                          }}
                        />
                      ) : null}
                    </div>
                  </RatingRow>
                ))}
              </ul>
              {next ? (
                <Button type="button" variant="outline" className="mt-6 h-11.5 rounded-full px-5.5" disabled={busy} onClick={more}>
                  {tRatings("store.more")}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** « Répondre »: the shop's one public answer to a comment. */
function Reply({ rating, onReplied }: { rating: SellerRating; onReplied: (rating: SellerRating) => void }) {
  const t = useTranslations("ratings.seller");
  const close = useTranslations("shell")("close");
  const refusal = useRatingRefusal();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy || !tidyRatingText(text) || textTooLong(text)) return;
    setError(null);
    setBusy(true);
    const outcome = await trackLoading(replyRating(rating.id, tidyRatingText(text)));
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("replyDone"));
      setOpen(false);
      return onReplied(outcome.data);
    }
    setError(refusal(outcome));
  }

  return (
    <>
      <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={() => setOpen(true)}>
        {t("reply")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("reply")}
        description={t("replyHint")}
        closeLabel={close}
        footer={
          <Button type="button" variant="ink" className="h-12 px-6" disabled={busy || !tidyRatingText(text) || textTooLong(text)} onClick={send}>
            {t("reply")}
          </Button>
        }
      >
        <RatingText id={id} label={t("replyLabel")} value={text} onChange={setText} error={error} />
      </Overlay>
    </>
  );
}
