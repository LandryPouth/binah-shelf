/**
 * An error thrown on purpose, to check on the preview that Sentry receives it with a readable
 * stack (story 13-05). A 404 everywhere else.
 */
export const dynamic = "force-dynamic";

export function GET(): Response {
  if (process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT !== "preview") return new Response(null, { status: 404 });
  throw new Error("Sentry probe");
}
