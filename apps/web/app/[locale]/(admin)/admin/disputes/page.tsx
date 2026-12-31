import { getTranslations } from "next-intl/server";
import { DisputeQueue } from "@/components/admin/disputes/dispute-queue";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { getOwnerDisputes } from "@/lib/admin-disputes";
import { visitorApi } from "@/lib/api";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Litiges » of the guichet (story 09-05): the disputes reader and shop did not settle, oldest
 * escalation first, from `@Roles('ADMIN')` with the visitor's cookies (the layout's gate is UX only, RULES.md).
 */
export default async function AdminDisputesPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getOwnerDisputes(await visitorApi());
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const t = await getTranslations("adminDisputes");
  return (
    <section aria-labelledby="admin-disputes-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="admin-disputes-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminDisputes">
        <DisputeQueue list={read.list} now={Date.now()} />
      </ClientMessages>
    </section>
  );
}
