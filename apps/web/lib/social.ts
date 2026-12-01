import type { components } from "@binah/openapi-client";
import { safeNext } from "./safe-next";

/** Google or Facebook (story 02-05): the services the API has keys for. */
export type SocialProvider = components["schemas"]["SocialProvider"];
export const SOCIAL_PROVIDERS = ["google", "facebook"] as const satisfies readonly SocialProvider[];

/** Why a sign-in through a provider came back to `/login` (`?social=`), as the API names it. */
export const SOCIAL_FAILURES = ["cancelled", "failed", "email_exists", "already_linked"] as const;
export type SocialFailure = (typeof SOCIAL_FAILURES)[number];

export const PROVIDER_LABELS: Record<SocialProvider, string> = { google: "Google", facebook: "Facebook" };

export const isSocialProvider = (value: unknown): value is SocialProvider =>
  (SOCIAL_PROVIDERS as readonly unknown[]).includes(value);
const isSocialFailure = (value: unknown): value is SocialFailure => (SOCIAL_FAILURES as readonly unknown[]).includes(value);

export type SocialNotice = { failure: SocialFailure; provider: SocialProvider };

/**
 * The notice of `?social=…&social_provider=…` (namespaced: a page's own `?provider=`
 * is never read or cleared by the modal), only when both are values the API sends.
 */
export function socialNotice(social: unknown, provider: unknown): SocialNotice | null {
  const failure = Array.isArray(social) ? social[0] : social;
  const name = Array.isArray(provider) ? provider[0] : provider;
  return isSocialFailure(failure) && isSocialProvider(name) ? { failure, provider: name } : null;
}

/**
 * Where a provider button goes: the API's start route, through the site's own origin,
 * as a full navigation (the API answers with a redirect to the provider).
 */
export function socialHref(provider: SocialProvider, next: string | null): string {
  const path = safeNext(next);
  return path === "/" ? `/api/v1/auth/social/${provider}` : `/api/v1/auth/social/${provider}?next=${encodeURIComponent(path)}`;
}
