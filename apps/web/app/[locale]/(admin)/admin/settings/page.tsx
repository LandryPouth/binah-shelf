import { getTranslations } from "next-intl/server";
import { PricingSettingsPanel } from "@/components/admin/settings/pricing-settings";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { getPricingSettings } from "@/lib/admin-pricing";
import { visitorApi } from "@/lib/api";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Réglages » of the desk (story 08-12): the commission, the provider's fee and the reader's share,
 * what they give on 10 000 F of books, who changed them and why. Everything comes from
 * `@Roles('ADMIN')` with the visitor's cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminSettingsPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getPricingSettings(await visitorApi());
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const t = await getTranslations("adminSettings");
  return (
    <section aria-labelledby="settings-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="settings-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminSettings">
        <PricingSettingsPanel initial={read.settings} />
      </ClientMessages>
    </section>
  );
}
