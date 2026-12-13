import { getTranslations } from "next-intl/server";
import { IdeasList } from "@/components/admin/ideas-list";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getIdeas } from "@/lib/ideas";
import { routes } from "@/lib/navigation";

/**
 * « Idées » of the desk (story 10-01): what readers and sellers sent from `/help`, unread first.
 * Everything comes from `@Roles('ADMIN')` with the visitor's cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminIdeasPage() {
  const read = await getIdeas(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.adminIdeas} />;
  // Not an admin: the layout shows « réservé » in place of this page.
  if (read.kind === "forbidden") return null;
  const t = await getTranslations("adminIdeas");
  return (
    <section aria-labelledby="ideas-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="ideas-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
        <p className="mt-3 text-[14px] font-semibold text-ink">{t("unread", { count: read.list.unreadCount })}</p>
      </div>
      <ClientMessages segment="adminIdeas">
        <IdeasList initial={read.list.items} now={Date.now()} />
      </ClientMessages>
    </section>
  );
}
