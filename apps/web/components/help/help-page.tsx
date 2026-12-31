import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@binah/ui/components/accordion";
import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { getLocale, getTranslations } from "next-intl/server";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { percentText } from "@/lib/admin-pricing";
import type { SupportContact } from "@/lib/support-contact";
import { IdeaForm } from "./idea-form";

/**
 * `/help` (story 10-01, boards Aide and Aide-mobile): the hero, the four topics as anchors to
 * their FAQ group, the FAQ (a shadcn Accordion, static `help.faq.*`), « Toujours bloqué ? » from
 * the server's env, « Libraires » and « Une idée ? ». The board's search field is left out
 * (spec: the topics are the only way in). No card: rules and columns, as the board draws them.
 */
const TOPICS = [
  { key: "order", anchor: "commander", items: ["oneShop", "reserved"] },
  { key: "pay", anchor: "payer", items: ["pay", "fees"] },
  { key: "receive", anchor: "recevoir", items: ["delivery", "code", "conditions"] },
  { key: "problem", anchor: "souci", items: ["problem", "notFound"] },
] as const;
const SELLER_ITEMS = ["commission", "stock", "review"] as const;

const sectionTitle = "font-serif text-[28px] leading-[1.05] text-ink desktop:text-[36px]";
const triggerClass = "py-5 text-[16px] font-semibold text-ink hover:no-underline desktop:text-[17px]";
const answerClass = "max-w-[720px] pr-10 pb-5 text-[15px] leading-relaxed text-ink-2 desktop:text-[15.5px]";
const columnRule = "border-line pt-5 pb-2 desktop:[&+&]:border-l desktop:[&+&]:pl-6 max-desktop:[&+&]:border-t";

export async function HelpPage({ contact, signedIn, shopRateBps }: { contact: SupportContact; signedIn: boolean; shopRateBps: number | null }) {
  const [t, locale] = await Promise.all([getTranslations("help"), getLocale()]);
  // « Que me coûte une vente ? » follows the split the owner sets (story 08-12).
  const saleCost =
    shopRateBps === 0
      ? t("sellers.items.commission.a")
      : shopRateBps === null
        ? t("sellers.items.commission.unknown")
        : t("sellers.items.commission.shared", { rate: percentText(shopRateBps, locale) });
  // Criterion 2: without SUPPORT_WHATSAPP the block reads « Contact bientôt disponible », no link at all.
  const reachable = contact.whatsapp !== null;
  const hours = contact.hours ? t("reach.hours", contact.hours) : null;
  return (
    <div data-slot="help" className="pb-8">
      <section className="relative -mx-[18px] -mt-6 overflow-hidden bg-accent-soft px-[18px] pt-12 pb-11 desktop:-mx-10 desktop:-mt-12 desktop:px-10 desktop:pt-16 desktop:pb-14">
        <span aria-hidden="true" className="absolute -top-16 right-[8%] size-64 rounded-full bg-sky opacity-60 blur-[70px]" />
        <span aria-hidden="true" className="absolute -bottom-24 left-[30%] size-56 rounded-full bg-illustration-indigo opacity-50 blur-[70px]" />
        <div className="relative">
          <p className={eyebrowClass}>{t("eyebrow")}</p>
          <h1 className="mt-3 font-serif text-[40px] leading-[1.02] text-ink desktop:text-[64px]">{t.rich("title", { br: () => <br /> })}</h1>
        </div>
      </section>

      <nav aria-label={t("topicsLabel")} className="mt-9 grid grid-cols-2 border-t-2 border-ink desktop:mt-12 desktop:grid-cols-4">
        {TOPICS.map(({ key, anchor }, index) => (
          <a
            key={key}
            href={`#${anchor}`}
            className={cn(
              "min-h-11 border-b border-line py-5 pr-3 text-ink no-underline hover:text-accent-strong desktop:pr-6",
              index % 2 === 1 && "border-l pl-3",
              index === 2 && "desktop:border-l desktop:pl-6",
              index > 0 && "desktop:pl-6",
            )}
          >
            <b className="block font-serif text-[21px] leading-[1.05] font-normal desktop:text-[26px]">{t(`topics.${key}.title`)}</b>
            <span className="mt-1.5 block text-[13px] text-muted">{t(`topics.${key}.hint`)}</span>
          </a>
        ))}
      </nav>

      <section aria-labelledby="faq-title" className="mt-12 grid gap-5 desktop:mt-16 desktop:grid-cols-[260px_minmax(0,1fr)] desktop:gap-14">
        <h2 id="faq-title" className={sectionTitle}>{t("faq.title")}</h2>
        <div className="grid gap-8">
          {TOPICS.map(({ key, anchor, items }) => (
            <div key={key} id={anchor} className="scroll-mt-24">
              <h3 className="pb-2 text-[13px] font-semibold tracking-[0.12em] text-muted uppercase">{t(`topics.${key}.title`)}</h3>
              <Accordion type="multiple" className="border-t-2 border-ink">
                {items.map((item) => (
                  <AccordionItem key={item} value={item} className="border-line">
                    <AccordionTrigger className={triggerClass}>{t(`faq.items.${item}.q`)}</AccordionTrigger>
                    <AccordionContent className={answerClass}>{t(`faq.items.${item}.a`)}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          ))}
        </div>
      </section>

      <section id="contact" aria-labelledby="reach-title" className="mt-14 scroll-mt-24 desktop:mt-20">
        <h2 id="reach-title" className={sectionTitle}>{t("reach.title")}</h2>
        <div className="mt-5 grid border-t-2 border-ink desktop:grid-cols-3">
          {reachable ? (
            <>
              {contact.whatsapp ? (
                <div className={columnRule}>
                  <h3 className="text-[17px] font-semibold text-ink">{t("reach.whatsapp.title")}</h3>
                  <p className="mt-1 text-[14px] text-muted">{[contact.whatsapp.display, hours].filter(Boolean).join(" · ")}</p>
                  <a
                    href={contact.whatsapp.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("reach.whatsapp.actionNamed", { phone: contact.whatsapp.display })}
                    className={buttonVariants({ variant: "ink", className: "mt-4 h-11 px-5 no-underline" })}
                  >
                    {t("reach.whatsapp.action")}
                  </a>
                </div>
              ) : null}
              {contact.phone ? (
                <div className={columnRule}>
                  <h3 className="text-[17px] font-semibold text-ink">{t("reach.call.title")}</h3>
                  <p className="mt-1 text-[14px] text-muted">{[t("reach.call.hint"), hours].filter(Boolean).join(" · ")}</p>
                  <a
                    href={contact.phone.href}
                    aria-label={t("reach.call.actionNamed", { phone: contact.phone.display })}
                    className={buttonVariants({ variant: "outline", className: "mt-4 h-11 px-5 no-underline" })}
                  >
                    {t("reach.call.action")}
                  </a>
                </div>
              ) : null}
            </>
          ) : (
            <div className={columnRule}>
              <p className="text-[15px] text-ink-2">{t("reach.missing")}</p>
            </div>
          )}
          <div className={columnRule}>
            <h3 className="text-[17px] font-semibold text-ink">{t("reach.sellers.title")}</h3>
            <p className="mt-1 text-[14px] text-muted">{t("reach.sellers.hint")}</p>
            <a href="#libraires" className={buttonVariants({ variant: "outline", className: "mt-4 h-11 px-5 no-underline" })}>
              {t("reach.sellers.action")}
            </a>
          </div>
        </div>
      </section>

      <section id="libraires" aria-labelledby="sellers-title" className="mt-14 grid scroll-mt-24 gap-5 desktop:mt-20 desktop:grid-cols-[260px_minmax(0,1fr)] desktop:gap-14">
        <div>
          <h2 id="sellers-title" className={sectionTitle}>{t("sellers.title")}</h2>
          <p className="mt-2 text-[14px] text-muted">{t("sellers.lead")}</p>
        </div>
        <Accordion type="multiple" className="border-t-2 border-ink">
          {SELLER_ITEMS.map((item) => (
            <AccordionItem key={item} value={item} className="border-line">
              <AccordionTrigger className={triggerClass}>{t(`sellers.items.${item}.q`)}</AccordionTrigger>
              <AccordionContent className={answerClass}>{item === "commission" ? saleCost : t(`sellers.items.${item}.a`)}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <ClientMessages segment="help">
        <IdeaForm signedIn={signedIn} />
      </ClientMessages>
    </div>
  );
}
