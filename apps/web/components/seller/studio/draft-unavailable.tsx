import { EmptyState } from "@binah/ui/components/states";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SuspendedState } from "@/components/seller/suspended-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import type { DraftRead } from "@/lib/seller-drafts-server";
import { routes } from "@/lib/navigation";
import { getMySuspension } from "@/lib/shops";

/**
 * Why the studio does not open (story 15-06): a shop not approved leads to its application; a draft
 * or copy of another shop (or deleted) is « introuvable »; a suspended shop (story 10-03) reads its
 * suspension, never an offer to apply again; 100 open drafts already; a copy the owner removed
 * (story 10-04, when its own page cannot be read). A reader or an
 * admin: nothing, the seller layout already says it.
 */
export async function DraftUnavailable({ kind }: { kind: Exclude<DraftRead["kind"], "draft" | "signedOut"> }) {
  if (kind === "forbidden") return null;
  if (kind === "notApproved") {
    const suspension = await getMySuspension(await visitorApi());
    if (suspension)
      return (
        <ClientMessages segment="myBooks">
          <SuspendedState since={suspension.since} reason={suspension.reason} />
        </ClientMessages>
      );
    const t = await getTranslations("listingForm.notApproved");
    return (
      <EmptyState linkAs={Link} level={1} label={t("label")} title={t("title")} description={t("description")} actions={[{ href: routes.sellOnboarding, label: t("action"), variant: "ink" }]} />
    );
  }
  const tStudio = await getTranslations("studio");
  const say =
    kind === "limit"
      ? { label: tStudio("limit.label"), title: tStudio("limit.title"), description: tStudio("limit.description"), action: tStudio("limit.action") }
      : kind === "removed"
        ? { label: tStudio("removed.label"), title: tStudio("removed.title"), description: tStudio("removed.description"), action: tStudio("removed.action") }
        : kind === "unavailable"
        ? { label: tStudio("unavailable.label"), title: tStudio("unavailable.title"), description: tStudio("unavailable.description"), action: tStudio("unavailable.action") }
        : { label: tStudio("notFound.label"), title: tStudio("notFound.title"), description: tStudio("notFound.description"), action: tStudio("notFound.action") };
  return <EmptyState linkAs={Link} level={1} label={say.label} title={say.title} description={say.description} actions={[{ href: routes.sellerBooks, label: say.action, variant: "ink" }]} />;
}
