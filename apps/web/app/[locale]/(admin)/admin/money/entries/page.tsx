import { getTranslations } from "next-intl/server";
import { OwnerEntriesPanel } from "@/components/admin/money/owner-entries";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getOwnerEntries } from "@/lib/owner-entries";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Frais et retraits » of the desk (story 08-16): what MMGate took and what the owner withdrew, and how
 * much is really theirs. Everything comes from `@Roles('ADMIN')` with the visitor's cookies: the
 * layout's gate is UX only (RULES.md).
 */
export default async function AdminMoneyEntriesPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getOwnerEntries(await visitorApi());
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const t = await getTranslations("ownerEntries");
  return (
    <section aria-labelledby="money-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="money-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
        <p className="mt-4">
          <Link href={routes.adminMoneyPayouts} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
            {t("payouts")}
          </Link>
        </p>
      </div>
      <ClientMessages segment="adminMoneyEntries">
        <OwnerEntriesPanel initial={read.entries} />
      </ClientMessages>
    </section>
  );
}
