import { getTranslations } from "next-intl/server";
import { TranslationPanel } from "@/components/admin/translation-panel";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { getTranslationOverview } from "@/lib/admin-translation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";

/**
 * « Traduction » of the desk (story 12-05, R8): the owner's switch of machine translation, this
 * month's and today's billed characters against the budgets, today's top shops, the circuit.
 * Everything comes from `@Roles('ADMIN')` with the visitor's cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminTranslationPage() {
  const read = await getTranslationOverview(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.adminTranslation} />;
  // Not an admin: the layout shows « réservé » in place of this page.
  if (read.kind === "forbidden") return null;
  const t = await getTranslations("adminTranslation");
  return (
    <section aria-labelledby="translation-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="translation-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminTranslation">
        <TranslationPanel initial={read.overview} />
      </ClientMessages>
    </section>
  );
}
