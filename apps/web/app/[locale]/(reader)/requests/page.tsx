import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { MyRequests } from "@/components/requests/my-requests";
import { RequestForm } from "@/components/requests/request-form";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readMyNotifications } from "@/lib/notifications-server";
import { readMyRequests } from "@/lib/requests-server";
import { NOINDEX_METADATA } from "@/lib/seo";
import { canRefreshSession, getSessionUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("requests");
  return { ...NOINDEX_METADATA, title: t("metaTitle") };
}

/**
 * `/requests`, « On cherche… » (story 11-01, board Demande reduced): the form to ask for a book and
 * « Mes demandes ». Open to anyone: signed out, the form opens the sign-in modal. The requests come
 * from `/v1/requests/mine` with the visitor's cookies, keyed on their session.
 */
export default async function RequestsPage() {
  const user = await getSessionUser();
  if (await canRefreshSession(user)) return <SessionRefresh next={routes.requests} />;
  const client = user ? await visitorApi() : null;
  // « Me prévenir sur WhatsApp » (story 11-03): unreadable, the line is simply not shown.
  const [mine, whatsapp] = client
    ? await Promise.all([readMyRequests(client), readMyNotifications(client)])
    : [{ signedOut: true } as const, null];
  const t = await getTranslations("requests");
  return (
    <ClientMessages segment="requests">
      <div data-slot="requests" className="pb-16">
        <header className="pt-2 desktop:pt-6">
          <p className={eyebrowClass}>{t("eyebrow")}</p>
          <h1 className={`mt-3 text-ink ${sectionTitleClass}`}>{t("title")}</h1>
          <p className="mt-3.5 max-w-[560px] text-base text-ink-2">{t("intro")}</p>
        </header>
        <RequestForm signedIn={!mine.signedOut} whatsapp={whatsapp} />
        <MyRequests
          items={mine.signedOut ? [] : mine.items}
          signedOut={mine.signedOut}
          signInHref={`${routes.requests}?modal=login&next=${encodeURIComponent(routes.requests)}`}
        />
      </div>
    </ClientMessages>
  );
}
