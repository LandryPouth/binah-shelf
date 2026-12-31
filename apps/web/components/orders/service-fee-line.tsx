"use client";

import { Button } from "@binah/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@binah/ui/components/popover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";

/**
 * The service fee's row in a summary's `<dl>` (story 08-03: cart, checkout, order page), with what
 * it is for behind the « i ». No row for a fee of zero.
 */
export function ServiceFeeLine({ fee }: { fee: number }) {
  const t = useTranslations("serviceFee");
  const format = useFormat();
  if (fee === 0) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
      <dt className="flex items-center gap-1 text-ink-2">
        <span>{t("label")}</span>
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="bare" aria-label={t("about")} className={cn("-my-3 inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink", focusRing)}>
              <InfoIcon aria-hidden="true" className="size-4" />
            </Button>
          </PopoverTrigger>
          {/* As the search filters: the popover's box stays bare, the glass is the panel inside. */}
          <PopoverContent align="start" collisionPadding={16} aria-label={t("label")} className="w-[260px] gap-0 bg-transparent p-0 shadow-none ring-0">
            <p className="rounded-dialog px-3.5 py-3 text-[13.5px] text-ink-2 glass-panel">{t("text")}</p>
          </PopoverContent>
        </Popover>
      </dt>
      <dd data-slot="service-fee" className="font-mono text-ink">
        {format.price(fee)}
      </dd>
    </div>
  );
}
