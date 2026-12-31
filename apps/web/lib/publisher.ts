/**
 * Who publishes Binah Shelf (story 13-03): the legal pages read it. `null`: the owner has not given
 * it yet. The page then shows « À compléter » and a production build stops, naming the field.
 * Nothing here is ever invented; only the owner fills it.
 */
export interface Publisher {
  /** The person or company that publishes the site. */
  name: string | null;
  /** Its postal address. */
  address: string | null;
  publicationDirector: string | null;
  /** Where a reader or a shop writes, for their rights too. */
  contact: string | null;
  /**
   * The day (`YYYY-MM-DD`) a lawyer's review of the four pages was recorded. Until then each page
   * says « Version provisoire, en cours de relecture ».
   */
  lawyerReviewedOn: string | null;
}

export const PUBLISHER: Publisher = {
  name: null,
  address: null,
  publicationDirector: null,
  contact: null,
  lawyerReviewedOn: null,
};

const REQUIRED = ["name", "address", "publicationDirector", "contact"] as const;

export function missingPublisherFields(publisher: Publisher = PUBLISHER): string[] {
  return REQUIRED.filter((field) => !publisher[field]?.trim());
}

/**
 * `.invalid` can never be a real site (RFC 2606): CI builds « as production » with the example
 * variables (`ci/production.example.env`) and no publisher, and nothing built that way can be served.
 */
const isExampleSite = (url: string | undefined): boolean => /^https?:\/\/[^/]*\.invalid(\/|$)/.test(url?.trim() ?? "");

/** Called by `next.config.ts` after the variables' check (story 13-01): Vercel's production build only. */
export function assertPublisherIdentity(env: Record<string, string | undefined> = process.env, publisher: Publisher = PUBLISHER): void {
  if (!env.VERCEL || env.VERCEL_ENV !== "production" || isExampleSite(env.NEXT_PUBLIC_SITE_URL)) return;
  const missing = missingPublisherFields(publisher);
  if (missing.length)
    throw new Error(`The production build refuses the publisher's placeholders in apps/web/lib/publisher.ts: ${missing.join(", ")}.`);
}
