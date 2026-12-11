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
