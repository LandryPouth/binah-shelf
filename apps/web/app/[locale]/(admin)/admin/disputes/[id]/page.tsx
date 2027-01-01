import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { getTranslations } from "next-intl/server";
import { OwnerDisputeView } from "@/components/admin/disputes/owner-dispute";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { getOwnerDispute } from "@/lib/admin-disputes";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readRefunds } from "@/lib/refunds";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * `/admin/disputes/{id}` (story 09-05): one dispute for the owner, from `@Roles('ADMIN')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md), and « Décision » while it is escalated.
 * Story 08-07: its refund, from `/v1/admin/orders/{ref}/refunds`.
 */
export default async function AdminDisputePage({ params }: { params: Promise<{ id: string }> }) {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const id = decodeURIComponent((await params).id).toLowerCase();
  const client = await visitorApi();
  const read = await getOwnerDispute(client, id);
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (read.kind === "refused") return null;
  const refunds = read.kind === "ready" ? (await readRefunds(client, read.dispute.orderRef, "owner")).refunds : [];
  const t = await getTranslations("adminDisputes");
  return (
    <section aria-labelledby="admin-disputes-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>
          <Link href={routes.adminDisputes} className={cn("rounded-sm underline underline-offset-4", focusRing)}>
            {t("back")}
          </Link>
        </p>
        <h1 id="admin-disputes-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
      </div>
      <ClientMessages segment="adminDisputes">
        {read.kind === "ready" ? <OwnerDisputeView dispute={read.dispute} refunds={refunds} /> : <output className="block max-w-[640px] text-[15px] text-ink-2">{t("missing")}</output>}
      </ClientMessages>
    </section>
  );
}
