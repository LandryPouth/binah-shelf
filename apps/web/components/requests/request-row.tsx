"use client";

import type { PublicRequest } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { bookHref } from "@/lib/search";

const tagClass = "inline-flex h-7 items-center rounded-full bg-mist px-3 text-[12.5px] font-medium text-ink-2";

export type MeToo = {
  /** The reader's own request: the count shows, never the button (« moi aussi » is for others). */
  own: boolean;
  supported: boolean;
  busy: boolean;
  onToggle: () => void;
};

/**
 * One request of « On cherche… » (story 11-04, board Demande): « En recherche » or « Trouvé », the
 * city and how long ago, the title as typed (never translated), its author and details, the
 * condition, « Programme scolaire » (no price asked since 11-09); once found, « Trouvé chez Page 237 · Bon état ·
 * 5 500 F » or « Trouvé chez 2 boutiques · dès 3 000 F » with « Voir l'offre → »; and the « moi
 * aussi » square, « vous aussi » once tapped. Never the reader's name. `children`: what follows
 * (the shops’ answers, under « Mes demandes »); `answered`: the request is found (a copy on sale answered it), so it reads « Trouvé »;
 * `byCopies`: the copies shops put on sale follow as rows (story 11-09 review), so the « Trouvé chez »
 * line, which would say the same, is left out. The reader's own square counts every reader (the
 * request and each « moi aussi »), the number the shops read as « Demandé N fois ».
 */
export function RequestRow({
  request,
  now,
  meToo,
  answered = false,
  byCopies = false,
  children,
}: {
  request: PublicRequest;
  now: Date;
  meToo: MeToo;
  answered?: boolean;
  byCopies?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations("requests.list");
  const tForm = useTranslations("requests.form");
  const tCity = useTranslations("search.filters");
  const tBook = useTranslations("book");
  const format = useFormat();
  const relative = useFormatter();
  const found = request.found;
  const foundText = found && !byCopies
    ? found.shopName && found.condition
      ? t("foundOne", { shop: found.shopName, condition: tBook(`conditions.${found.condition}`), price: format.price(found.priceXaf) })
      : t("foundMany", { shops: found.shops, price: format.price(found.priceXaf) })
    : null;
  // Review 11-09 round 2: the status says found, not the « Trouvé chez » line. That line is gone once
  // no copy on sale fits any more, but the request stays found (it never reopens).
  const shown = request.status === "FOUND" || answered;
  const count = (
    <>
      <b className="font-mono text-[22px] leading-none font-medium">{meToo.own ? request.supportCount + 1 : request.supportCount}</b>
      <small className={cn("text-[11px]", meToo.supported ? "text-line" : "text-muted")}>
        {meToo.own ? t("yours", { count: request.supportCount + 1 }) : meToo.supported ? t("youToo") : t("meToo")}
      </small>
    </>
  );
  const squareClass =
    "flex h-12 w-full flex-row items-center justify-center gap-2 rounded-full desktop:h-[84px] desktop:w-[84px] desktop:flex-col desktop:gap-0.5 desktop:rounded-tile";

  return (
    <li data-slot="request-row" data-status={request.status} className="grid gap-[18px] border-b border-line py-6 desktop:grid-cols-[minmax(0,1fr)_auto] desktop:items-start">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap before:size-1.75 before:rounded-full before:bg-current",
              shown ? "bg-ok-soft text-ok" : "bg-accent-soft text-accent-strong",
            )}
          >
            {shown ? t("foundStatus") : t("searching")}
          </span>
          <span className="text-[12.5px] text-muted">{t("meta", { city: tCity(`cities.${request.city}`), when: relative.relativeTime(new Date(request.createdAt), now) })}</span>
        </div>
        <div className="mt-2.5 flex items-start gap-3.5">
          {request.photoUrl ? (
            <Image src={request.photoUrl} alt={t("cover", { title: request.title })} width={54} height={72} className="h-[72px] w-[54px] flex-none rounded-tile bg-mist object-cover" />
          ) : null}
          <div className="min-w-0">
            <h3 className="font-serif text-[26px] leading-[1.05] font-normal text-balance text-ink desktop:text-[28px]">{request.title}</h3>
            {request.author ? <p className="mt-0.5 text-[14px] text-ink-2">{request.author}</p> : null}
            {request.details ? <p className="mt-1 text-[13.5px] text-muted">{request.details}</p> : null}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className={tagClass}>{tForm(`conditions.${request.acceptedCondition}`)}</span>
          {request.school ? <span className={cn(tagClass, "bg-phase2-soft text-phase2")}>{t("school")}</span> : null}
        </div>
        {foundText ? (
          found?.bookSlug ? (
            <Link
              href={bookHref(found.bookSlug)}
              data-slot="request-found"
              className="mt-3.5 flex items-center gap-2.5 rounded-field bg-ok-soft px-3 py-2.5 text-[13.5px] text-ok no-underline hover:text-ok"
            >
              <span className="flex-1">{foundText}</span>
              <b className="font-semibold whitespace-nowrap">{t("seeOffer")}</b>
            </Link>
          ) : (
            <p data-slot="request-found" className="mt-3.5 rounded-field bg-ok-soft px-3 py-2.5 text-[13.5px] text-ok">
              {foundText}
            </p>
          )
        ) : null}
        {children}
      </div>
      {meToo.own ? (
        <span className={cn(squareClass, "bg-mist text-ink")}>{count}</span>
      ) : (
        <Button
          type="button"
          variant="bare"
          aria-pressed={meToo.supported}
          aria-label={t("meTooLabel", { title: request.title, count: request.supportCount })}
          disabled={meToo.busy || request.status !== "OPEN"}
          onClick={meToo.onToggle}
          className={cn(squareClass, meToo.supported ? "bg-ink text-paper hover:bg-ink" : "bg-mist text-ink hover:bg-line")}
        >
          {count}
        </Button>
      )}
    </li>
  );
}
