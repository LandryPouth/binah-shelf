import { SearchIcon } from "@binah/ui/components/nav-icons";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SectionHead } from "./section-head";

/**
 * « Comment ça marche » (board Main): three steps in columns separated by rules (no cards,
 * `.k .step`), static copy. Stacked on a phone, each under a rule.
 */
export function HowItWorks() {
  const t = useTranslations("home.steps");
  const code = Array.from(t("code.sample"));
  return (
    <section aria-labelledby="comment" className="pt-10 pb-20 desktop:pb-[110px]">
      <SectionHead id="comment" eyebrow={t("eyebrow")} title={t.rich("title", { br: () => <br /> })} />
      <ol className="grid desktop:grid-cols-3">
        <Step number="01" title={t("search.title")} body={t("search.body")} first>
          <div className="flex h-12 items-center gap-2.5 border-b-[1.5px] border-ink text-[15px] text-ink-2">
            <SearchIcon size={16} />
            {t("search.sample")}
          </div>
        </Step>
        <Step number="02" title={t("order.title")} body={t("order.body")}>
          <div className="flex flex-wrap gap-2 text-[13.5px]">
            <span className="rounded-full bg-ink px-3.5 py-2 text-paper">{t("order.delivery")}</span>
            <span className="rounded-full bg-surface px-3.5 py-2 text-ink-2 shadow-line">{t("order.pickup")}</span>
          </div>
        </Step>
        <Step number="03" title={t("code.title")} body={t("code.body")}>
          <div className="flex gap-[18px]">
            <span className="sr-only">{t("code.sampleLabel")}</span>
            {code.map((digit, index) => (
              <span key={index} aria-hidden="true" className="h-12 border-b-[1.5px] border-ink px-1 font-mono text-[40px] leading-none font-medium text-ink">
                {digit}
              </span>
            ))}
          </div>
        </Step>
      </ol>
    </section>
  );
}

function Step({ number, title, body, first = false, children }: { number: string; title: string; body: string; first?: boolean; children: ReactNode }) {
  return (
    <li
      className={cn(
        "flex flex-col gap-3.5 border-line pt-[22px] desktop:border-l desktop:px-8 desktop:pt-1 desktop:pb-2",
        first ? "desktop:border-l-0 desktop:pl-0" : "mt-[22px] border-t desktop:mt-0 desktop:border-t-0",
      )}
    >
      <span aria-hidden="true" className="font-serif text-[72px] leading-[0.8] text-accent desktop:text-[96px]">
        {number}
      </span>
      <h3 className="font-serif text-[28px] leading-[1.05] text-ink">{title}</h3>
      <p className="text-ink-2">{body}</p>
      <div className="flex-1" />
      {children}
    </li>
  );
}
