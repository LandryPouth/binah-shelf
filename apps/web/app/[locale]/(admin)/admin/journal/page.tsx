import { getTranslations } from "next-intl/server";
import { JournalList } from "@/components/admin/journal/journal-list";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getJournal, journalFilter } from "@/lib/journal";
import { routes } from "@/lib/navigation";

/**
 * « Journal » of the desk (story 10-02): who did what, when, why, before and after, newest first.
 * Everything comes from `@Roles('ADMIN')` with the visitor's cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminJournalPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const { kind } = await searchParams;
  const filter = journalFilter(Array.isArray(kind) ? kind[0] : kind);
  const read = await getJournal(await visitorApi(), filter);
  if (read.kind === "signedOut") return <SessionRefresh next={routes.adminJournal} />;
  // Not an admin: the layout shows « réservé » in place of this page.
  if (read.kind === "forbidden") return null;
  const t = await getTranslations("journal");
  return (
    <section aria-labelledby="journal-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{t("eyebrow")}</p>
        <h1 id="journal-title" tabIndex={-1} className="mt-4 max-w-[900px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[640px] text-muted">{t("lead")}</p>
      </div>
      <ClientMessages segment="adminJournal">
        <JournalList key={filter} filter={filter} initial={read.page} />
      </ClientMessages>
    </section>
  );
}
