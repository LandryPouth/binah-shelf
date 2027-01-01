import { getFormatter, getTranslations } from "next-intl/server";
import { AccountView } from "@/components/account/my-account/account-view";
import type { AccountDevice } from "@/components/account/my-account/types";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { memberSinceOf } from "@/lib/format";
import { readMyNotifications } from "@/lib/notifications-server";
import { readReceivedTags } from "@/lib/ratings";
import { getFormat } from "@/lib/format-server";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";

/** A device used within this window reads « maintenant ». */
const JUST_NOW_MS = 2 * 60 * 1000;

/**
 * `/account` (story 02-06). The layout's guard does not re-run on a soft navigation:
 * the page checks the session itself, beside its data, and every figure on it comes
 * from `/v1/me*` with the visitor's cookies, keyed on their session.
 */
export default async function AccountPage() {
  const access = await requireSession(routes.account);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;

  const client = await visitorApi();
  const [me, sessions, notifications, received] = await Promise.all([
    client.GET("/v1/me", { cache: "no-store" }),
    client.GET("/v1/me/sessions", { cache: "no-store" }),
    // « Ce qu'on vous envoie » (story 11-03): unreadable, its own error state.
    readMyNotifications(client),
    // « Ce que disent les boutiques » (story 18-04): unreadable, no section.
    readReceivedTags(client),
  ]);
  // Signed out between the guard and the data (revoked, expired), or a token that does
  // not name its session yet (sessions 401): the browser renews or signs in.
  if (me.response.status === 401 || sessions.response.status === 401) return <SessionRefresh next={routes.account} />;
  if (!me.data) throw new Error(`account: /v1/me answered ${me.response.status}`);

  const format = await getFormatter();
  const formats = await getFormat();
  const onboarding = await getTranslations("onboarding");
  const account = await getTranslations("myAccount");
  // A seller whose shop is approved goes to their space, never back to « Ouvrir ma boutique » (story 16-04).
  // The session's role is the UX hint only: the seller layout and the API decide. An ADMIN enters the
  // seller space too (its layout lets SELLER and ADMIN in), so never the onboarding link for them (review 16-04).
  const seller = access.user.role === "SELLER" || access.user.role === "ADMIN";
  const now = new Date();
  // The device list failing leaves the rest of the page usable: its own error state.
  const devices: AccountDevice[] | null = sessions.data
    ? // This device first, then the most recently used.
      [...sessions.data]
        .sort((a, b) => Number(b.current) - Number(a.current))
        .map((session) => {
          const lastUsed = new Date(session.lastUsedAt);
          return {
            id: session.id,
            device: session.device ?? null,
            // This device is in use right now: its `lastUsedAt` only moves when its tokens renew.
            lastUsed:
              session.current || now.getTime() - lastUsed.getTime() < JUST_NOW_MS ? null : format.relativeTime(lastUsed, now),
            current: session.current,
          };
        })
    : null;
  return (
    <ClientMessages segment="account">
      <AccountView
        profile={{
          name: me.data.name,
          email: me.data.email,
          emailVerified: me.data.emailVerified,
          hasPassword: me.data.hasPassword,
          providers: me.data.providers,
          // « novembre 2026 » / « November 2026 »: the month of Douala's day (story 12-03, shared module).
          memberSince: memberSinceOf(formats, me.data.memberSince),
        }}
        devices={devices}
        sellLabel={seller ? account("sellerSpace") : onboarding("entry")}
        sellHref={seller ? routes.seller : routes.sellOnboarding}
        notifications={notifications}
        received={received}
      />
    </ClientMessages>
  );
}
