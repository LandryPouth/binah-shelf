"use client";

import type { Order } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

/**
 * « Votre code de remise » (story 09-01, board Suivi-mobile): the 4 digits the reader says at the
 * handover, only once the API gives them (their own order, ready). Hidden until « J’ai vérifié,
 * afficher le code », after the three checks; the words follow the mode (pickup or delivery).
 */
export function HandoverCode({ order }: { order: Order }) {
  const t = useTranslations("orders.handoverCode");
  const id = useId();
  const [shown, setShown] = useState(false);
  const code = order.handoverCode;
  if (!code) return null;
  const books = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const way = order.mode === "CUSTOMER_PICKUP" ? "pickup" : "delivery";
  return (
    <section aria-labelledby={`${id}-title`} data-slot="handover-code" className="mt-5 max-w-[560px] rounded-dialog border-2 border-ink bg-surface p-4.5 desktop:p-6">
      <h2 id={`${id}-title`} className="font-serif text-[24px] leading-[1.1] font-normal text-ink">
        {t("title")}
      </h2>
      <p className="mt-1 text-[14.5px] text-ink-2">{t("hint")}</p>
      {shown ? (
        <>
          <div role="group" aria-label={t("digits", { digits: code.split("").join(" ") })} className="mt-4 flex gap-2.5">
            {code.split("").map((digit, index) => (
              <span
                key={index}
                data-digit
                aria-hidden="true"
                className="flex h-16 w-13 items-center justify-center rounded-field bg-mist font-mono text-[36px] leading-none text-ink desktop:h-[72px] desktop:w-14"
              >
                {digit}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[14.5px] text-ink-2">{t(`say.${way}`, { shop: order.store.name })}</p>
          <Button type="button" variant="outline" size="lg" className="mt-4 h-11 rounded-full px-5 text-[14px]" onClick={() => setShown(false)}>
            {t("hide")}
          </Button>
        </>
      ) : (
        <>
          <p className="mt-4 text-[14px] font-semibold text-ink">{t("checks.title")}</p>
          <ol className="mt-2 space-y-1.5 text-[14px] text-ink-2">
            {[t("checks.books", { count: books }), t("checks.condition"), t("checks.sealed")].map((check, index) => (
              <li key={index} className="flex gap-2.5">
                <span aria-hidden="true" className="font-mono text-muted">
                  {index + 1}
                </span>
                {check}
              </li>
            ))}
          </ol>
          <Button type="button" variant="ink" size="lg" className="mt-4 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8" onClick={() => setShown(true)}>
            {t("show")}
          </Button>
        </>
      )}
    </section>
  );
}

/** « Remise le 16 déc. à 15:04 · retrait à la boutique » (story 09-01): once the shop typed the code. */
export function HandedOverLine({ order, day, time }: { order: Order; day: string; time: string }) {
  const t = useTranslations("orders.handoverCode");
  if (order.status !== "HANDED_OVER" || !order.handedOverAt) return null;
  return (
    <output data-slot="order-handed-over" className="mt-3.5 block max-w-[560px] text-base font-semibold text-ok">
      {t("handedOver", { day, time, mode: t(`modes.${order.mode === "CUSTOMER_PICKUP" ? "pickup" : "delivery"}`) })}
    </output>
  );
}
