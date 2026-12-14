import { NotFoundState } from "@binah/ui/components/states";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ReaderShell } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";
import { AdminSessionRenewal } from "@/components/auth/admin-session-renewal";
import { adminSessionRenewable } from "@/lib/session";

/**
 * Any unknown URL (status 404): the 404 state of the `Etats` board, inside the reader's frame. The guichet
 * answers it too to anyone not signed in (story 10-07): there, with the session hint, one silent renewal
 * renders the page again for an admin whose access cookie expired; the status stays 404 for everyone.
 */
export default async function NotFound() {
  return <NotFoundPage renew={await adminSessionRenewable()} />;
}

function NotFoundPage({ renew }: { renew: boolean }) {
  const t = useTranslations("states");
  return (
    <ReaderShell>
      {renew ? <AdminSessionRenewal /> : null}
      <NotFoundState
        linkAs={Link}
        label={t("notFound.label")}
        title={t("notFound.title")}
        description={t("notFound.description")}
        actions={[
          { href: routes.home, label: t("backHome"), variant: "ink" },
          { href: routes.search, label: t("searchBook"), variant: "line" },
        ]}
      />
    </ReaderShell>
  );
}
