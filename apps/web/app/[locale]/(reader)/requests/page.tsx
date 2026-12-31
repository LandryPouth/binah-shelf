import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { RequestComposer } from "@/components/requests/request-composer";
import { RequestsBoard } from "@/components/requests/requests-board";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readMyNotifications } from "@/lib/notifications-server";
import { type MyRequestsBoard, readMyRequests, readPopularRequests } from "@/lib/requests-server";
import { NOINDEX_METADATA } from "@/lib/seo";
import { canRefreshSession, getSessionUser } from "@/lib/session";

/** Signed in with the terms still to accept: a reader, with nothing of their own on screen. */
const NOTHING_OF_MINE: MyRequestsBoard = { items: [], ownOpenIds: [], supported: [], supportedIds: [] };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("requests");
  return { ...NOINDEX_METADATA, title: t("metaTitle") };
}

/**
 * `/requests`, « On cherche… » (stories 11-01, 11-04, boards Demande and Demande-mobile): the form to
 * ask for a book beside the readers' requests, by tab, with « moi aussi ». Open to anyone: the lists
 * are anonymous; signed out, the form and « moi aussi » open the sign-in modal. « Mes demandes »
 * comes from `/v1/requests/mine` with the visitor's cookies, keyed on their session.
 * Before the terms are accepted (story 13-03) nothing of the reader's own is read and « Mes demandes »
 * is not shown; posting or « moi aussi » opens the acceptance step.
 */
export default async function RequestsPage() {
  const user = await getSessionUser();
  if (await canRefreshSession(user)) return <SessionRefresh next={routes.requests} />;
  const api = await visitorApi();
  const pending = user?.termsAccepted === false;
  // « Me prévenir sur WhatsApp » (story 11-03): unreadable, the line is simply not shown.
  const [mine, popular, whatsapp] = await Promise.all([
    user && !pending ? readMyRequests(api) : Promise.resolve({ signedOut: true } as const),
    readPopularRequests(api),
    user && !pending ? readMyNotifications(api) : Promise.resolve(null),
  ]);
  const t = await getTranslations("requests");
  return (
    <ClientMessages segment="requests">
      <div data-slot="requests" className="pb-16">
        <header className="pt-2 desktop:pt-6">
          <p className={eyebrowClass}>{t("eyebrow")}</p>
          <h1 className={`mt-3 text-ink ${sectionTitleClass}`}>{t("title")}</h1>
          <p className="mt-3.5 max-w-[640px] text-base text-ink-2 desktop:text-[16.5px]">{t("intro")}</p>
        </header>
        <div className="mt-8 grid items-start gap-8 desktop:mt-10 desktop:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] desktop:gap-12">
          <RequestComposer signedIn={user !== null && (pending || !mine.signedOut)} whatsapp={whatsapp} />
          <RequestsBoard
            popular={popular}
            mine={
              pending
                ? NOTHING_OF_MINE
                : mine.signedOut
                  ? null
                  : { items: mine.items, ownOpenIds: mine.ownOpenIds, supported: mine.supported, supportedIds: mine.supportedIds }
            }
            hideMine={pending}
            signInHref={`${routes.requests}?modal=login&next=${encodeURIComponent(routes.requests)}`}
            now={new Date().toISOString()}
          />
        </div>
      </div>
    </ClientMessages>
  );
}
