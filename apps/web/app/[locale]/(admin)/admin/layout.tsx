import { BarFrame } from "@binah/ui/components/bar-frame";
import { BarsState } from "@binah/ui/hooks/use-bars";
import { Logo } from "@binah/ui/components/logo";
import { SkipLink } from "@binah/ui/components/skip-link";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { AdminNavLinks } from "@/components/admin/admin-nav-links";
import { RoleSection } from "@/components/auth/role-section";
import { pageFrame, screenColumn } from "@/components/shell/reader-shell";
import { ShellNotices } from "@/components/shell/shell-notices";
import { adminNavItems } from "@/lib/admin-nav";
import { readUnreadIdeaCount } from "@/lib/ideas-server";
import { routes } from "@/lib/navigation";

// The desk is never indexed.
export const metadata: Metadata = NOINDEX_METADATA;

/**
 * The admin desk, for admins only. This gate is UX: a layout is not rendered again on
 * client-side navigation inside the desk, and the page segment renders apart from it
 * (its output still reaches the RSC payload when the gate refuses). The real check is
 * `@Roles('ADMIN')` on every admin API route: a desk page shows only data fetched with
 * the visitor's cookies from those routes, or calls `requireRole` itself (RULES.md).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const unreadIdeas = await readUnreadIdeaCount();
  return (
    <RoleSection section={routes.admin} roles={["ADMIN"]} space="admin">
      {(user) => (
        <AdminShell name={user.name} emailUnconfirmed={!user.emailVerified} unreadIdeas={unreadIdeas}>
          {children}
        </AdminShell>
      )}
    </RoleSection>
  );
}

/**
 * The guichet's bar (board Admin-guichet, story 03-04): the mark, « GUICHET », the menu of what
 * exists and the admin's name; epic 10 adds the other sections (« Idées » and its unread count,
 * story 10-01, read by the layout). `requireRole` lets in a confirmed ADMIN only, so its reminder
 * shows only if that rule ever loosens.
 */
function AdminShell({ children, name, emailUnconfirmed, unreadIdeas }: { children: React.ReactNode; name: string; emailUnconfirmed: boolean; unreadIdeas: number | null }) {
  const t = useTranslations("adminNav");
  const shell = useTranslations("shell");
  const items = adminNavItems(t, unreadIdeas);
  return (
    <>
      <SkipLink label={shell("skip")} />
      <div className={screenColumn}>
        <BarFrame slot="admin-nav">
          <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-4 px-[18px] desktop:h-[70px] desktop:px-10">
            <Link href={routes.home} aria-label={t("home")} className={cn("flex min-h-11 items-center rounded-full text-ink no-underline", focusRing)}>
              <Logo size={36} variant="mark" />
            </Link>
            <span className="font-mono text-[11px] tracking-[0.08em] text-accent-strong uppercase">{t("title")}</span>
            <Suspense fallback={null}>
              <AdminNavLinks label={t("menu")} items={items} />
            </Suspense>
            <span className="flex-1" />
            <span className="max-w-[40vw] truncate text-[13.5px] text-ink-2">{name}</span>
          </div>
          {/* Below 901 px the menu has no room in the bar: its own row, under it. */}
          <Suspense fallback={null}>
            <AdminNavLinks variant="strip" label={t("mobile")} items={items} />
          </Suspense>
        </BarFrame>
        <main id="contenu" className={pageFrame}>
          {children}
        </main>
      </div>
      {/* The page's scroll for the bar's glass (`data-scrolled`); the admin's bar never steps aside. */}
      <BarsState hideBars={false} />
      <ShellNotices emailUnconfirmed={emailUnconfirmed} tabBar={false} />
    </>
  );
}
