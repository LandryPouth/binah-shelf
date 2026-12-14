import type { ApiClient, SessionUser } from "@binah/openapi-client";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { visitorApi } from "./api";
import { PATH_HEADER } from "./edge";
import { localeOfPath, withLocale, withoutLocale } from "./locale";
import { loginHref, safeNext } from "./safe-next";

/** Set by the API (httpOnly); only its presence is read here, never its value. */
const ACCESS_COOKIE = "access_token";
/**
 * `signed_in=1`, set by the API beside the tokens (no secret in it). The refresh cookie
 * travels on `/api/v1/auth` only, so a page request never carries it: this hint is how
 * the server knows a refresh is worth trying once the 15-minute access cookie is gone.
 */
export const SESSION_HINT_COOKIE = "signed_in";

/**
 * The signed-in reader, from `/v1/auth/me` with the visitor's cookies, or null when
 * signed out. An API that cannot be reached also answers null: the page renders
 * signed out rather than failing.
 */
export async function getSessionUser(client?: ApiClient): Promise<SessionUser | null> {
  if (!client) return currentUser();
  return fetchMe(client);
}

/**
 * Once per request: the root layout and the reader layout both ask. No access cookie,
 * no call: a signed-out visitor costs the API nothing.
 */
const currentUser = cache(async () => {
  if (!(await cookies()).has(ACCESS_COOKIE)) return null;
  return fetchMe(await visitorApi());
});

async function fetchMe(client: ApiClient): Promise<SessionUser | null> {
  try {
    const { data } = await client.GET("/v1/auth/me", { cache: "no-store" });
    return data ?? null;
  } catch {
    return null;
  }
}

/**
 * Signed out on the server, but the browser may still hold a refresh cookie: it should
 * try one refresh. A server component cannot set cookies, and never sees that one.
 */
export async function canRefreshSession(user: SessionUser | null): Promise<boolean> {
  return user === null && (await cookies()).has(SESSION_HINT_COOKIE);
}

export type PrivateAccess = { user: SessionUser } | { user: null; next: string };

/**
 * The guard of the private sections (`/account`, `/shelf`, `/cart`), called by their
 * layouts. Signed in: the reader. Signed out with no session to renew: straight to
 * `/login?next=<this page>`. Signed out with the session hint: `{ user: null, next }`,
 * and the layout lets the browser refresh (`SessionRefresh`), which comes back here
 * signed in, or goes to `/login` when the refresh is refused.
 */
export async function requireSession(section: string): Promise<PrivateAccess> {
  const user = await currentUser();
  if (user) return { user };
  const next = pagePath((await headers()).get(PATH_HEADER), section);
  if (!(await canRefreshSession(null))) redirect(loginHref(next));
  return { user: null, next };
}

/**
 * The page asked for, when it is under `section`; otherwise the section itself. Its language
 * prefix is kept and does not count for the section (story 12-01): `/en/account` is under `/account`.
 */
function pagePath(raw: string | null, section: string): string {
  const path = safeNext(raw);
  const locale = localeOfPath(path);
  const pathname = withoutLocale(path).split(/[?#]/)[0]!;
  if (pathname === section || pathname.startsWith(`${section}/`)) return path;
  return locale ? withLocale(section, locale) : section;
}

export type Role = SessionUser["role"];

export type RoleAccess =
  | { kind: "allowed"; user: SessionUser }
  | { kind: "refresh"; next: string }
  | { kind: "forbidden"; user: SessionUser };

/**
 * The gate of the seller and admin spaces, called by their layouts. Signed out: as
 * `requireSession` (refresh, or `/login?next=…`). Signed in without one of `roles`:
 * `forbidden` (an ADMIN with an unconfirmed address too), and the layout shows the full-height « réservé » state instead of the
 * space. This is UX only: every seller and admin API route carries its own `@Roles`.
 */
export async function requireRole(section: string, roles: readonly Role[]): Promise<RoleAccess> {
  const access = await requireSession(section);
  if (!access.user) return { kind: "refresh", next: access.next };
  const { user } = access;
  // As `@Roles` on the API: an ADMIN whose address is not confirmed holds no role power (story 02-04).
  const empowered = user.role !== "ADMIN" || user.emailVerified;
  return roles.includes(user.role) && empowered
    ? { kind: "allowed", user: access.user }
    : { kind: "forbidden", user: access.user };
}

export type AdminAccess =
  | { kind: "allowed"; user: SessionUser }
  | { kind: "secondFactor"; user: SessionUser; enrolled: boolean }
  | { kind: "hidden" };

/**
 * The guichet's gate (story 10-07), called by its layout. Anyone but an ADMIN with a confirmed
 * address, signed out included, is `hidden`: the site's 404, as for an unknown page, with no
 * `/login` and no « réservé ». Signed out with the session hint too: the status must be 404 for
 * whoever is not signed in (review 1), so the renewal happens in the site's 404 page
 * (`adminSessionRenewable`), which renders the guichet again once the session is back. An ADMIN whose session has not given its second factor within 12 hours gets
 * `secondFactor` (the code screen, nothing of the guichet read). UX only: every admin API route
 * answers the same 404, and 403 `SECOND_FACTOR_REQUIRED`, itself.
 */
export async function requireAdmin(section: string): Promise<AdminAccess> {
  const user = await currentUser();
  if (!user) return { kind: "hidden" };
  // As `@Roles('ADMIN')` on the API: an ADMIN whose address is not confirmed holds no role power (story 02-04).
  if (user.role !== "ADMIN" || !user.emailVerified) return { kind: "hidden" };
  const { data, response } = await (await visitorApi()).GET("/v1/me/second-factor", { cache: "no-store" });
  if (!data) {
    // The session ended between the two reads: as signed out without a hint.
    if (response.status === 401 || response.status === 404) return { kind: "hidden" };
    throw new Error(`GET /v1/me/second-factor failed with status ${response.status}`);
  }
  return data.validUntil ? { kind: "allowed", user } : { kind: "secondFactor", user, enrolled: data.enrolled };
}

/**
 * Whether the site's 404 should try one silent renewal (story 10-07, review 1): the page asked is
 * the guichet (`/admin`, any language), nobody is signed in, and the session hint is there. The
 * guichet's layout answers 404 to anyone not signed in, so an admin whose 15-minute access cookie
 * expired lands on the 404 first; renewed, the page renders again and the gate lets them through.
 * Anyone else gets a refused renewal and the same 404, whose status never changed.
 */
export async function adminSessionRenewable(section = "/admin"): Promise<boolean> {
  const path = safeNext((await headers()).get(PATH_HEADER));
  const pathname = withoutLocale(path).split(/[?#]/)[0]!;
  if (pathname !== section && !pathname.startsWith(`${section}/`)) return false;
  if (!(await cookies()).has(SESSION_HINT_COOKIE)) return false;
  return (await currentUser()) === null;
}
