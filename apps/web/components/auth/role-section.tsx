import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ReaderShell } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";
import type { SessionUser } from "@binah/openapi-client";
import { type Role, requireRole } from "@/lib/session";

export type RestrictedSpace = "seller" | "admin";

/**
 * The layout gate of a space kept for some roles (`/seller`, `/admin`): its pages for
 * those roles; for anyone else signed in, the full-height « réservé » state inside the
 * reader's frame, so the space's own navigation is never rendered; signed out, a quiet
 * refresh or `/login?next=…` (`requireRole`). UX only: the API guards each route.
 */
export async function RoleSection({
  section,
  roles,
  space,
  children,
}: {
  section: string;
  roles: readonly Role[];
  space: RestrictedSpace;
  children: React.ReactNode;
}) {
  const access = await requireRole(section, roles);
  if (access.kind === "refresh") return <SessionRefresh next={access.next} />;
  if (access.kind === "forbidden") return <SpaceForbidden space={space} user={access.user} />;
  return children;
}

/** « Cet espace est réservé… », with the way back home (board Etats, full-height state). */
export function SpaceForbidden({ space, user }: { space: RestrictedSpace; user: SessionUser }) {
  const t = useTranslations("states");
  return (
    <ReaderShell user={{ name: user.name }}>
      <EmptyState
        level={1}
        linkAs={Link}
        label={t("forbidden.label")}
        title={t(`forbidden.${space}.title`)}
        description={t(`forbidden.${space}.description`)}
        actions={[{ href: routes.home, label: t("backHome"), variant: "ink" }]}
      />
    </ReaderShell>
  );
}
