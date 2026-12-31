import { BarFrame } from "@binah/ui/components/bar-frame";
import { BarsState } from "@binah/ui/hooks/use-bars";
import { Logo } from "@binah/ui/components/logo";
import { SkipLink } from "@binah/ui/components/skip-link";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import type { Metadata } from "next";
import { TermsPending } from "@/components/legal/terms-pending";
import { NOINDEX_METADATA } from "@/lib/seo";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminNavLinks } from "@/components/admin/admin-nav-links";
import { SecondFactorGate } from "@/components/admin/second-factor-gate";
import { ClientMessages } from "@/components/shell/client-messages";
import { pageFrame, screenColumn } from "@/components/shell/reader-shell";
import { ShellNotices } from "@/components/shell/shell-notices";
import { adminNavItems } from "@/lib/admin-nav";
import { readUnreadIdeaCount } from "@/lib/ideas-server";
import { routes } from "@/lib/navigation";
import { requireAdmin } from "@/lib/session";
import { awaitsTerms } from "@/lib/terms-page";

// The desk is never indexed.
export const metadata: Metadata = NOINDEX_METADATA;

/**
 * The admin desk, for admins only (story 10-07): anyone else, signed out included, gets the site's
 * 404 as for an unknown page; an admin whose session has not given its second factor within 12 hours
 * gets the code screen in the desk's frame, its menu not shown and nothing of the desk read. This gate
 * is UX: a layout is not rendered again on client-side navigation inside the desk, and the page segment
 * renders apart from it (its output still reaches the RSC payload when the gate refuses). The real
 * check is `@Roles('ADMIN')` on every admin API route (the same 404, then 403 `SECOND_FACTOR_REQUIRED`):
 * a desk page shows only data fetched with the visitor's cookies from those routes (RULES.md).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const access = await requireAdmin(routes.admin);
  if (access.kind === "hidden") {
    // A confirmed admin who has not accepted the terms (story 13-03): after a soft navigation, only
    // this asks for the acceptance step. Anyone else never passes here.
    if (await awaitsTerms("admin")) return <TermsPending />;
    // Signed out, session hint or not: the 404 with its status, whose page renews an admin once (review 1).
    notFound();
  }
  const { user } = access;
  if (access.kind === "secondFactor")
    return (
      <AdminShell name={user.name} emailUnconfirmed={false} unreadIdeas={null} menu={false}>
        <ClientMessages segment="secondFactor">
          <SecondFactorGate enrolled={access.enrolled} />
        </ClientMessages>
      </AdminShell>
    );
  // Read once the gate is passed: nothing of the desk before (story 10-07).
  const unreadIdeas = await readUnreadIdeaCount();
  return (
    <AdminShell name={user.name} emailUnconfirmed={!user.emailVerified} unreadIdeas={unreadIdeas}>
      {children}
    </AdminShell>
  );
}

/**
 * The guichet's bar (board Admin-guichet, story 03-04): the mark, « GUICHET », the menu of what
 * exists and the admin's name; epic 10 adds the other sections (« Idées » and its unread count,
 * story 10-01, read by the layout). `requireAdmin` lets in a confirmed ADMIN only, so its reminder
 * shows only if that rule ever loosens. Without `menu`, the bar keeps the mark and its name only (the
 * second factor's screen, story 10-07).
 */
function AdminShell({
  children,
  name,
  emailUnconfirmed,
  unreadIdeas,
  menu = true,
}: {
  children: React.ReactNode;
  name: string;
  emailUnconfirmed: boolean;
  unreadIdeas: number | null;
  menu?: boolean;
}) {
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
            {menu ? (
              <Suspense fallback={null}>
                <AdminNavLinks label={t("menu")} items={items} />
              </Suspense>
            ) : null}
            <span className="flex-1" />
            <span className="max-w-[40vw] truncate text-[13.5px] text-ink-2">{name}</span>
          </div>
          {/* Below 1101 px the menu has no room in the bar: its own row, under it. */}
          {menu ? (
            <Suspense fallback={null}>
              <AdminNavLinks variant="strip" label={t("mobile")} items={items} />
            </Suspense>
          ) : null}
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
