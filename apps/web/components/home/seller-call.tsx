import { COMMISSION_RATE_PERCENT } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";
import { sectionTitleClass } from "./section-head";

/** The spines in the block's corner (desktop), illustration colours: decoration only. */
const SPINES = [
  "h-[240px] w-12 bg-illustration-rose",
  "h-[280px] w-14 bg-illustration-indigo",
  "h-[210px] w-11 bg-mist",
  "h-[230px] w-12 rotate-[14deg] origin-bottom-right bg-sky",
  "h-[260px] w-[58px] bg-illustration-sage",
] as const;

/**
 * The seller block (board Main): « Ouvrez votre boutique en une après-midi. », its three
 * lines and « Ouvrir ma boutique » (→ `/sell`, story 03-05). The commission line states rule
 * A1 from the shared rate (`COMMISSION_RATE_PERCENT`, 10 %), not the board's pilot rate.
 */
export function SellerCall() {
  const t = useTranslations("home.seller");
  return (
    <section aria-labelledby="vendre" className="pb-16 desktop:pb-[90px]">
      <div className="relative overflow-hidden rounded-drawer bg-ink px-[22px] py-8 text-paper desktop:p-16">
        <div aria-hidden="true" className="absolute -right-5 -bottom-1.5 hidden items-end gap-2 desktop:flex">
          {SPINES.map((spine) => (
            <span key={spine} className={cn("rounded-t-cover ring-[1.5px] ring-paper ring-inset", spine)} />
          ))}
        </div>
        <div className="relative max-w-[640px]">
          <p className="text-xs font-semibold tracking-[0.12em] text-line uppercase">{t("eyebrow")}</p>
          <h2 id="vendre" className={cn("mt-3.5", sectionTitleClass)}>
            {t("title")}
          </h2>
          <ul className="mt-7 flex flex-col gap-3 text-base text-mist">
            {[t("free"), t("commission", { rate: COMMISSION_RATE_PERCENT }), t("control")].map((line) => (
              <li key={line} className="flex gap-3">
                <span aria-hidden="true" className="text-sky">
                  —
                </span>
                {line}
              </li>
            ))}
          </ul>
          <Link
            href={routes.sell}
            className={buttonVariants({ className: "mt-[34px] h-[52px] rounded-full px-6 text-[15px] no-underline" })}
          >
            {t("action")}
          </Link>
        </div>
      </div>
    </section>
  );
}
