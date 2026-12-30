/**
 * An error thrown on purpose, to check on the preview that Sentry receives it with a readable
 * stack (story 13-05). A 404 everywhere else, and always on a Vercel production deployment,
 * whatever the hand-typed variable says.
 */
import { sentryEnvironment } from "@/lib/sentry-options";

export const dynamic = "force-dynamic";

export function GET(): Response {
  if (process.env.VERCEL_ENV === "production" || sentryEnvironment() !== "preview")
    return new Response(null, { status: 404 });
  throw new Error("Sentry probe");
}
