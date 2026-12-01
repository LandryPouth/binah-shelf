import { getFormatter } from "next-intl/server";
import { AccountView } from "@/components/account/my-account/account-view";
import type { AccountDevice } from "@/components/account/my-account/types";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";

/** Dates of the account page read in the reader's country. */
const TIME_ZONE = "Africa/Douala";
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

  const client = await visitorApi();
  const [me, sessions] = await Promise.all([
    client.GET("/v1/me", { cache: "no-store" }),
    client.GET("/v1/me/sessions", { cache: "no-store" }),
  ]);
  // Signed out between the guard and the data (revoked, expired): the browser renews or signs in.
  if (me.response.status === 401 || sessions.response.status === 401) return <SessionRefresh next={routes.account} />;
  if (!me.data || !sessions.data) throw new Error(`account: /v1/me answered ${me.response.status}, sessions ${sessions.response.status}`);

  const format = await getFormatter();
  const now = new Date();
  // This device first, then the most recently used.
  const ordered = [...sessions.data].sort((a, b) => Number(b.current) - Number(a.current));
  const devices: AccountDevice[] = ordered.map((session) => {
    const lastUsed = new Date(session.lastUsedAt);
    return {
      id: session.id,
      device: session.device ?? null,
      lastUsed: now.getTime() - lastUsed.getTime() < JUST_NOW_MS ? null : format.relativeTime(lastUsed, now),
      current: session.current,
    };
  });
  return (
    <ClientMessages segment="account">
      <AccountView
        profile={{
          name: me.data.name,
          email: me.data.email,
          emailVerified: me.data.emailVerified,
          hasPassword: me.data.hasPassword,
          providers: me.data.providers,
          memberSince: format.dateTime(new Date(me.data.memberSince), { month: "long", year: "numeric", timeZone: TIME_ZONE }),
        }}
        devices={devices}
      />
    </ClientMessages>
  );
}
