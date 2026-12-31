import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Catalogue } from "@/components/admin/catalogue/catalogue";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { getCatalogue } from "@/lib/admin-listings";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminCatalogue");
  return { title: t("metaTitle") };
}

/**
 * « Catalogue » of the guichet (story 10-04): the copies on sale and those removed, with the
 * owner's « Retirer » and « Remettre ». Everything comes from `@Roles('ADMIN')` with the visitor's
 * cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminCataloguePage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getCatalogue(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.adminCatalogue} />;
  // Not an admin: the layout shows « réservé » in place of this page.
  if (read.kind === "forbidden") return null;
  const t = await getTranslations("adminCatalogue");
  return (
    <section aria-labelledby="catalogue-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="catalogue-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminCatalogue">
        <Catalogue initial={read.list} />
      </ClientMessages>
    </section>
  );
}
