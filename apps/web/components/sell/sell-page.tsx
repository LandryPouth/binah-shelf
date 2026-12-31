import { buttonVariants } from "@binah/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@binah/ui/components/table";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { percentText } from "@/lib/admin-pricing";
import { routes } from "@/lib/navigation";
import { useFormat } from "@/lib/format";

/** The tariff's example (board Vendre): a real book of the catalogue at its usual price. */
export const SELL_EXAMPLE = { title: "Les Impatientes", priceXaf: 7500 } as const;

/** The wall of spines under the hero (`.shopfront`), illustration colours: decoration only. */
const WALL = ["bg-illustration-rose", "bg-sky", "bg-illustration-indigo", "bg-illustration-sage", "bg-accent", "bg-mist", "bg-accent-deep"] as const;
const WALL_HEIGHTS = ["h-[62%]", "h-[84%]", "h-[71%]", "h-[95%]", "h-[58%]", "h-[78%]", "h-[88%]", "h-[66%]", "h-[74%]"] as const;

const STEPS = ["publish", "accept", "hand", "cash"] as const;
const ROWS = ["payment", "stock", "delivery", "disputes", "clients"] as const;
// The split table's cells: the board's padding, wrapping text (shadcn's Table sets its own).
const headClass = "h-auto p-0 py-4 pr-3 font-medium whitespace-normal text-muted";
const cellClass = "h-auto p-0 py-4 pr-3 align-top whitespace-normal";

/** The board's one big action (`.btn-accent.btn-lg`). */
const openClass = buttonVariants({ className: "h-14 rounded-full px-7 text-base no-underline" });

/**
 * `/sell` (story 03-05, boards Vendre and Vendre-mobile): why and how to sell on Binah Shelf,
 * and « Ouvrir ma boutique » → `/sell/onboarding` (signed out, its guard signs in first and
 * comes back). Only what is true (decision of 01/12/2026), « Validation sous 48 h »; no pilot counter,
 * no testimonial. The tariff follows the split the owner sets (story 08-12): « versé en entier » and its
 * example only while the shop pays nothing, its rate otherwise, and no promise when the rate is unknown.
 */
export function SellPage({ shopRateBps }: { shopRateBps: number | null }) {
  const format = useFormat();
  const t = useTranslations("sell");
  const full = shopRateBps === 0;
  const rate = shopRateBps === null || full ? null : percentText(shopRateBps, format.locale);
  return (
    <div data-slot="sell-page">
      <section aria-labelledby="sell-title" className="relative -mx-[18px] overflow-hidden bg-ink pt-14 text-paper desktop:mx-0 desktop:rounded-drawer desktop:pt-[90px]">
        <span aria-hidden="true" className="absolute -top-[200px] -left-[160px] size-[560px] rounded-full bg-accent opacity-45 blur-[80px]" />
        <span aria-hidden="true" className="absolute top-[120px] -right-[100px] size-[420px] rounded-full bg-sky opacity-30 blur-[80px]" />
        <div className="relative px-[18px] desktop:px-16">
          <p className={cn(eyebrowClass, "text-sky")}>{t("hero.eyebrow")}</p>
          <h1 id="sell-title" className="mt-[22px] max-w-[1100px] font-serif text-[56px] leading-[0.9] font-normal tracking-[-0.03em] desktop:text-[clamp(56px,8.4vw,128px)]">
            {t("hero.title")}
            {" "}
          <br />
            <em className="text-sky">{t("hero.titleEm")}</em>
          </h1>
          <p className="mt-[26px] max-w-[620px] text-lg text-line">{t("hero.lead")}</p>
          <div className="mt-[34px] flex flex-wrap gap-3">
            <Link href={routes.sellOnboarding} className={openClass}>
              {t("hero.open")}
            </Link>
            <a
              href="#tarif"
              className={cn(
                "inline-flex h-14 items-center rounded-full px-7 text-base font-medium text-paper no-underline ring-1 ring-paper/30 ring-inset hover:bg-paper/10",
                focusRing,
              )}
            >
              {t("hero.tariff")}
            </a>
          </div>
        </div>
        <div aria-hidden="true" className="relative mt-[60px] flex h-[150px] items-end gap-1 border-b-[14px] border-ink-2 px-[4vw] desktop:h-[220px] desktop:gap-1.5">
          {Array.from({ length: 28 }, (_, index) => (
            <span
              key={index}
              className={cn("min-w-4 flex-1 rounded-t-wall-spine ring-[1.5px] ring-ink/35 ring-inset", WALL[(index * 3) % WALL.length], WALL_HEIGHTS[(index * 5) % WALL_HEIGHTS.length])}
            />
          ))}
        </div>
      </section>

      <section id="tarif" aria-labelledby="sell-tariff" className="scroll-mt-24 pt-16 pb-10 desktop:pt-[100px] desktop:pb-[60px]">
        <p className={eyebrowClass}>{t("tariff.eyebrow")}</p>
        <h2 id="sell-tariff" className={cn("mt-3 text-ink", sectionTitleClass)}>
          {full ? t("tariff.title") : rate ? t("tariff.sharedTitle") : t("tariff.unknownTitle")}
          {" "}
          <br />
          {full ? t("tariff.titleEnd") : rate ? t("tariff.sharedTitleEnd", { rate }) : t("tariff.unknownTitleEnd")}
        </h2>
        <p className="mt-[18px] max-w-[640px] text-[16.5px] text-ink-2">{full ? t("tariff.lead") : rate ? t("tariff.sharedLead") : t("tariff.unknownLead")}</p>
        {full ? (
          <dl aria-label={t("tariff.example")} className="mt-10 grid border-t-2 border-ink desktop:grid-cols-3">
            <Figure label={t("tariff.sold", { title: SELL_EXAMPLE.title })} value={format.price(SELL_EXAMPLE.priceXaf)} />
            <Figure label={t("tariff.fee")} value={format.price(0)} accent />
            <Figure label={t("tariff.paid")} value={format.price(SELL_EXAMPLE.priceXaf)} note={t("tariff.paidNote")} />
          </dl>
        ) : null}
      </section>

      <section aria-labelledby="sell-steps" className="pt-10 pb-16 desktop:pb-[100px]">
        <h2 id="sell-steps" className={cn("text-ink", sectionTitleClass)}>
          {t("steps.title")}
        </h2>
        <ol className="mt-9 grid border-t-2 border-ink desktop:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step} className="border-line py-6 not-first:border-t desktop:pr-6 desktop:pb-2.5 desktop:not-first:border-t-0 desktop:not-first:border-l desktop:not-first:pl-6">
              <span className="block font-mono text-[13px] font-medium text-accent">{String(index + 1).padStart(2, "0")}</span>
              <h3 className="mt-3.5 font-serif text-[30px] leading-[1.02] font-normal text-ink">{t(`steps.${step}.title`)}</h3>
              <p className="mt-2.5 text-ink-2">{t(`steps.${step}.body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="sell-split" className="pb-16 desktop:pb-[100px]">
        <h2 id="sell-split" className={cn("text-ink", sectionTitleClass)}>
          {t("split.title")}
          {" "}
          <br />
          {t("split.titleEnd")}
        </h2>
        {/* shadcn's Table, kept to the board: no row hover, every row ruled, cells top-aligned and wrapping. */}
        <Table className="mt-9 border-collapse text-[15px]">
          <TableHeader className="[&_tr]:border-b-2">
            <TableRow className="border-ink text-left font-mono text-xs font-medium tracking-[0.04em] text-muted uppercase hover:bg-transparent">
              <TableHead scope="col" className={headClass}>
                {t("split.subject")}
              </TableHead>
              <TableHead scope="col" className={headClass}>
                {t("split.us")}
              </TableHead>
              <TableHead scope="col" className={cn("hidden desktop:table-cell", headClass)}>
                {t("split.you")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="[&_tr:last-child]:border-b">
            {ROWS.map((row) => (
              <TableRow key={row} className="border-line align-top hover:bg-transparent">
                <TableHead scope="row" className={cn(cellClass, "font-semibold text-ink")}>
                  {t(`split.rows.${row}.subject`)}
                </TableHead>
                <TableCell className={cn(cellClass, "text-ink-2")}>{t(`split.rows.${row}.us`)}</TableCell>
                <TableCell className={cn("hidden desktop:table-cell", cellClass, "text-ink-2")}>{t(`split.rows.${row}.you`)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section
        aria-labelledby="sell-ready"
        className="flex flex-col items-start gap-7 border-t-2 border-ink pt-[34px] desktop:flex-row desktop:items-end desktop:justify-between"
      >
        <div>
          <h2 id="sell-ready" className={cn("text-ink", sectionTitleClass)}>
            {t("ready.title")}
          </h2>
          <p className="mt-3 text-ink-2">{t("ready.body")}</p>
        </div>
        <Link href={routes.sellOnboarding} className={openClass}>
          {t("ready.open")}
        </Link>
      </section>
    </div>
  );
}

function Figure({ label, value, note, accent = false }: { label: string; value: string; note?: string; accent?: boolean }) {
  return (
    <div className="border-line py-[22px] not-first:border-t desktop:py-[26px] desktop:pr-7 desktop:not-first:border-t-0 desktop:not-first:border-l desktop:not-first:pl-7">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={cn("mt-2 font-mono text-[40px] leading-none font-medium tracking-[-0.04em] desktop:text-[clamp(40px,4.6vw,64px)]", accent ? "text-accent-strong" : "text-ink")}>
        {value}
      </dd>
      {note ? <dd className="mt-2 text-[13px] text-muted">{note}</dd> : null}
    </div>
  );
}
