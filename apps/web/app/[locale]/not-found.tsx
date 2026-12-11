import { NotFoundState } from "@binah/ui/components/states";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ReaderShell } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";

/** Any unknown URL (status 404): the 404 state of the `Etats` board, inside the reader's frame. */
export default function NotFound() {
  const t = useTranslations("states");
  return (
    <ReaderShell>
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
