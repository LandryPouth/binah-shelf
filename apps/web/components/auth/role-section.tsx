import { EmptyState } from "@binah/ui/components/states";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ReaderShell } from "@/components/shell/reader-shell";
import { readCartCount } from "@/lib/cart-count-server";
import { routes } from "@/lib/navigation";
import type { SessionUser } from "@binah/openapi-client";
import { type Role, requireRole } from "@/lib/session";

export type RestrictedSpace = "seller" | "admin";

/**
 * The layout gate of a space kept for some roles (`/seller`, `/admin`): its shell for
 * those roles; for anyone else signed in, the full-height « réservé » state inside the
 * reader's frame, so the space's own navigation is not shown; signed out, a quiet
 * refresh or `/login?next=…` (`requireRole`).
 *
 * UX only. Next renders the page segment apart from its layout, so a page under a
 * refused layout still runs and its output still reaches the RSC payload. A seller or
 * admin page must therefore show only data fetched with the visitor's cookies from
 * `@Roles` API routes, or call `requireRole` itself (RULES.md).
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
  /** The space's shell, given the signed-in user (its « confirmez » reminder reads it). */
  children: (user: SessionUser) => React.ReactNode;
}) {
  const access = await requireRole(section, roles);
  if (access.kind === "refresh") return <SessionRefresh next={access.next} />;
  // The reader's frame shows the bag's real count here too (story 07-02, « any page »).
  if (access.kind === "forbidden") return <SpaceForbidden space={space} user={access.user} cartCount={await readCartCount()} />;
  return children(access.user);
}

/**
 * « Cet espace est réservé… », with the way back home (board Etats, full-height state).
 * The sell links of the reader's frame lead here until epic 03 brings the shop
 * sign-up, so the seller state says it is coming rather than leaving a wall.
 */
export function SpaceForbidden({
  space,
  user,
  cartCount = null,
}: {
  space: RestrictedSpace;
  user: SessionUser;
  /** The bag's count the server read (`null`: none). */
  cartCount?: number | null;
}) {
  const t = useTranslations("states");
  return (
    // An ADMIN whose address is not confirmed lands here: the reminder is the way back in.
    <ReaderShell user={{ name: user.name }} emailUnconfirmed={!user.emailVerified} cartCount={cartCount}>
      <EmptyState
        level={1}
        linkAs={Link}
        label={t("forbidden.label")}
        title={t(`forbidden.${space}.title`)}
        description={
          space === "seller"
            ? `${t("forbidden.seller.description")} ${t("forbidden.seller.soon")}`
            : t("forbidden.admin.description")
        }
        actions={[{ href: routes.home, label: t("backHome"), variant: "ink" }]}
      />
    </ReaderShell>
  );
}
