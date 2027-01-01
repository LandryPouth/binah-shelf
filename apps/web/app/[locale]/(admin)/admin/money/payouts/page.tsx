import { getTranslations } from "next-intl/server";
import { PayoutsPanel } from "@/components/admin/money/payouts-panel";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getPayoutDesk } from "@/lib/payout-desk";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * « Versements aux boutiques » of the desk (story 08-19): whether money leaves, and the payouts that
 * wait for the owner. Everything comes from `@Roles('ADMIN')` with the visitor's cookies: the layout's
 * gate is UX only (RULES.md).
 */
export default async function AdminPayoutsPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const read = await getPayoutDesk(await visitorApi());
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const t = await getTranslations("adminPayouts");
  return (
    <section aria-labelledby="payouts-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <h1 id="payouts-title" tabIndex={-1} className="max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
      </div>
      <ClientMessages segment="adminPayouts">
        <PayoutsPanel initialMoney={read.money} initialList={read.list} />
      </ClientMessages>
    </section>
  );
}
